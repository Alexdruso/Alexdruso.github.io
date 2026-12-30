// The /hint/bench/ page: measures whether a device can turn a video into an
// avatar in about 90 seconds. It trains a real avatar, but on pictures of a
// synthetic person, so the right answer is known and no video is needed.
import { createDevice, Profiler, SplatTrainer } from './trainer.js';
import { BONES, makeSplats, pose } from './figure.js';

const ORT = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/ort.webgpu.bundle.min.mjs';

const FULL = {
  width: 288, height: 512, focal: 760, views: 40, splats: 20000, truthSplats: 30000,
  steps: 1200, coarseSteps: 400, seconds: 55, poseRuns: 20, heatSeconds: 120,
  play: [[360, 640], [720, 1280], [1080, 1920]],
};
// #quick: a tiny run that only checks that every test works.
const QUICK = {
  ...FULL, width: 72, height: 128, focal: 190, views: 12, splats: 4000, truthSplats: 5000,
  steps: 160, coarseSteps: 40, seconds: 15, poseRuns: 2, heatSeconds: 6, play: [[90, 160]],
};

const TESTS = [
  ['gpu', 'Graphics chip'],
  ['setup', 'Prepare the test person'],
  ['speed', 'Learning speed'],
  ['fit', 'Learn the person'],
  ['play', 'Playback'],
  ['pose', 'Find a body in a picture'],
];

const HTML = `
<div class="hb">
  <h1>Can this phone learn a person?</h1>
  <p class="hb-intro">This runs the heavy parts of HINT on your device and times them. It learns a synthetic figure, so there is no video to film and nothing is sent anywhere. Expect one to three minutes.</p>
  <div class="hb-grid">
    <div class="hb-stage">
      <canvas width="288" height="512" aria-label="The figure as it is being learned"></canvas>
      <p class="hb-live" aria-live="off">Not started</p>
    </div>
    <div>
      <p class="hb-tip">Close other apps, unplug the charger, and keep this page in front until it finishes. Tap the screen now and then so it does not lock.</p>
      <div class="hb-buttons">
        <button type="button" class="hb-main" data-run>Start the test</button>
        <button type="button" data-heat hidden>Run the 2-minute heat test</button>
      </div>
      <ol class="hb-list">${TESTS.map(([id, name]) => `<li data-test="${id}"><span>${name}</span><output>Waiting</output></li>`).join('')}</ol>
      <div class="hb-result" hidden>
        <h2>Result</h2>
        <p data-verdict></p>
        <button type="button" class="hb-main" data-copy>Copy the numbers</button>
        <textarea readonly rows="8" aria-label="All measurements"></textarea>
      </div>
    </div>
  </div>
</div>`;

const now = () => performance.now();
const round = (v, digits = 1) => Number(v.toFixed(digits));
const nextFrame = () => new Promise((r) => { requestAnimationFrame(() => r()); setTimeout(r, 100); });
const median = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];

/**
 * @param {HTMLElement} root
 * @param {{models?: string, wasm?: string}} assets `models`: folder made by
 *   scripts/hint/convert_pose_model.py; `wasm`: a local copy of onnxruntime's
 *   .wasm file, for pages that may not fetch it from the CDN.
 */
