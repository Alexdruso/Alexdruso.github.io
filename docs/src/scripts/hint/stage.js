// The place where the person stands: a WebGPU canvas for the person, and a
// canvas behind it for the floor with the angles the camera had.
import { SplatTrainer } from './trainer.js';
import { JOINTS } from './body.js';
import { Mover } from './moves.js';
import { reveal } from './person.js';

const RING = 0.62;
const WIDE = Math.PI / 36; // the ring in 72 parts
const calm = matchMedia('(prefers-reduced-motion: reduce)');

export class Stage {
  /** @param {HTMLElement} root holds canvas.hint-floor and canvas.hint-person */
  constructor(root, [width, height]) {
    this.root = root;
    this.floor = root.querySelector('.hint-floor');
    this.canvas = root.querySelector('.hint-person');
    Object.assign(this.canvas, { width, height });
    Object.assign(this, { yaw: 0.35, pitch: 0.1, spin: true, speed: 1, time: 0, motion: 'Stand', now: null, turn: 0, busy: false, times: [], fresh: true });
    this.#colours();
    new MutationObserver(() => this.#colours()).observe(document.body, { attributes: true, attributeFilter: ['class'] });
    new ResizeObserver(() => { this.fresh = true; }).observe(root);
    this.#hands();
    let last = 0;
    const tick = (at) => {
      requestAnimationFrame(tick);
      this.#frame(Math.min(0.1, (at - last) / 1000));
      last = at;
    };
    requestAnimationFrame(tick);
  }

  /** Shows a finished person. */
  async show(device, person) {
    const turn = ++this.turn;
    const trainer = await new SplatTrainer(device, {
      count: person.skin.length / 2, bones: JOINTS, frames: 1, maxWidth: this.canvas.width, maxHeight: this.canvas.height,
    }).init();
    if (turn !== this.turn) { trainer.destroy(); return; }
    trainer.setSplats({ params: person.splats, skin: person.skin });
    await this.#take({ trainer, own: true, rig: person.rig, person }, turn);
  }

  /** Shows a person that is still being learned. */
  watch({ trainer, rig }) {
    return this.#take({ trainer, own: false, rig }, ++this.turn);
  }

  async #take(next, turn) {
    const present = await next.trainer.attach(this.canvas);
    if (turn !== this.turn) { if (next.own) next.trainer.destroy(); return; }
    this.clear();
    this.now = { ...next, present, mover: new Mover(next.rig) };
  }

  /** Lets go of whoever is on stage; the canvas keeps the last picture until the next one. */
  clear() {
    if (this.now?.own) this.now.trainer.destroy();
    this.now = null;
    this.times = [];
  }

  /** Cancels a `show` that is still on its way, too. */
  leave() { this.turn++; this.clear(); }

  /** @param {string|{frames:object[], seconds:number}} motion a name from MOVES, or a clip's motion */
  play(motion) {
    this.motion = motion;
    this.time = 0;
    if (typeof motion !== 'string') { this.yaw = 0; this.spin = false; }
  }

