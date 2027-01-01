// Looks at a video: takes frames, cuts the person out of each, and finds the
// pose. Two networks do that, both through onnxruntime-web on the GPU:
// MODNet for the cut-out and InstantHMR for the body.

const ORT = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/ort.webgpu.bundle.min.mjs';
/** MODNet at half precision, made by scripts/hint/convert_cutout_model.py. */
const CUTOUT = { name: 'cutout.bin', bytes: 13e6 };
const POSE_SIZE = 288;
const CUT_SIZE = 512;
/** Focal length as a part of the picture's diagonal: about right for a phone's main camera filming video. */
const FOCAL = 0.72;
/** The pose network wants a square 1.2 times the person's box. */
const ROOM = 1.2;
/** The square to cut out, over the longer side of the bare body: room for hair and clothes. */
const CUT_ROOM = 1.25;

const wait = (target, event, ms, what) => new Promise((resolve, reject) => {
  const timer = setTimeout(() => done(new Error(what)), ms);
  const fail = () => done(new Error(what));
  const ok = () => done();
  function done(error) {
    clearTimeout(timer);
    target.removeEventListener(event, ok);
    target.removeEventListener('error', fail);
    if (error) reject(error); else resolve();
  }
  target.addEventListener(event, ok, { once: true });
  target.addEventListener('error', fail, { once: true });
});

/**
 * Opens a clip and hands out evenly spaced frames, no larger than 1280 pixels.
 * @param {(seconds:number)=>number} many how many frames to take
 */
export async function openVideo(url, many) {
  const video = document.createElement('video');
  Object.assign(video, { muted: true, playsInline: true, preload: 'auto', src: url });
  // An iPhone loads no pictures of a video until it plays, and may skip one that is not on the page.
  video.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;opacity:0.01;pointer-events:none';
  video.setAttribute('aria-hidden', 'true');
  document.body.append(video);
  const close = () => { video.removeAttribute('src'); video.load(); video.remove(); };
  let refused = '';
  video.play().catch((error) => { refused = error.name; });
  /** Waits for an event; a failure says what state the video was in. */
  const until = (event, ms, what) => wait(video, event, ms, what).catch((error) => {
    const { readyState, networkState, currentTime, videoWidth, videoHeight } = video;
    error.video = { waitedFor: event, readyState, networkState, currentTime, size: [videoWidth, videoHeight], code: video.error?.code, refused };
    close();
    throw error;
  });
  const broken = 'This browser could not open that video. On an iPhone, turn off Low Power Mode and try again.';
  if (video.readyState < 2) await until('loadeddata', 30000, broken);
  video.pause();
  if (!Number.isFinite(video.duration)) {
    // Clips recorded in a browser carry no length; seeking far past the end reveals it.
    video.currentTime = 1e7;
    await until('seeked', 20000, broken);
  }
  const { duration, videoWidth, videoHeight } = video;
  if (!videoWidth || !duration) { close(); throw new Error(broken); }
  const count = many(duration);
  const scale = Math.min(1, 1280 / Math.max(videoWidth, videoHeight));
  const width = Math.round(videoWidth * scale), height = Math.round(videoHeight * scale);
  return {
    duration, width, height, count,
    async frame(i) {
      const time = Math.min(duration - 0.01, (duration * (i + 0.5)) / count);
      if (Math.abs(video.currentTime - time) > 1e-4) {
        video.currentTime = time;
        await until('seeked', 20000, 'The video stopped before its end.');
      }
      const canvas = new OffscreenCanvas(width, height);
      const c = canvas.getContext('2d', { willReadFrequently: true });
      // The picture can arrive a little after the event; until then nothing is drawn.
      for (let tries = 0; tries < 20; tries++) {
        c.drawImage(video, 0, 0, width, height);
        if (c.getImageData(width >> 1, height >> 1, 1, 1).data[3]) break;
        await new Promise((r) => setTimeout(r, 50));
      }
      return canvas;
    },
    close,
  };
}

/** Change this when any file in static/hint-models/ changes: browsers keep the old ones until then. */
const KEEP = 'hint-models-1';

/**
 * Downloads a file split in parts; `progress` gets bytes. The browser keeps the parts,
 * so only the first visit waits for them.
 */
export async function download(base, parts, progress = () => {}) {
  // Private windows and sandboxed frames may not have this.
  let kept = null;
  try { kept = await caches.open(KEEP); } catch { /* downloads again */ }
  const buffers = await Promise.all(parts.map(async (name) => {
    const had = await kept?.match(base + name).catch(() => null);
    const response = had ?? await fetch(base + name);
    if (!response.ok) throw new Error('Part of the download failed. Check the connection and try again.');
    const chunks = [];
    const reader = response.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      progress(value.length);
    }
    const whole = new Blob(chunks);
    if (!had) await kept?.put(base + name, new Response(whole)).catch(() => {});
    return whole;
  }));
  return new Uint8Array(await new Blob(buffers).arrayBuffer());
}

