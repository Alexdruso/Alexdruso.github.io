// The /hint/try/ page: pick a clip of one person, wait, move the result.
import { createDevice } from './trainer.js';
import { Body } from './body.js';
import { assemble, corrected, learn, prepare } from './avatar.js';
import { loadEyes, openVideo } from './see.js';
import { MOVES, Mover } from './moves.js';

const FULL = { frames: 40, width: 288, height: 512, splats: 24000, steps: 1600, show: [720, 960] };
// #quick: a tiny run that only checks that every part works.
const QUICK = { frames: 6, width: 144, height: 256, splats: 5000, steps: 60, show: [240, 320] };

const STEPS = [
  ['load', 'Get the two networks'],
  ['see', 'Find you in the video'],
  ['prepare', 'Build a body to start from'],
  ['learn', 'Learn shape and colour'],
];

const HTML = `
<div class="ht" data-now="start">
  <div class="ht-stage">
    <canvas width="720" height="960" aria-label="The person, in 3D. Drag to turn."></canvas>
    <p class="ht-note" aria-live="polite">The person appears here</p>
  </div>
  <div class="ht-side">
    <section data-view="start">
      <h1>Make a 3D person from a clip</h1>
      <p>Pick a short video of one person. It stays on this device: finding, learning and moving the person all happen here.</p>
      <ul class="ht-list">
        <li>One person, head to feet always in the picture</li>
        <li>5 to 15 seconds, turning around once</li>
        <li>Arms a little away from the body</li>
        <li>Phone held still, even light</li>
      </ul>
      <label class="ht-button ht-main">Film or choose a video<input type="file" accept="video/*"></label>
      <p class="ht-small">A test version. It downloads about 110 MB the first time, so use Wi-Fi, and keep this page in front. The models are for non-commercial use: <a data-notice>credits and licences</a>.</p>
    </section>
    <section data-view="work" hidden>
      <h1>Learning the person</h1>
      <p class="ht-clock">0 s</p>
      <progress max="1" value="0"></progress>
      <ol class="ht-list">${STEPS.map(([id, name]) => `<li data-step="${id}"><span>${name}</span><output></output></li>`).join('')}</ol>
      <button type="button" class="ht-button" data-enough hidden>Good enough, play now</button>
    </section>
    <section data-view="play" hidden>
      <h1>Your turn to move</h1>
      <div class="ht-moves" role="group" aria-label="Move">
        ${['As filmed', ...Object.keys(MOVES)].map((m) => `<button type="button" class="ht-button" aria-pressed="false" data-move="${m}">${m}</button>`).join('')}
      </div>
      <p>Drag the person to look around.</p>
      <p data-summary></p>
      <div class="ht-row">
        <button type="button" class="ht-button ht-main" data-copy>Copy the numbers</button>
        <label class="ht-button">Another video<input type="file" accept="video/*"></label>
      </div>
      <textarea readonly rows="6" aria-label="All measurements"></textarea>
    </section>
    <section data-view="stop" hidden>
      <h1>That did not work</h1>
      <p data-why></p>
      <div class="ht-row">
        <label class="ht-button ht-main">Try another video<input type="file" accept="video/*"></label>
        <button type="button" class="ht-button" data-copy>Copy the details</button>
      </div>
    </section>
  </div>
</div>`;

const now = () => performance.now();
const round = (v, digits = 1) => Number(v.toFixed(digits));
const nextFrame = () => new Promise((r) => { requestAnimationFrame(() => r()); setTimeout(r, 100); });

/**
 * @param {HTMLElement} root
 * @param {{models:string, wasm?:string, provider?:string}} assets `models`: folder with the
 *   files made by scripts/hint/*.py
 */