  /** @param {'all'|'filmed'|'filled'} how */
  reveal(how) {
    const { trainer, person } = this.now ?? {};
    if (!person?.seen) return;
    trainer.device.queue.writeBuffer(trainer.b.params, 0, reveal(person, how));
    if (how === 'all') return;
    // Turn the least filmed side to the front.
    let best = 0, far = -1;
    for (let a = -Math.PI; a < Math.PI; a += WIDE) {
      const gap = Math.min(...person.angles.map((b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)))));
      if (gap > far) { far = gap; best = a; }
    }
    this.yaw = best;
    this.spin = false;
  }

  /** A small picture of the person, for the list of saved ones. */
  async thumbnail() {
    const { trainer, mover } = this.now;
    const width = 120, height = 160;
    const { bones, view } = mover.view(mover.move('Stand', 0), { yaw: 0.35, pitch: 0.1 }, width, height);
    trainer.setBones(bones, 0);
    const pixels = new Uint8Array((await trainer.pixels(view)).buffer);
    const image = new ImageData(width, height);
    for (let i = 0; i < image.data.length; i += 4) {
      const a = pixels[i + 3];
      if (a) for (let k = 0; k < 3; k++) image.data[i + k] = (pixels[i + k] * 255) / a;
      image.data[i + 3] = a;
    }
    const canvas = document.createElement('canvas');
    Object.assign(canvas, { width, height });
    canvas.getContext('2d').putImageData(image, 0, 0);
    return canvas.toDataURL('image/webp', 0.8);
  }

  /** Middle of the last 60 frame times, or null. */
  get pace() { return this.times.length < 60 ? null : [...this.times].sort((a, b) => a - b)[this.times.length >> 1]; }

  #frame(dt) {
    if (!this.now || this.busy || document.hidden) return;
    const { trainer, mover, present, person } = this.now;
    if (this.spin && !calm.matches) this.yaw += dt * 0.5;
    this.time += dt * this.speed;
    const named = typeof this.motion === 'string';
    const pose = named ? mover.move(this.motion, this.time) : mover.replay(this.motion, this.time);
    const { width, height } = this.canvas;
    const { bones, view, floor } = mover.view(pose, this, width, height);
    const slot = trainer.o.frames - 1;
    trainer.setBones(bones, slot);
    present({ ...view, frame: slot });
    this.#ring(floor, named ? person?.angles : null);
    this.root.classList.add('is-live');
    this.busy = true;
    const began = performance.now(), { times } = this;
    const done = () => { this.busy = false; };
    trainer.device.queue.onSubmittedWorkDone().then(() => {
      done();
      times.push(performance.now() - began);
      if (times.length > 60) times.shift();
    }, done);
  }

  /** The floor: blue marks where the camera was, a dashed line where it never was. */
  #ring(point, angles) {
    const c = this.floor, g = c.getContext('2d');
    if (this.fresh) {
      const sharp = Math.min(2, devicePixelRatio || 1);
      const [w, h] = [this.root.clientWidth, this.root.clientHeight].map((v) => Math.round(v * sharp));
      const [box, outer] = [this.canvas, this.root].map((e) => e.getBoundingClientRect());
      const k = (box.height / this.canvas.height) * sharp;
      Object.assign(c, { width: w, height: h });
      this.scale = [k, (box.left - outer.left) * sharp, (box.top - outer.top) * sharp, sharp];
      this.fresh = false;
    }
    const [k, left, top, sharp] = this.scale;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, c.width, c.height);
    const at = (a, r) => { const [x, y] = point(a, r); return [x * k + left, y * k + top]; };
    const arc = (from, to, r = RING) => {
      g.beginPath();
      for (let i = 0; i <= 48; i++) g.lineTo(...at(from + ((to - from) * i) / 48, r));
    };
    g.fillStyle = '#000';
    g.globalAlpha = 0.022;
    for (let r = 0.08; r < 0.4; r += 0.03) { arc(0, 2 * Math.PI, r); g.fill(); }
    g.globalAlpha = 0.5;
    g.lineWidth = sharp;
    g.strokeStyle = this.colour.soft;
    arc(0, 2 * Math.PI);
    g.stroke();
    if (!angles) return;
    g.globalAlpha = 1;
    g.lineWidth = 2.5 * sharp;
    for (let i = 0; i < 72; i++) {
      const a = i * WIDE;
      const filmed = angles.some((b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) < 0.2);
      g.strokeStyle = filmed ? this.colour.blue : this.colour.earth;
      if (filmed) { g.beginPath(); g.moveTo(...at(a, RING - 0.04)); g.lineTo(...at(a, RING + 0.04)); } else arc(a, a + WIDE * 0.55);
      g.stroke();
    }
  }

  #colours() {
    const style = getComputedStyle(this.root);
    this.colour = Object.fromEntries(['soft', 'blue', 'earth'].map((n) => [n, style.getPropertyValue(`--hint-${n}`).trim()]));
  }

  #hands() {
    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => { c.setPointerCapture(e.pointerId); this.spin = false; });
    c.addEventListener('pointermove', (e) => {
      if (!e.buttons) return;
      this.yaw -= (e.movementX / c.clientWidth) * 4;
      // A finger moving up or down scrolls the page.
      if (e.pointerType === 'mouse') this.pitch = Math.max(0, Math.min(0.9, this.pitch + (e.movementY / c.clientHeight) * 2));
    });
    c.addEventListener('keydown', (e) => {
      const by = { ArrowLeft: 0.2, ArrowRight: -0.2 }[e.key];
      if (!by) return;
      e.preventDefault();
      this.spin = false;
      this.yaw += by;
    });
  }
}