/**
 * Loads the networks.
 * @param {{models:string, wasm?:string, provider?:string}} o
 * @param {(part:number)=>void} progress how much has arrived, 0 to 1
 */
export async function loadEyes({ models, wasm, provider = 'webgpu' }, progress = () => {}) {
  const about = await fetch(`${models}pose.json`);
  if (!about.ok) throw new Error('The networks could not be loaded from this site.');
  const info = await about.json();
  let arrived = 0;
  const count = (n) => { arrived += n; progress(Math.min(1, arrived / (info.bytes + CUTOUT.bytes))); };
  const [poseData, cutData, ort] = await Promise.all([
    download(models, info.parts, count), download(models, [CUTOUT.name], count), import(/* @vite-ignore */ ORT),
  ]);
  ort.env.wasm.numThreads = globalThis.crossOriginIsolated ? 4 : 1;
  ort.env.logLevel = 'error';
  if (wasm) ort.env.wasm.wasmBinary = await (await fetch(wasm)).arrayBuffer();
  const options = { executionProviders: [provider] };
  const pose = await ort.InferenceSession.create(poseData, options);
  // The cut-out also runs on the processor, slowly, in case a graphics driver cannot handle it.
  const spare = () => ort.InferenceSession.create(cutData, { executionProviders: ['wasm'] });
  let cutter = null;
  try { cutter = await ort.InferenceSession.create(cutData, options); } catch { /* the spare takes over */ }
  return new Eyes(ort, pose, cutter, spare);
}

/** Pixels of part of a canvas, scaled, as planar floats. */
function tensor(ort, source, [x, y, w, h], width, height, mean, std) {
  // Halving first keeps the browser from skipping pixels when it shrinks a lot.
  let from = source, box = [x, y, w, h];
  while (box[2] > width * 2) {
    const half = new OffscreenCanvas(Math.ceil(box[2] / 2), Math.ceil(box[3] / 2));
    const c = half.getContext('2d', { willReadFrequently: true });
    c.fillRect(0, 0, half.width, half.height);
    c.drawImage(from, ...box, 0, 0, box[2] / 2, box[3] / 2);
    from = half;
    box = [0, 0, box[2] / 2, box[3] / 2];
  }
  const canvas = new OffscreenCanvas(width, height);
  const c = canvas.getContext('2d', { willReadFrequently: true });
  c.fillRect(0, 0, width, height);
  c.imageSmoothingQuality = 'high';
  c.drawImage(from, ...box, 0, 0, width, height);
  const { data } = c.getImageData(0, 0, width, height);
  const n = width * height;
  const out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) out[k * n + i] = (data[i * 4 + k] / 255 - mean[k]) / std[k];
  }
  return new ort.Tensor('float32', out, [1, 3, height, width]);
}

/**
 * The connected patch that is the person: the biggest one, or while tracking the
 * one that overlaps the previous box most. Everything else in the mask is cleared.
 */
export function person(mask, width, height, before) {
  const label = new Int32Array(width * height);
  const stack = [];
  let best = null, id = 0;
  for (let s = 0; s < label.length; s++) {
    if (label[s] || mask[s] < 0.4) continue;
    id++;
    let x0 = width, y0 = height, x1 = 0, y1 = 0, size = 0, inside = 0;
    label[s] = id;
    stack.push(s);
    while (stack.length) {
      const p = stack.pop();
      const x = p % width, y = (p - x) / width;
      size++;
      if (before && x >= before[0] && x <= before[2] && y >= before[1] && y <= before[3]) inside++;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      for (const [q, ok] of [[p - 1, x > 0], [p + 1, x < width - 1], [p - width, y > 0], [p + width, y < height - 1]]) {
        if (ok && !label[q] && mask[q] >= 0.4) { label[q] = id; stack.push(q); }
      }
    }
    const score = before ? inside : size;
    if (!best || score > best.score) best = { id, score, size, box: [x0, y0, x1 + 1, y1 + 1] };
  }
  if (!best || best.size < width * height * 0.004) return null;
  // Soft edges stay when they touch the patch.
  const keep = new Float32Array(mask.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = y * width + x;
      if (label[p] === best.id) keep[p] = mask[p];
      else if (!label[p] && mask[p] > 0.02) {
        for (let d = 1; d <= 2; d++) {
          if ((x >= d && label[p - d] === best.id) || (x + d < width && label[p + d] === best.id)
            || (y >= d && label[p - d * width] === best.id) || (y + d < height && label[p + d * width] === best.id)) { keep[p] = mask[p]; break; }
        }
      }
    }
  }
  return { mask: keep, box: best.box, area: best.size };
}