export function mount(root, assets = {}) {
  root.innerHTML = HTML;
  const $ = (s) => root.querySelector(s);
  const canvas = $('canvas');
  const live = (text) => { $('.hb-live').textContent = text; };
  const show = (id, text, state) => {
    const li = $(`[data-test=${id}]`);
    li.className = state;
    li.querySelector('output').textContent = text;
  };
  const report = { version: 1 };
  const publish = () => { $('textarea').value = JSON.stringify(report, null, 1); };
  let kit = null;

  const attempt = async (id, work) => {
    show(id, 'Running', 'now');
    try {
      show(id, await work(), 'done');
    } catch (error) {
      report.errors = { ...report.errors, [id]: String(error?.message ?? error).slice(0, 400) };
      show(id, String(error?.message ?? error).slice(0, 160), 'bad');
    }
    publish();
  };

  async function start(C) {
    const { adapter, device } = await createDevice();
    device.addEventListener('uncapturederror', (e) => {
      report.gpuErrors = [...(report.gpuErrors ?? []), e.error.message.slice(0, 300)].slice(0, 5);
    });
    device.lost.then((info) => { if (info.reason !== 'destroyed') report.deviceLost = info.message || 'unknown reason'; });
    const i = adapter.info ?? {};
    const L = device.limits;
    report.browser = navigator.userAgent;
    report.gpu = {
      vendor: i.vendor, architecture: i.architecture, description: i.description,
      subgroupSize: [i.subgroupMinSize, i.subgroupMaxSize], features: [...adapter.features].sort(),
      storageBinding: L.maxStorageBufferBindingSize, workgroupStorage: adapter.limits.maxComputeWorkgroupStorageSize,
    };
    report.screen = [screen.width, screen.height, devicePixelRatio];
    kit = { C, device };
    const has = (f) => (device.features.has(f) ? 'yes' : 'no');
    return `${[i.vendor, i.architecture].filter(Boolean).join(' ') || 'WebGPU'}; half precision ${has('shader-f16')}, subgroups ${has('subgroups')}`;
  }

  async function setup() {
    const { C, device } = kit;
    const began = now();
    const camera = { width: C.width, height: C.height, fx: C.focal, fy: C.focal, cx: C.width / 2, cy: C.height / 2 };
    const pixels = C.width * C.height;
    const truth = await new SplatTrainer(device, {
      count: C.truthSplats, bones: BONES, frames: 1, maxWidth: C.width, maxHeight: C.height,
    }).init();
    Object.assign(truth.u, camera);
    truth.setSplats(makeSplats(C.truthSplats, { seed: 11 }));

    const make = async (subgroups) => {
      const t = await new SplatTrainer(device, {
        count: C.splats, bones: BONES, frames: C.views + 1, maxWidth: C.width, maxHeight: C.height,
        targetPixels: C.views * pixels * 1.25, subgroups,
      }).init();
      Object.assign(t.u, camera);
      return t;
    };
    const compile = now();
    const trainers = { atomics: await make(false) };
    if (device.features.has('subgroups')) trainers.subgroups = await make(true);
    report.compileMs = round(now() - compile);

    // Full-size pictures first in the target buffer, half-size ones after them.
    const half = { ...camera, width: C.width / 2, height: C.height / 2, fx: C.focal / 2, fy: C.focal / 2, cx: C.width / 4, cy: C.height / 4 };
    canvas.width = C.width; canvas.height = C.height;
    const preview = await truth.attach(canvas);
    let held;
    for (let v = 0; v <= C.views; v++) {
      const bones = v < C.views ? pose({ yaw: (v / C.views) * 2 * Math.PI, sway: v * 0.9 }) : pose({ yaw: 0.7, walk: 1 });
      truth.setBones(bones);
      for (const t of Object.values(trainers)) t.setBones(bones, v);
      const picture = await truth.pixels();
      if (v === C.views) { held = picture; break; }
      const small = await truth.pixels(half);
      for (const t of Object.values(trainers)) {
        t.setTarget(picture, v * pixels);
        t.setTarget(small, C.views * pixels + (v * pixels) / 4);
      }
      if (v % 4 === 0) { preview(); live(`Filming the test person, ${v + 1} of ${C.views}`); await nextFrame(); }
    }
    truth.destroy();
    Object.assign(kit, { camera, half, pixels, trainers, held });
    report.setupMs = round(now() - began);
    return `${round(report.setupMs / 1000)} s (${round(report.compileMs / 1000)} s of it compiling)`;
  }

  /** The settings of training step `n`, with learning rates falling as `done` goes from 0 to 1. */
  const view = (n, coarse, done) => {
    const { C, half, pixels } = kit;
    const v = (n * 17) % C.views;
    const fall = 0.08 ** done;
    return {
      ...(coarse ? half : {}),
      frame: v,
      targetOffset: coarse ? C.views * pixels + (v * pixels) / 4 : v * pixels,
      bg: (n * 0.618) % 1,
      lrPos: 1.2e-3 * fall, lrScale: 0.02 * fall, lrRot: 0.01 * fall, lrColor: 0.03 * fall, lrOpacity: 0.05 * fall,
    };
  };

  /** Runs steps in submissions of about 80 ms, so the page and the phone stay responsive. */
  async function pump(t, { until, stepView, after, batch = 1 }) {
    while (!until()) {
      const began = now();
      t.trainSteps(Array.from({ length: batch }, (_, k) => stepView(k)));
      await t.device.queue.onSubmittedWorkDone();
      if (report.deviceLost) throw new Error(`The GPU stopped: ${report.deviceLost}`);
      const ms = now() - began;
      const next = after(batch, ms);
      batch = Math.max(1, Math.min(32, ms < 50 ? batch * 2 : ms > 140 ? batch >> 1 : batch));
      if (next) await next;
    }
  }

  async function speed() {
    const { C, device, trainers } = kit;
    report.msPerStep = {};
    for (const [name, t] of Object.entries(trainers)) {
      t.setSplats(makeSplats(C.splats, { template: true }));
      for (const coarse of [true, false]) {
        let n = 0, spent = 0, steps = 0, batches = 0;
        const limit = now() + 6000;
        await pump(t, {
          until: () => batches >= 14 || now() > limit,
          stepView: () => view(n++, coarse, 0),
          after: (b, ms) => { if (++batches > 6 || now() > limit - 2000) { spent += ms; steps += b; } },
        });
        report.msPerStep[`${name}${coarse ? 'Half' : 'Full'}`] = round(spent / Math.max(1, steps), 2);
      }
      live(`${name}: ${report.msPerStep[`${name}Full`]} ms per step`);
      report.load = { ...report.load, [name]: await t.stats() };
    }
    const m = report.msPerStep;
    kit.best = m.subgroupsFull < m.atomicsFull ? 'subgroups' : 'atomics';
    report.fastest = kit.best;
    const t = trainers[kit.best];
    for (const [name, other] of Object.entries(trainers)) if (name !== kit.best) other.destroy();
    kit.trainer = t;
    if (device.features.has('timestamp-query')) {
      const profiler = new Profiler(device, 8 * 6);
      t.trainSteps(Array.from({ length: 8 }, (_, k) => view(k, false, 0)), profiler);
      const passes = await profiler.result(t);
      report.msPerPass = Object.fromEntries(Object.entries(passes).map(([k, v]) => [k, round(v, 3)]));
    }
    return `${m[`${kit.best}Full`]} ms per step (${kit.best})`;
  }

  /** Quality on a walking pose that is not in the training pictures. */
  async function quality(t) {
    const { C, held } = kit;
    const a = new Uint8Array((await t.pixels({ frame: C.views })).buffer);
    const b = new Uint8Array(held.buffer);
    let sum = 0, n = 0;
    for (let i = 0; i < a.length; i += 4) {
      if (!a[i + 3] && !b[i + 3]) continue;
      for (let c = 0; c < 3; c++) sum += ((a[i + c] - b[i + c]) / 255) ** 2;
      n += 3;
    }
    return round(-10 * Math.log10(sum / n), 2);
  }

  async function fit() {
    const { C, trainer: t } = kit;
    t.setSplats(makeSplats(C.splats, { template: true }));
    canvas.width = C.width; canvas.height = C.height;
    const draw = await t.attach(canvas);
    const curve = [[0, 0, await quality(t)]];
    let n = 0, spent = 0, sinceDraw = 0, sinceCheck = 0;
    const done = () => Math.min(1, Math.max(n / C.steps, spent / 1000 / C.seconds));
    await pump(t, {
      until: () => done() >= 1,
      stepView: (k) => view(n + k, n < C.coarseSteps, done()),
      after: (b, ms) => {
        n += b; spent += ms; sinceDraw += ms; sinceCheck += ms;
        if (sinceDraw < 250) return null;
        sinceDraw = 0;
        return (async () => {
          draw({ frame: Math.floor(n / 4) % C.views });
          live(`Step ${n}, ${round(spent / 1000)} s, ${curve.at(-1)[2]} dB`);
          if (sinceCheck > 3000) { sinceCheck = 0; curve.push([n, round(spent / 1000, 2), await quality(t)]); }
          await nextFrame();
        })();
      },
    });
    curve.push([n, round(spent / 1000, 2), await quality(t)]);
    report.fit = { steps: n, seconds: round(spent / 1000, 2), psnr: curve.at(-1)[2], curve, load: await t.stats() };
    draw({ frame: C.views });
    live(`Learned in ${round(spent / 1000)} s, ${report.fit.psnr} dB on a new pose`);
    return `${round(spent / 1000)} s for ${n} steps, ${report.fit.psnr} dB`;
  }

  async function play() {
    const { C, device, trainer } = kit;
    const params = new Float32Array(await trainer.read(trainer.b.params));
    const { skin } = makeSplats(C.splats, { template: true });
    const [w, h] = C.play.at(-1);
    const t = await new SplatTrainer(device, { count: C.splats, bones: BONES, frames: 1, maxWidth: w, maxHeight: h, entriesPerSplat: 100 }).init();
    t.setSplats({ params, skin });
    report.play = {};
    for (const [width, height] of C.play) {
      canvas.width = width; canvas.height = height;
      const draw = await t.attach(canvas);
      const focal = (height / C.height) * C.focal;
      const cam = { fx: focal, fy: focal, cx: width / 2, cy: height / 2 };
      const times = [];
      const limit = now() + 3000;
      for (let f = 0; f < 60 && now() < limit; f++) {
        t.setBones(pose({ yaw: f * 0.05, walk: f * 0.2 }));
        const began = now();
        draw(cam);
        await device.queue.onSubmittedWorkDone();
        times.push(now() - began);
        if (f % 3 === 0) await nextFrame();
      }
      report.play[`${width}x${height}`] = round(median(times), 2);
    }
    report.playOverflow = (await t.stats().catch(() => null))?.overflow;
    t.destroy();
    return Object.entries(report.play).map(([k, ms]) => `${k.split('x')[1]}p ${ms} ms`).join(', ');
  }

  async function bodyPose() {
    const { C, device } = kit;
    const base = assets.models ?? '/hint-models/';
    const head = await fetch(`${base}pose.json`);
    if (!head.ok) throw new Error('Skipped: the pose model is not on this server.');
    if (!device.features.has('shader-f16')) throw new Error('Skipped: the model needs half precision, which this browser does not offer.');
    const info = await head.json();
    const began = now();
    const data = new Uint8Array(info.bytes);
    let at = 0;
    for (const part of info.parts) {
      const response = await fetch(base + part);
      if (!response.ok) throw new Error(`Could not load ${part}.`);
      const bytes = new Uint8Array(await response.arrayBuffer());
      data.set(bytes, at);
      at += bytes.length;
      show('pose', `Loading the model, ${Math.round((at / info.bytes) * 100)}%`, 'now');
    }
    report.pose = { loadMs: round(now() - began), megabytes: round(info.bytes / 1e6) };

    const ort = await import(/* @vite-ignore */ ORT);
    ort.env.wasm.numThreads = 1;
    if (assets.wasm) ort.env.wasm.wasmBinary = await (await fetch(assets.wasm)).arrayBuffer();
    show('pose', 'Compiling the model', 'now');
    const compile = now();
    const session = await ort.InferenceSession.create(data, { executionProviders: ['webgpu'] });
    report.pose.compileMs = round(now() - compile);

    const picture = await createImageBitmap(await (await fetch(`${base}check.png`)).blob());
    const c = document.createElement('canvas');
    c.width = c.height = info.size;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(picture, 0, 0);
    const rgba = g.getImageData(0, 0, info.size, info.size).data;
    const count = info.size ** 2;
    const input = new Float32Array(count * 3);
    [[0.485, 0.229], [0.456, 0.224], [0.406, 0.225]].forEach(([mean, std], k) => {
      for (let i = 0; i < count; i++) input[k * count + i] = (rgba[i * 4 + k] / 255 - mean) / std;
    });
    const feeds = {
      image: new ort.Tensor('float32', input, [1, 3, info.size, info.size]),
      cliff_cond: new ort.Tensor('float32', new Float32Array(info.box), [1, 3]),
    };
    const times = [];
    let joints;
    for (let r = 0; r <= C.poseRuns; r++) {
      const t = now();
      const out = await session.run(feeds);
      joints = out.joints_2d.data;
      times.push(now() - t);
    }
    await session.release();
    let worst = 0;
    info.joints2d.forEach((v, i) => { worst = Math.max(worst, Math.abs(v - joints[i]) * (info.size / 2)); });
    Object.assign(report.pose, {
      firstMs: round(times[0]), medianMs: round(median(times.slice(1)), 2), worstJointErrorPx: round(worst, 2),
    });
    if (!(worst < 5)) throw new Error(`Ran in ${report.pose.medianMs} ms, but the answer is wrong by up to ${round(worst)} px.`);
    return `${report.pose.medianMs} ms per picture`;
  }

  function verdict() {
    const parts = [];
    if (report.fit) parts.push(`Learning took ${round(report.fit.seconds)} s of the 55 s budget and reached ${report.fit.psnr} dB on a pose it had never seen.`);
    if (report.pose?.medianMs) parts.push(`Finding the body in 40 frames would take ${round((report.pose.medianMs * 40) / 1000)} s of its 20 s budget.`);
    parts.push('Not measured: reading the video, cutting the person out of the background, and how a real person compares with this synthetic one.');
    $('[data-verdict]').textContent = parts.join(' ');
    $('.hb-result').hidden = false;
  }

  const buttons = (busy) => root.querySelectorAll('[data-run],[data-heat]').forEach((b) => { b.disabled = busy; });
  async function awake(work) {
    buttons(true);
    const lock = await navigator.wakeLock?.request('screen').catch(() => null);
    const hidden = () => { if (document.hidden) report.leftPage = true; };
    document.addEventListener('visibilitychange', hidden);
    try { await work(); } finally {
      document.removeEventListener('visibilitychange', hidden);
      lock?.release().catch(() => {});
      buttons(false);
      publish();
    }
  }

  $('[data-run]').addEventListener('click', () => awake(async () => {
    kit?.device.destroy();
    kit = null;
    for (const k of Object.keys(report)) if (k !== 'version') delete report[k];
    TESTS.forEach(([id]) => show(id, 'Waiting', ''));
    const C = location.hash === '#quick' ? QUICK : FULL;
    await attempt('gpu', () => start(C));
    if (!kit) { live('This browser cannot run the test'); $('.hb-result').hidden = false; return; }
    // Each test needs the one before it, except the pose model.
    for (const [id, work, ready] of [
      ['setup', setup, () => true], ['speed', speed, () => kit.trainers],
      ['fit', fit, () => kit.trainer], ['play', play, () => report.fit], ['pose', bodyPose, () => true],
    ]) {
      if (ready()) await attempt(id, work);
      else show(id, 'Skipped', 'bad');
    }
    verdict();
    $('[data-run]').textContent = 'Run it again';
    $('[data-heat]').hidden = !kit.trainer;
  }));

  $('[data-heat]').addEventListener('click', () => awake(async () => {
    const { C, trainer: t } = kit;
    canvas.width = C.width; canvas.height = C.height;
    const draw = await t.attach(canvas);
    const windows = [];
    let n = 0, total = 0, spent = 0, steps = 0;
    const slice = (C.heatSeconds * 1000) / 12;
    await pump(t, {
      until: () => total >= C.heatSeconds * 1000,
      stepView: (k) => view(n + k, false, 1),
      after: (b, ms) => {
        n += b; total += ms; spent += ms; steps += b;
        if (spent < slice) return null;
        windows.push(round(spent / steps, 2));
        spent = steps = 0;
        draw({ frame: Math.floor(n / 4) % C.views });
        live(`${Math.round(total / 1000)} of ${C.heatSeconds} s, ${windows.at(-1)} ms per step`);
        return nextFrame();
      },
    });
    report.heat = { seconds: C.heatSeconds, msPerStep: windows };
    live(`Heat test: ${windows[0]} ms per step at the start, ${windows.at(-1)} at the end`);
  }).catch((error) => { report.errors = { ...report.errors, heat: String(error.message) }; live(error.message); publish(); }));

  $('[data-copy]').addEventListener('click', async (e) => {
    publish();
    const button = e.currentTarget;
    try {
      await navigator.clipboard.writeText($('textarea').value);
      button.textContent = 'Copied';
    } catch {
      $('textarea').select();
      button.textContent = 'Select the text below and copy it';
    }
  });
}
