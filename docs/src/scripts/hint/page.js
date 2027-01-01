// The screens of /hint/. The markup is in pages/hint/index.astro.
import { Maker, Stopped } from './maker.js';
import { MOVES } from './moves.js';
import { openFigure, saved } from './person.js';
import { Stage } from './stage.js';

const SHOW = [720, 960];
const CAPTIONS = {
  arrive: 'Drag to look around',
  film: 'Phone stays still, you turn once',
  play: 'Blue marks: angles filmed. Dashed: filled in by symmetry.',
};

/** @param {HTMLElement} root  @param {{models:string}} assets */
export function mount(root, assets) {
  const $ = (s) => root.querySelector(s);
  const all = (s) => root.querySelectorAll(s);
  const quick = new URLSearchParams(location.search).has('quick');
  const show = quick ? [240, 320] : SHOW;
  const stage = new Stage($('.hint-stage'), show);
  const maker = new Maker(assets, { quick, show });

  let figure;          // the drawn person of the first screen
  let own = null;      // the visitor's person
  let copied = null;   // a motion from another video, for `own`
  let working = false;
  let on = null;       // who is on stage
  let screen = '';

  // --- Screens ---

  const caption = (text) => { $('.hint-caption').textContent = text; };
  const go = (name) => { history.replaceState(null, '', `#${name}`); route(); };

  function route() {
    let want = location.hash.slice(1) || 'arrive';
    if (!root.querySelector(`[data-view="${want}"]`) || (want === 'learn' && !working) || (want === 'play' && !own)
      || (want === 'stop' && !maker.report.error)) want = 'arrive';
    if (want !== 'learn' && working) { working = false; maker.stop(); }
    const moved = screen && want !== screen;
    screen = want;
    root.dataset.now = want;
    all('[data-view]').forEach((s) => { s.hidden = s.dataset.view !== want; });
    if (want !== 'learn') $('.hint-look')?.remove();
    if (CAPTIONS[want]) caption(CAPTIONS[want]);
    if (want === 'arrive' || want === 'film') { put('figure'); pick(want === 'film' ? 'Stand' : 'Walk'); if (want === 'film') stage.spin = true; }
    if (want === 'arrive') list();
    if (want === 'play') { put('own'); reveal('all'); }
    if (moved) {
      $(`[data-view="${want}"] h1`).focus({ preventScroll: true });
      if (root.getBoundingClientRect().top < 0) root.scrollIntoView();
    }
  }
  addEventListener('hashchange', route);
  all('[data-go]').forEach((b) => b.addEventListener('click', () => { location.hash = b.dataset.go; }));

  /** Puts the drawn person or the visitor's on stage. */
  async function put(who) {
    const person = who === 'own' ? own : 'figure';
    if (on === person) return;
    on = person;
    stage.leave();
    try {
      const device = await maker.device();
      if (who === 'figure') figure ??= await openFigure(`${assets.models}figure.bin`);
      if (on === person) await stage.show(device, who === 'own' ? own : figure);
    } catch (error) {
      if (on !== person) return;
      on = null;
      problem(navigator.gpu ? `The 3D view could not start: ${error.message}` : 'This browser has no WebGPU, which this page needs. A recent Chrome or Edge on a phone or computer has it, and so does a recent Safari.');
    }
  }
  function problem(text) {
    $('[data-problem]').textContent = text;
    $('[data-problem]').hidden = false;
    $('[data-start]').hidden = true;
  }
  // A phone may take the graphics chip away while the page is in the background.
  let losses = 0;
  maker.onlost = () => {
    on = null;
    stage.leave();
    if (!working && losses++ < 3) route();
  };

  // --- Moves ---

  const pressed = (list, is) => list.forEach((b) => b.setAttribute('aria-pressed', String(is(b))));
  const button = (name) => {
    const b = document.createElement('button');
    Object.assign(b, { type: 'button', className: 'hint-button', textContent: name });
    b.dataset.move = name;
    b.addEventListener('click', () => pick(name));
    return b;
  };
  all('[data-moves]').forEach((group) => {
    group.append(...group.dataset.moves.split(' ').map(button));
    if ('own' in group.dataset) group.append(button('As filmed'), button('Copied'));
  });
  const extras = () => { $('[data-own] [data-move="Copied"]').hidden = !copied; };

  function pick(name) {
    const motion = { 'As filmed': own?.clip, Copied: copied }[name] ?? (MOVES[name] ? name : 'Stand');
    stage.play(motion);
    if (screen === 'play') caption(typeof motion === 'string' ? CAPTIONS.play : 'Drag to look around');
    stage.speed = screen === 'play' ? Number($('.hint-speed input').value) : 1;
    pressed(all('[data-move]'), (b) => b.dataset.move === name);
  }
  $('.hint-speed input').addEventListener('input', (e) => { stage.speed = Number(e.target.value); });

  function reveal(how) {
    stage.reveal(how);
    pressed(all('[data-reveal]'), (b) => b.dataset.reveal === how);
  }
  all('[data-reveal]').forEach((b) => b.addEventListener('click', () => {
    if (typeof stage.motion !== 'string') pick('Stand');
    reveal(b.dataset.reveal);
  }));

  // --- From a clip ---

  const step = (id, state, text) => {
    const li = $(`[data-step="${id}"]`);
    li.className = state;
    li.querySelector('output').textContent = text;
  };
  const percent = (share) => `${Math.floor(share * 100)}%`;
  const clock = (big, unit) => { $('[data-clock]').textContent = big; $('[data-unit]').textContent = unit; };

  /** Turns the maker's reports into the list, the bar and the time left. */
  function progress(kind) {
    const ORDER = kind === 'make' ? ['load', 'see', 'prepare', 'learn'] : ['load', 'see'];
    all('[data-step]').forEach((li) => { li.hidden = !ORDER.includes(li.dataset.step); step(li.dataset.step, '', ''); });
    let at = '', since = 0, wait = Number(localStorage.getItem('hint-learn')) || 8;
    const left = (seconds) => clock(Math.max(1, Math.round(seconds)), ' s left');
    return ({ step: id, share, look, stage: scene }) => {
      if (id === 'end') { on = null; stage.leave(); return; }
      if (id !== at) {
        ORDER.slice(0, ORDER.indexOf(id)).forEach((s) => step(s, 'done', 'Done'));
        at = id;
        since = performance.now();
        if (id === 'see') clock('', 'Looking at the video');
      }
      step(id, 'now', id === 'prepare' ? 'Working' : id === 'load' && share >= 1 ? 'Starting' : percent(share));
      const spent = (performance.now() - since) / 1000;
      const bar = $('progress');
      if (id === 'load') {
        bar.value = share;
        clock(share < 1 ? percent(share) : '', share < 1 ? ' downloaded' : 'Starting the networks');
      } else if (id === 'see') {
        bar.value = kind === 'make' ? 0.65 * share : share;
        if (look && kind === 'make') preview(look);
        // The first picture takes longer than the others, so the estimate waits for a few.
        if (share > 0.1) left((spent * (1 - share)) / share + (kind === 'make' ? wait + 2 : 0));
      } else if (id === 'prepare') {
        bar.value = 0.67;
        left(wait + 2);
      } else {
        bar.value = 0.68 + 0.32 * share;
        if (scene) {
          $('.hint-look')?.remove();
          stage.watch(scene);
          pick('Stand');
          stage.spin = true;
          on = 'learning';
          caption('Drag to turn while it sharpens');
          $('[data-enough]').hidden = false;
        }
        if (share > 0.03) left((spent * (1 - share)) / share);
        if (share >= 1) { try { localStorage.setItem('hint-learn', spent.toFixed(1)); } catch { /* only a better guess */ } }
      }
    };
  }

  let enough = false;
  $('[data-enough]').addEventListener('click', () => { enough = true; });
  $('[data-cancel]').addEventListener('click', () => { history.back(); });

  async function work(kind, file) {
    const person = own;
    enough = false;
    working = true;
    $('[data-enough]').hidden = true;
    $('[data-title]').textContent = kind === 'make' ? 'Learning you' : 'Reading the moves';
    location.hash = 'learn';
    if (kind === 'make') caption('The person appears here');
    let awake;
    navigator.wakeLock?.request('screen').then((lock) => { awake = lock; if (!working) lock.release(); }, () => {});
    try {
      const tell = progress(kind);
      if (kind === 'make') {
        const made = await maker.make(file, tell, () => enough);
        own = made;
        copied = null;
      } else {
        copied = await maker.copy(file, person, tell);
      }
      working = false;
      extras();
      numbers();
      go('play');
      pick(kind === 'make' ? 'Walk' : 'Copied');
      if (kind === 'make') stage.spin = true;
      message(kind);
    } catch (error) {
      if (error instanceof Stopped) return; // somebody else is in charge of the page now
      working = false;
      // Safari leaves the message out of the stack.
      maker.report.error = `${error?.name}: ${error?.message} ${error?.stack ?? ''}`.slice(0, 600);
      if (error?.video) maker.report.video = error.video;
      numbers();
      $('[data-why]').textContent = error?.message ?? String(error);
      caption('');
      go('stop');
    } finally {
      awake?.release();
    }
  }

  all('[data-clip]').forEach((input) => {
    // Downloading starts while the clip is being picked.
    input.addEventListener('click', () => { maker.load().catch(() => {}); });
    input.addEventListener('change', () => {
      const [file] = input.files;
      input.value = '';
      if (file) work(input.dataset.clip, file);
    });
  });

  /** While looking: the cut-out, on a layer of its own because the main canvas belongs to the GPU. */
  function preview({ pixels, camera: { width, height } }) {
    let layer = $('.hint-look');
    if (!layer) {
      stage.leave();
      on = null;
      layer = Object.assign(document.createElement('canvas'), { width, height, className: 'hint-look' });
      $('.hint-stage').append(layer);
    }
    const image = new ImageData(width, height);
    const bytes = new Uint8Array(pixels.buffer);
    for (let i = 0; i < bytes.length; i += 4) {
      const a = bytes[i + 3];
      if (a) for (let c = 0; c < 3; c++) image.data[i + c] = (bytes[i + c] * 255) / a;
      image.data[i + 3] = a;
    }
    layer.getContext('2d').putImageData(image, 0, 0);
  }

  // --- After it is made ---

  function message(kind) {
    const { totalSeconds, framesUsed } = maker.report;
    const text = kind === 'copy' ? [`Read ${framesUsed} poses in ${totalSeconds} s. The person stays on the spot, so steps and jumps lose their travel.`]
      : [`Made in ${totalSeconds} s from ${framesUsed} pictures.`,
        own.cropped > 0.25 && 'Part of the person was outside many of them, which costs quality.',
        own.filmed < 0.75 && 'One side was barely filmed, so it is a guess from the other side and the nearest colours.'];
    $('[data-message]').textContent = text.filter(Boolean).join(' ');
    saveButton();
  }
  function saveButton() {
    const b = $('[data-save]');
    b.disabled = Boolean(own?.id);
    b.textContent = own?.id ? 'Saved' : 'Save on this device';
  }
  $('[data-save]').addEventListener('click', async (e) => {
    e.target.disabled = true;
    const person = own, id = Date.now();
    try {
      await saved.put({ ...person, id, picture: await stage.thumbnail() });
      person.id = id;
      $('[data-message]').textContent = 'Saved in this browser. It opens straight away from the first screen.';
    } catch {
      $('[data-message]').textContent = 'This browser would not save it. Private windows and full storage are the usual reasons.';
    }
    saveButton();
  });

  async function list() {
    const people = await saved.all();
    $('[data-saved]').hidden = !people.length;
    $('.hint-people').replaceChildren(...people.map((person) => {
      const name = new Date(person.id).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
      const open = Object.assign(document.createElement('button'), { type: 'button', className: 'hint-button' });
      open.append(Object.assign(new Image(60, 80), { src: person.picture, alt: '' }), name);
      open.addEventListener('click', () => {
        own = person;
        copied = null;
        extras();
        $('[data-numbers]').hidden = true;
        $('[data-message]').textContent = '';
        saveButton();
        location.hash = 'play';
        route();
        pick('Walk');
      });
      const drop = Object.assign(document.createElement('button'), { type: 'button', className: 'hint-drop', textContent: 'Delete' });
      drop.setAttribute('aria-label', `Delete the person saved ${name}`);
      drop.addEventListener('click', async () => {
        if (drop.textContent === 'Delete') { drop.textContent = 'Tap again to delete'; return; }
        await saved.remove(person.id);
        if (own?.id === person.id) own = null;
        list();
      });
      const li = document.createElement('li');
      li.append(open, drop);
      return li;
    }));
  }

  // --- Numbers, for finding out how a device did ---

  function numbers() {
    if (stage.pace) maker.report.playMs = Number(stage.pace.toFixed(1));
    $('[data-numbers]').hidden = false;
    $('textarea').value = JSON.stringify(maker.report, null, 1);
  }
  $('[data-numbers]').addEventListener('toggle', numbers);
  all('[data-copy]').forEach((b) => b.addEventListener('click', async () => {
    numbers();
    try { await navigator.clipboard.writeText($('textarea').value); b.textContent = 'Copied'; } catch { $('textarea').select(); }
  }));

  extras();
  route();
  return { stage, maker };
}