/**
 * Which pixels of a cut-out may belong to the person: those near enough to the body,
 * where each point (x, y, how far clothes may reach) has its own idea of near.
 */
function reach(points, left, top, k, n) {
  const allowed = new Uint8Array(n * n), bare = new Uint8Array(n * n);
  const disc = (out, x, y, r) => {
    for (let v = Math.max(0, Math.ceil(y - r)); v <= Math.min(n - 1, y + r); v++) {
      const w = Math.sqrt(r * r - (y - v) ** 2);
      const from = Math.max(0, Math.ceil(x - w)), to = Math.min(n, Math.floor(x + w) + 1);
      if (from < to) out.fill(1, v * n + from, v * n + to);
    }
  };
  for (let p = 0; p < points.length; p += 3) {
    const x = (points[p] - left) * k, y = (points[p + 1] - top) * k;
    disc(allowed, x, y, points[p + 2] * k);
    disc(bare, x, y, 3);
  }
  return { allowed, area: bare.reduce((a, b) => a + b, 0) };
}

class Eyes {
  constructor(ort, pose, cutter, spare) {
    Object.assign(this, { ort, pose, cutter, spare, onProcessor: false, checked: false, searches: 0, cutDifference: null, spent: { cut: 0, pose: 0 }, box: null });
  }

