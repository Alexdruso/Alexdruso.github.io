// From a clip to a person, and from another clip to a motion for that person.
// No page code in here: `tell` reports what is going on.
import { createDevice } from './trainer.js';
import { Body } from './body.js';
import { angles, assemble, corrected, figure, learn, prepare, steady } from './avatar.js';
import { download, loadEyes, openVideo } from './see.js';
import { rig } from './moves.js';

const FULL = { frames: 40, copy: 100, width: 288, height: 512, splats: 24000, steps: 1600 };
// ?quick: a tiny run that only checks that every part works.
const QUICK = { frames: 6, copy: 5, width: 144, height: 256, splats: 5000, steps: 60 };
/** Pictures a second when copying a motion: enough for a dance, and half the work of the full clip. */
const COPY_RATE = 10;

const now = () => performance.now();
const round = (v, digits = 1) => Number(v.toFixed(digits));

export class Stopped extends Error {}

export class Maker {
  /**
   * @param {{models:string, wasm?:string, provider?:string}} assets `models`: folder with the
   *   files made by scripts/hint/*.py
   */
  constructor(assets, { quick = false, show }) {
    Object.assign(this, { assets, size: quick ? QUICK : FULL, show, report: {}, run: 0, onlost: () => {} });
  }

  /** The graphics chip, shared by learning and showing. */
  device() {
    return (this.gpu ??= createDevice().then(({ device }) => {
      device.addEventListener('uncapturederror', (e) => {
        this.report.gpuErrors = [...(this.report.gpuErrors ?? []), e.error.message.slice(0, 200)].slice(0, 4);
      });
      device.lost.then((info) => {
        if (info.reason === 'destroyed') return;
        this.report.deviceLost = info.message || 'unknown';
        this.gpu = this.loading = null;
        this.onlost();
      });
      return device;
    }).catch((error) => { this.gpu = null; throw error; }));
  }

  /** The networks and the body model; `tell` gets the share that has arrived. */
  load(tell) {
    this.telling = tell ?? this.telling;
    return (this.loading ??= (async () => {
      const began = now();
      const { models } = this.assets;
      const [eyes, table, about] = await Promise.all([
        loadEyes(this.assets, (share) => { this.arrived = share; this.telling?.(share); }),
        download(models, ['body.bin']), fetch(`${models}body.json`).then((r) => r.json()),
        this.device(),
      ]);
      this.eyes = eyes;
      this.body = new Body(table.buffer, about);
      eyes.figure = (look, ...camera) => figure(this.body, look, ...camera);
      this.loadSeconds = round((now() - began) / 1000);
    })().catch((error) => { this.loading = null; throw error; }));
  }

  /** Makes whatever is running stop at its next step. */
  stop() { this.run++; }