export function mount(root, assets) {
  root.innerHTML = HTML;
  root.querySelector('[data-notice]').href = `${assets.models}NOTICE.txt`;
  const $ = (s) => root.querySelector(s);
  const quick = location.hash === '#quick';
  const C = quick ? QUICK : FULL;
  const canvas = $('canvas');
  const note = (text) => { $('.ht-note').textContent = text; };
  const view = (name) => {
    $('.ht').dataset.now = name;
    root.querySelectorAll('[data-view]').forEach((s) => { s.hidden = s.dataset.view !== name; });
  };
  const report = { version: 1 };
  [canvas.width, canvas.height] = C.show;

  let eyes, device, body, trainer, present, mover, run = 0;
  let yaw = 0.35, spin = true, current = 'Stand', since = 0;

  const step = (id, text, state = '') => {
    const li = $(`[data-step=${id}]`);
    li.className = state;
    li.querySelector('output').textContent = text;
  };

  // The networks come once and are kept; downloading starts as soon as a clip is being picked.
  let loading;
  const load = () => (loading ??= (async () => {
    const began = now();
    step('load', '0%', 'now');
    const gpu = createDevice();
    const shape = Promise.all([fetch(`${assets.models}body.bin`).then((r) => r.arrayBuffer()), fetch(`${assets.models}body.json`).then((r) => r.json())]);
    gpu.catch(() => {});
    shape.catch(() => {});
    device = (await gpu).device;
    device.addEventListener('uncapturederror', (e) => { report.gpuErrors = [...(report.gpuErrors ?? []), e.error.message.slice(0, 200)].slice(0, 4); });
    device.lost.then((info) => { if (info.reason !== 'destroyed') { report.deviceLost = info.message || 'unknown'; loading = null; } });
    eyes = await loadEyes(assets, (share) => step('load', share < 1 ? `${Math.floor(share * 100)}%` : 'Starting', 'now'));
    body = new Body(...await shape);
    report.loadSeconds = round((now() - began) / 1000);
    step('load', `${report.loadSeconds} s`, 'done');
  })().catch((error) => { loading = null; throw error; }));

  async function make(file) {
    const mine = ++run;
    const alive = () => { if (mine !== run) throw new Error('replaced'); };
    const began = now();
    view('work');
    mover = null;
    note('Looking at the video');
    $('progress').value = 0;
    STEPS.slice(1).forEach(([id]) => step(id, ''));
    $('[data-enough]').hidden = true;
    for (const k of Object.keys(report)) if (!['version', 'loadSeconds'].includes(k)) delete report[k];
    report.browser = navigator.userAgent;
    const clock = setInterval(() => { $('.ht-clock').textContent = `${Math.round((now() - began) / 1000)} s`; }, 250);
    const url = URL.createObjectURL(file);
    const mark = (name, from) => { report[name] = round((now() - from) / 1000, 2); return `${round(report[name])} s`; };
    let clip;
    try {
      await load();
      alive();
      const afterLoad = now();

      step('see', '', 'now');
      const looks = [];
      eyes.box = null;
      eyes.spent = { cut: 0, pose: 0 };
      eyes.searches = 0;
      clip = await openVideo(url, C.frames);
      report.clip = { seconds: round(clip.duration), size: [clip.width, clip.height] };
      let seeking = 0, cropped = 0;
      for (let i = 0; i < C.frames; i++) {
        const t = now();
        const picture = await clip.frame(i);
        seeking += now() - t;
        const look = await eyes.look(picture, C);
        alive();
        if (look) { looks.push(look); cropped += look.cropped; if (looks.length % 3 === 1) preview(look); }
        step('see', `${i + 1} of ${C.frames}`, 'now');
        $('progress').value = 0.6 * (i + 1) / C.frames;
      }
      report.framesUsed = looks.length;
      report.cropped = cropped;
      report.cutoutCheck = { difference: eyes.cutDifference === null ? 'failed' : round(eyes.cutDifference, 4), onProcessor: eyes.onProcessor, searches: eyes.searches };
      report.msPerFrame = { read: round(seeking / C.frames), cutout: round(eyes.spent.cut / C.frames), pose: round(eyes.spent.pose / C.frames) };
      if (looks.length < Math.min(8, C.frames / 2)) throw new Error('I could not find a person in enough of this video. A clip with one person, head to feet in the picture, works best.');
      step('see', mark('seeSeconds', afterLoad), 'done');

      step('prepare', '', 'now');
      await nextFrame();
      const p = now();
      const person = assemble(body, looks);
      trainer?.destroy();
      trainer = null;
      const made = await prepare(device, body, person, looks, { splats: C.splats, spare: 1, maxWidth: C.show[0], maxHeight: C.show[1] });
      if (mine !== run) { made.trainer.destroy(); alive(); }
      trainer = made.trainer;
      report.filmed = round(made.filmed, 2);
      present = await trainer.attach(canvas);
      mover = new Mover(body, person);
      current = 'Stand';
      since = now();
      spin = true;
      step('prepare', mark('prepareSeconds', p), 'done');

      step('learn', '', 'now');
      note('Drag to turn');
      $('[data-enough]').hidden = false;
      let enough = false;
      $('[data-enough]').onclick = () => { enough = true; };
      const l = now();
      report.steps = await learn(trainer, made.views, C.steps, (share) => {
        step('learn', `${Math.floor(share * 100)}%`, 'now');
        $('progress').value = 0.62 + 0.38 * share;
        return enough || mine !== run;
      });
      alive();
      step('learn', mark('learnSeconds', l), 'done');
      report.load = await trainer.stats();
      if (report.deviceLost) throw new Error('The graphics chip stopped during learning.');
      mover.film(await corrected(trainer, person.frames));
      mover.seconds = clip.duration;
      report.totalSeconds = round((now() - afterLoad) / 1000);
      finish();
    } catch (error) {
      if (mine !== run) return;
      report.error = String(error?.stack ?? error).slice(0, 600);
      mover = null;
      $('[data-why]').textContent = error?.message ?? String(error);
      publish();
      view('stop');
      note('');
    } finally {
      clearInterval(clock);
      clip?.close();
      URL.revokeObjectURL(url);
    }
  }

  function publish() { $('textarea').value = JSON.stringify(report, null, 1); }

  function finish() {
    $('[data-summary]').textContent = `Made in ${report.totalSeconds} s from ${report.framesUsed} frames.`
      + (report.cropped > report.framesUsed / 4 ? ' Part of the person was outside the picture in many of them, which costs quality.' : '')
      + (report.filmed < 0.75 ? ' One side was barely filmed, so it is a guess from the other side and the nearest colours.' : '');
    publish();
    pick('As filmed');
    view('play');
    note('Drag to turn');
  }

  /** While looking: the cut-out, on a layer of its own because the main canvas belongs to the GPU. */
  function preview({ pixels, camera: { width, height } }) {
    const layer = document.createElement('canvas');
    layer.width = width;
    layer.height = height;
    const image = new ImageData(width, height);
    const bytes = new Uint8Array(pixels.buffer);
    for (let i = 0; i < bytes.length; i += 4) {
      const a = bytes[i + 3];
      if (a) for (let c = 0; c < 3; c++) image.data[i + c] = (bytes[i + c] * 255) / a;
      image.data[i + 3] = a;
    }
    layer.getContext('2d').putImageData(image, 0, 0);
    layer.className = 'ht-look';
    $('.ht-look')?.remove();
    $('.ht-stage').prepend(layer);
  }

  function pick(name) {
    current = name;
    since = now();
    if (name === 'As filmed') { yaw = 0; spin = false; }
    root.querySelectorAll('[data-move]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.move === name)));
  }

  let last = 0, busy = false;
  const times = [];
  function tick(at) {
    requestAnimationFrame(tick);
    const dt = Math.min(0.1, (at - last) / 1000);
    last = at;
    if (!mover || !trainer || busy || document.hidden) return;
    $('.ht-look')?.remove();
    if (spin) yaw += dt * 0.6;
    const t = (now() - since) / 1000;
    const bones = current === 'As filmed' ? mover.replay(t, mover.seconds) : mover.move(current, t);
    const { bones: placed, view: camera } = mover.view(bones, yaw, canvas.width, canvas.height);
    const slot = trainer.o.frames - 1;
    trainer.setBones(placed, slot);
    present({ ...camera, frame: slot });
    busy = true;
    const began = now();
    device.queue.onSubmittedWorkDone().then(() => {
      busy = false;
      if ($('[data-view=play]').hidden) return;
      times.push(now() - began);
      if (times.length === 60) {
        report.playMs = round([...times].sort((a, b) => a - b)[30]);
        publish();
      }
    }, () => { busy = false; });
  }
  requestAnimationFrame(tick);

  canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); spin = false; });
  canvas.addEventListener('pointermove', (e) => { if (e.buttons) yaw -= (e.movementX / canvas.clientWidth) * 4; });
  root.querySelectorAll('[data-move]').forEach((b) => b.addEventListener('click', () => pick(b.dataset.move)));
  root.querySelectorAll('input[type=file]').forEach((input) => {
    input.addEventListener('click', () => { load().catch(() => {}); });
    input.addEventListener('change', () => { const [file] = input.files; input.value = ''; if (file) make(file); });
  });
  root.querySelectorAll('[data-copy]').forEach((b) => b.addEventListener('click', async () => {
    const text = $('textarea');
    try { await navigator.clipboard.writeText(text.value); b.textContent = 'Copied'; } catch { view('play'); text.select(); document.execCommand('copy'); }
  }));
  return { report, make };
}
