// Looks at a video: takes frames, cuts the person out of each, and finds the
// pose. Two networks do that, both through onnxruntime-web on the GPU:
// MODNet for the cut-out and InstantHMR for the body.

const ORT = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/ort.webgpu.bundle.min.mjs';
/** MODNet at half precision: onnx/model_fp16.onnx of https://huggingface.co/Xenova/modnet, renamed. */
const CUTOUT = { name: 'cutout.bin', bytes: 13e6 };
const POSE_SIZE = 288;
const CUT_SIZE = 512;
/** Focal length as a part of the picture's diagonal: about right for a phone's main camera filming video. */
const FOCAL = 0.72;
/** The pose network wants a square 1.2 times the person's box. */
const ROOM = 1.2;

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

/** Opens a clip and hands out `count` evenly spaced frames, no larger than 1280 pixels. */
export async function openVideo(url, count) {
  const video = document.createElement('video');
  Object.assign(video, { muted: true, playsInline: true, preload: 'auto', src: url });
  const broken = 'This browser could not open that video.';
  if (video.readyState < 2) await wait(video, 'loadeddata', 20000, broken);
  if (!Number.isFinite(video.duration)) {
    // Clips recorded in a browser carry no length; seeking far past the end reveals it.
    video.currentTime = 1e7;
    await wait(video, 'seeked', 10000, broken);
  }
  const { duration, videoWidth, videoHeight } = video;
  if (!videoWidth || !duration) throw new Error(broken);
  const scale = Math.min(1, 1280 / Math.max(videoWidth, videoHeight));
  const width = Math.round(videoWidth * scale), height = Math.round(videoHeight * scale);
  return {
    duration, width, height,
    async frame(i) {
      const time = Math.min(duration - 0.01, (duration * (i + 0.5)) / count);
      if (Math.abs(video.currentTime - time) > 1e-4) {
        video.currentTime = time;
        await wait(video, 'seeked', 10000, 'The video stopped before its end.');
      }
      const canvas = new OffscreenCanvas(width, height);
      canvas.getContext('2d', { willReadFrequently: true }).drawImage(video, 0, 0, width, height);
      return canvas;
    },
    close() { video.removeAttribute('src'); video.load(); },
  };
}

/** Downloads a file split in parts; `progress` gets bytes. */
async function download(base, parts, progress) {
  const buffers = await Promise.all(parts.map(async (name) => {
    const response = await fetch(base + name);
    if (!response.ok) throw new Error(`Could not load ${name}.`);
    const chunks = [];
    const reader = response.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      progress(value.length);
    }
    return new Blob(chunks);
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
  if (!about.ok) throw new Error('The networks are not on this site: their licence keeps them out of its public files.');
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

class Eyes {
  constructor(ort, pose, cutter, spare) {
    Object.assign(this, { ort, pose, cutter, spare, onProcessor: false, found: false, spent: { cut: 0, pose: 0 }, box: null });
  }

  async #cut(canvas, box, width, height) {
    const began = performance.now();
    const input = tensor(this.ort, canvas, box, width, height, [0.5, 0.5, 0.5], [0.5, 0.5, 0.5]);
    const run = async () => (await this.cutter.run({ [this.cutter.inputNames[0]]: input }))[this.cutter.outputNames[0]].data;
    let mask = null;
    if (this.cutter) mask = await run().catch((error) => { if (this.onProcessor) throw error; });
    // Nobody in the very first picture may mean a broken result rather than an empty scene: ask the processor too.
    if (!this.onProcessor && (!mask || (!this.found && !person(mask, width, height)))) {
      const other = await this.spare();
      const first = this.cutter;
      this.cutter = other;
      const second = await run();
      if (!mask || person(second, width, height)) {
        this.onProcessor = true;
        first?.release();
        mask = second;
      } else {
        this.cutter = first;
        other.release();
      }
    }
    this.found = true;
    this.spent.cut += performance.now() - began;
    return mask;
  }

  /**
   * One look at the person. Null when nobody was found.
   * @param {OffscreenCanvas} canvas
   * @param {{width:number, height:number}} size of the training picture
   */
  async look(canvas, size) {
    const { width: W, height: H } = canvas;
    // First in the whole picture, then closer, where small parts are larger.
    const k = CUT_SIZE / Math.max(W, H);
    const w = Math.round((W * k) / 32) * 32, h = Math.round((H * k) / 32) * 32;
    const scaled = this.box && [this.box[0] * w / W, this.box[1] * h / H, this.box[2] * w / W, this.box[3] * h / H];
    const far = person(await this.#cut(canvas, [0, 0, W, H], w, h), w, h, scaled);
    if (!far) return null;
    const side = 1.2 * Math.max(((far.box[2] - far.box[0]) * W) / w, ((far.box[3] - far.box[1]) * H) / h);
    const left = ((far.box[0] + far.box[2]) / 2) * (W / w) - side / 2;
    const top = ((far.box[1] + far.box[3]) / 2) * (H / h) - side / 2;
    const near = person(await this.#cut(canvas, [left, top, side, side], CUT_SIZE, CUT_SIZE), CUT_SIZE, CUT_SIZE,
      [CUT_SIZE * 0.08, CUT_SIZE * 0.08, CUT_SIZE * 0.92, CUT_SIZE * 0.92]);
    if (!near) return null;
    const s = side / CUT_SIZE;
    const box = [left + near.box[0] * s, top + near.box[1] * s, left + near.box[2] * s, top + near.box[3] * s];
    this.box = box;

    const began = performance.now();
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
    return {
      pose: Float32Array.from(out.mhr_params.data), shape: Float32Array.from(out.shape_params.data), rays,
      cropped: box[1] <= 2 || box[3] >= H - 2 || box[0] <= 2 || box[2] >= W - 2,
      ...crop(canvas, near.mask, [left, top, s], box, focal, size),
    };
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