  #turn() {
    const mine = ++this.run;
    return () => { if (mine !== this.run) throw new Stopped(); };
  }

  /**
   * Opens a clip. Called before anything is waited for, while the browser still sees the visitor's
   * tap: an iPhone may refuse to play it later. Whoever calls this has to close it.
   */
  #open(file, ...how) {
    const url = URL.createObjectURL(file);
    const opened = openVideo(url, ...how);
    opened.catch(() => {}); // reported when somebody waits for it
    return { opened, close: () => { opened.then((clip) => clip.close(), () => {}).finally(() => URL.revokeObjectURL(url)); } };
  }

  /** Finds the person in evenly spaced frames of a clip. */
  async #look({ opened, close }, size, alive, tell) {
    const { eyes } = this;
    Object.assign(eyes, { box: null, spent: { cut: 0, pose: 0 }, searches: 0 });
    try {
      const clip = await opened.catch((error) => { alive(); throw error; });
      alive();
      const looks = [];
      let reading = 0, cropped = 0;
      for (let i = 0; i < clip.count; i++) {
        const t = now();
        const picture = await clip.frame(i);
        reading += now() - t;
        const look = await eyes.look(picture, size);
        alive();
        if (look) { looks.push(look); cropped += look.cropped; }
        tell({ step: 'see', share: (i + 1) / clip.count, look });
      }
      const n = clip.count;
      Object.assign(this.report, {
        clip: { seconds: round(clip.duration), size: [clip.width, clip.height] },
        framesUsed: looks.length, cropped,
        cutoutCheck: { difference: eyes.cutDifference === null ? 'failed' : round(eyes.cutDifference, 4), onProcessor: eyes.onProcessor, searches: eyes.searches },
        msPerFrame: { read: round(reading / n), cutout: round(eyes.spent.cut / n), pose: round(eyes.spent.pose / n) },
      });
      if (looks.length < Math.min(8, n / 2)) throw new Error('There was no person to find in enough of this video. One person, head to feet in the picture, works best.');
      return { looks, seconds: clip.duration };
    } finally {
      close();
    }
  }

  async #begin(kind, tell) {
    const alive = this.#turn();
    for (const k of Object.keys(this.report)) delete this.report[k];
    Object.assign(this.report, { version: 2, kind, browser: navigator.userAgent });
    tell({ step: 'load', share: this.arrived ?? 0 });
    await this.load((share) => tell({ step: 'load', share }));
    alive();
    this.report.loadSeconds = this.loadSeconds;
    return alive;
  }

  /**
   * Learns the person in a clip.
   * @param {(o:{step:string, share:number, look?:object, stage?:object})=>void} tell
   * @param {()=>boolean} enough asked during learning; true ends it early
   * @returns {Promise<object>} the person as plain data (see person.js)
   */
  async make(file, tell, enough = () => false) {
    const { report, size } = this;
    const clip = this.#open(file, () => size.frames);
    const alive = await this.#begin('person', tell).catch((error) => { clip.close(); throw error; });
    const device = await this.device();
    const began = now();
    const took = (name, from) => { report[name] = round((now() - from) / 1000, 2); };
    const { looks, seconds } = await this.#look(clip, size, alive, tell);
    took('seeSeconds', began);

    tell({ step: 'prepare', share: 0 });
    await new Promise((r) => setTimeout(r, 30));
    const p = now();
    const person = assemble(this.body, looks);
    const { trainer, views, skin, seen, filmed } = await prepare(device, this.body, person, looks, {
      splats: size.splats, spare: 1, maxWidth: this.show[0], maxHeight: this.show[1],
    });
    try {
      alive();
      report.filmed = round(filmed, 2);
      const bodyRig = rig(this.body, person);
      took('prepareSeconds', p);

      const l = now();
      tell({ step: 'learn', share: 0, stage: { trainer, rig: bodyRig } });
      report.steps = await learn(trainer, views, size.steps, (share) => {
        alive();
        tell({ step: 'learn', share });
        return enough();
      });
      took('learnSeconds', l);
      report.load = await trainer.stats();
      const [splats, frames] = await Promise.all([trainer.read(trainer.b.params), corrected(trainer, person.frames)]);
      alive();
      if (report.deviceLost) throw new Error('The graphics chip stopped during learning. Closing other apps can help.');
      report.totalSeconds = round((now() - began) / 1000);
      return {
        splats: new Float32Array(splats), skin, seen, filmed, rig: bodyRig, angles: angles(frames),
        clip: { seconds, frames: frames.map(({ bones, pivots }) => ({ bones: bones.slice(), pivots: pivots.slice() })) },
        shape: person.shape, proportions: person.proportions, cropped: report.cropped / looks.length,
      };
    } finally {
      tell({ step: 'end' });
      trainer.destroy();
    }
  }

  /** The motion of the person in a clip, for the body of the given person. */
  async copy(file, { shape, proportions }, tell) {
    const clip = this.#open(file, (s) => Math.max(5, Math.min(this.size.copy, Math.round(s * COPY_RATE))));
    const alive = await this.#begin('motion', tell).catch((error) => { clip.close(); throw error; });
    const began = now();
    const { looks, seconds } = await this.#look(clip, null, alive, tell);
    const { frames } = assemble(this.body, looks, { shape, proportions });
    this.report.totalSeconds = round((now() - began) / 1000);
    return { seconds, frames: steady(frames) };
  }
}