  async #cut(canvas, box, width, height) {
    const began = performance.now();
    const input = tensor(this.ort, canvas, box, width, height, [0.5, 0.5, 0.5], [0.5, 0.5, 0.5]);
    const run = async () => (await this.cutter.run({ [this.cutter.inputNames[0]]: input }))[this.cutter.outputNames[0]].data;
    if (!this.checked) return this.#check(run);
    const mask = await run();
    this.spent.cut += performance.now() - began;
    return mask;
  }

  /**
   * The first picture goes through the graphics chip and the processor. A driver
   * that gets the network wrong gives a plausible-looking wrong mask, not an
   * error, so the two are compared and the processor takes over if they differ.
   */
  async #check(run) {
    this.checked = true;
    const chip = this.cutter;
    const mask = chip && await run().then((m) => m.slice()).catch(() => null);
    this.cutter = await this.spare();
    const sure = (await run()).slice();
    this.cutDifference = mask ? sure.reduce((sum, v, i) => sum + Math.abs(v - mask[i]), 0) / sure.length : null;
    if (mask && this.cutDifference < 0.01) {
      await this.cutter.release();
      this.cutter = chip;
      return mask;
    }
    this.onProcessor = true;
    await chip?.release();
    return sure;
  }

  /** The person's box from the cut-out of the whole picture: rough, and only needed until the body is known. */
  async #search(canvas) {
    const { width: W, height: H } = canvas;
    const k = CUT_SIZE / Math.max(W, H);
    const w = Math.round((W * k) / 32) * 32, h = Math.round((H * k) / 32) * 32;
    const far = person(await this.#cut(canvas, [0, 0, W, H], w, h), w, h);
    this.searches++;
    return far && [far.box[0] * W / w, far.box[1] * H / h, far.box[2] * W / w, far.box[3] * H / h];
  }

  /** The pose of whoever fills the box. */
  async #posed(canvas, box) {
    const began = performance.now();
    const { width: W, height: H } = canvas;
    const focal = FOCAL * Math.hypot(W, H);
    const cx = (box[0] + box[2]) / 2, cy = (box[1] + box[3]) / 2, long = Math.max(box[2] - box[0], box[3] - box[1]);
    const square = [cx - (long * ROOM) / 2, cy - (long * ROOM) / 2, long * ROOM, long * ROOM];
    const out = await this.pose.run({
      image: tensor(this.ort, canvas, square, POSE_SIZE, POSE_SIZE, [0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
      cliff_cond: new this.ort.Tensor('float32', new Float32Array([
        Math.atan((cx - W / 2) / focal), Math.atan((cy - H / 2) / focal), long / focal]), [1, 3]),
    });
    this.spent.pose += performance.now() - began;
    const flat = out.joints_2d.data;
    const rays = new Float32Array(32);
    for (let p = 0; p < 16; p++) {
      rays[p * 2] = (cx + (flat[(p + 5) * 2] * long * ROOM) / 2 - W / 2) / focal;
      rays[p * 2 + 1] = (cy + (flat[(p + 5) * 2 + 1] * long * ROOM) / 2 - H / 2) / focal;
    }
    return { pose: Float32Array.from(out.mhr_params.data), shape: Float32Array.from(out.shape_params.data), rays };
  }

  /**
   * One look at the person. Null when nobody was found.
   *
   * The body leads: its pose says where to cut, and what the cut-out may keep. A
   * cut-out alone also keeps a rug, or somebody at the back who seems to touch a hand.
   * @param {OffscreenCanvas} canvas
   * @param {{width:number, height:number}} [size] of the training picture; without it only the pose is returned
   */
  async look(canvas, size) {
    const { width: W, height: H } = canvas;
    const focal = FOCAL * Math.hypot(W, H);
    // From where the person was in the frame before; from a search of the whole picture if that fails.
    for (let attempt = this.box ? 0 : 1; attempt < 2; attempt++) {
      let box = attempt ? await this.#search(canvas) : this.box;
      if (!box) break;
      let seen, body;
      // The first box may hold more than the person. The body found in it gives a better one.
      for (let round = 0; round < 3; round++) {
        seen = await this.#posed(canvas, box);
        body = this.figure(seen, focal, W, H);
        const long = Math.max(body.box[2] - body.box[0], body.box[3] - body.box[1]);
        const off = Math.max(...box.map((v, k) => Math.abs(v - body.box[k]))) / long;
        ({ box } = body);
        if (off < 0.08) break;
      }
      const side = CUT_ROOM * Math.max(box[2] - box[0], box[3] - box[1]);
      const left = (box[0] + box[2] - side) / 2, top = (box[1] + box[3] - side) / 2;
      const n = CUT_SIZE, k = n / side;
      const mask = Float32Array.from(await this.#cut(canvas, [left, top, side, side], n, n));
      const { allowed, area } = reach(body.points, left, top, k, n);
      for (let i = 0; i < mask.length; i++) if (!allowed[i]) mask[i] = 0;
      const found = person(mask, n, n, box.map((v, e) => (v - (e % 2 ? top : left)) * k));
      if (!found || found.area < area * 0.5) continue;
      this.box = box;
      const outer = found.box.map((v, e) => v / k + (e % 2 ? top : left));
      return {
        ...seen,
        cropped: box[1] < -0.01 * H || box[3] > 1.01 * H || box[0] < -0.01 * W || box[2] > 1.01 * W,
        ...(size && crop(canvas, found.mask, [left, top, 1 / k], outer, focal, size)),
      };
    }
    this.box = null;
    return null;
  }

  async close() {
    await this.pose.release();
    await this.cutter?.release();
  }
}

/** The person alone, premultiplied, in a picture of the training size, with the camera that goes with it. */
function crop(canvas, mask, [left, top, s], box, focal, { width, height }) {
  const cut = new OffscreenCanvas(CUT_SIZE, CUT_SIZE);
  const alpha = new ImageData(CUT_SIZE, CUT_SIZE);
  for (let i = 0; i < mask.length; i++) alpha.data[i * 4 + 3] = Math.round(255 * Math.min(1, Math.max(0, mask[i])));
  cut.getContext('2d').putImageData(alpha, 0, 0);

  const tall = Math.max((box[3] - box[1]) * 1.1, ((box[2] - box[0]) * 1.1 * height) / width);
  const k = height / tall;
  const x0 = (box[0] + box[2]) / 2 - width / k / 2, y0 = (box[1] + box[3]) / 2 - tall / 2;
  const out = new OffscreenCanvas(width, height);
  const c = out.getContext('2d', { willReadFrequently: true });
  c.imageSmoothingQuality = 'high';
  c.drawImage(cut, (left - x0) * k, (top - y0) * k, CUT_SIZE * s * k, CUT_SIZE * s * k);
  c.globalCompositeOperation = 'source-in';
  c.drawImage(canvas, -x0 * k, -y0 * k, canvas.width * k, canvas.height * k);
  const { data } = c.getImageData(0, 0, width, height);
  const pixels = new Uint32Array(width * height);
  for (let i = 0; i < pixels.length; i++) {
    const a = data[i * 4 + 3];
    const v = (n) => Math.round((data[i * 4 + n] * a) / 255);
    pixels[i] = (v(0) | (v(1) << 8) | (v(2) << 16) | (a << 24)) >>> 0;
  }
  return {
    pixels,
    camera: {
      width, height, fx: focal * k, fy: focal * k,
      cx: (canvas.width / 2 - x0) * k, cy: (canvas.height / 2 - y0) * k,
    },
  };
}
