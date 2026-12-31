// Moves for a learned person: each is a function of time that turns a few
// joints away from the rest pose (arms held a little out, legs straight).
import { JOINTS, POSE, PROPORTIONS } from './body.js';

// Joints of the rig, by the person's own left and right.
const HIPS = 1, BELLY = 35, CHEST = 37, NECK = 110, HEAD = 113;
const LEFT = { hip: 2, knee: 3, ankle: 4, shoulder: 75, elbow: 76, side: 1 };
const RIGHT = { hip: 18, knee: 19, ankle: 20, shoulder: 39, elbow: 40, side: -1 };
const SOLES = [6, 8, 22, 24];

// Rotations are vectors (axis times angle) with x to the person's left, y up, z forward.
const arm = (s, { swing = 0, raise = 0, bend = 0, sweep = 0 }) => ({
  // Lowered to the side first; the elbow folds the forearm forward.
  [s.shoulder]: [[0, 0, s.side * (raise - 0.55)], [-swing, 0, 0]],
  [s.elbow]: [[-0.74 * bend, -0.67 * s.side * bend, 0], [0, 0, s.side * sweep]],
});
const leg = (s, { lift = 0, bend = 0, out = 0, foot = 0 }) => ({
  [s.hip]: [[-lift, 0, 0], [0, 0, s.side * out]], [s.knee]: [[bend, 0, 0]], [s.ankle]: [[foot, 0, 0]],
});

/** Knees bent by d (0 to 1), weight over the feet; `point` stretches the feet in the air. */
const crouch = (d, point = 0) => {
  const down = { lift: 1.45 * d, bend: 1.9 * d, out: 0.12 * Math.min(1, d * 4), foot: -0.55 * d - Math.min(0, point) };
  return { [HIPS]: [[0.35 * d, 0, 0]], [CHEST]: [[0.15 * d, 0, 0]], [NECK]: [[-0.35 * d, 0, 0]], ...leg(LEFT, down), ...leg(RIGHT, down) };
};

export const MOVES = {
  Walk: (t) => {
    const p = t * 5.6, s = Math.sin(p);
    const step = (phase) => ({
      lift: 0.42 * Math.sin(phase), bend: 0.12 + 0.75 * Math.max(0, Math.cos(phase)) ** 1.5, foot: -0.12 * Math.sin(phase),
    });
    return {
      ...leg(LEFT, step(p)), ...leg(RIGHT, step(p + Math.PI)),
      ...arm(LEFT, { swing: -0.45 * s, bend: 0.35 - 0.2 * s }), ...arm(RIGHT, { swing: 0.45 * s, bend: 0.35 + 0.2 * s }),
      [HIPS]: [[0.03, -0.07 * s, 0]], [CHEST]: [[0, 0.14 * s, 0]], [HEAD]: [[0, -0.07 * s, 0]],
    };
  },
  Wave: (t) => ({
    ...arm(LEFT, { bend: 0.2 }), ...arm(RIGHT, { raise: 1.75, sweep: 0.75 + 0.4 * Math.sin(t * 8) }),
    [CHEST]: [[0, 0, 0.05]], [HEAD]: [[0, -0.1, 0.06 * Math.sin(t * 2)]],
  }),
  Dance: (t) => {
    const p = t * 6, s = Math.sin(p), c = Math.cos(p * 0.5);
    return {
      [HIPS]: [[0, 0.3 * c, 0.1 * s]], [BELLY]: [[0, 0, -0.1 * s]], [CHEST]: [[0, -0.3 * c, -0.08 * s]],
      ...leg(LEFT, { lift: 0.25 + 0.15 * s, bend: 0.5 + 0.3 * s, out: 0.14, foot: -0.25 - 0.15 * s }),
      ...leg(RIGHT, { lift: 0.25 - 0.15 * s, bend: 0.5 - 0.3 * s, out: 0.14, foot: -0.25 + 0.15 * s }),
      ...arm(LEFT, { raise: 0.9 + 0.5 * s, bend: 1.3, swing: 0.3 }), ...arm(RIGHT, { raise: 0.9 - 0.5 * s, bend: 1.3, swing: 0.3 }),
      [HEAD]: [[0.08 * Math.sin(p * 2), 0.1 * c, 0]],
    };
  },
  Jump: (t) => {
    // Crouch, push off, fly, land softly, wait.
    const c = (t * 0.7) % 1;
    const between = (from, to) => Math.min(1, Math.max(0, (c - from) / (to - from)));
    const hump = (from, top, to) => Math.sin((between(from, top) - between(top, to)) * Math.PI / 2);
    const air = between(0.38, 0.72), up = Math.sin(air * Math.PI);
    return {
      ...crouch(0.62 * hump(0, 0.26, 0.38) + 0.5 * hump(0.72, 0.82, 1), 0.7 * (hump(0, 0.26, 0.38) - up)),
      ...arm(LEFT, { swing: -0.7 * hump(0, 0.26, 0.38), raise: 1.15 * up, bend: 0.25 }),
      ...arm(RIGHT, { swing: -0.7 * hump(0, 0.26, 0.38), raise: 1.15 * up, bend: 0.25 }),
      rise: 0.19 * 4 * air * (1 - air),
    };
  },
  Squat: (t) => {
    const d = 0.5 - 0.5 * Math.cos(t * 2.6);
    return { ...crouch(d), ...arm(LEFT, { swing: 1.35 * d, bend: 0.15 }), ...arm(RIGHT, { swing: 1.35 * d, bend: 0.15 }) };
  },
  Stand: (t) => ({
    ...arm(LEFT, { bend: 0.2 }), ...arm(RIGHT, { bend: 0.2 }),
    [CHEST]: [[0.015 * Math.sin(t * 1.6), 0, 0]], [HEAD]: [[0, 0.12 * Math.sin(t * 0.7), 0]],
  }),
};

function rotation([x, y, z]) {
  const a = Math.hypot(x, y, z);
  if (a < 1e-8) return [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const s = Math.sin(a), c = 1 - Math.cos(a);
  const [i, j, k] = [x / a, y / a, z / a];
  return [
    1 - c * (j * j + k * k), c * i * j - s * k, c * i * k + s * j,
    c * i * j + s * k, 1 - c * (i * i + k * k), c * j * k - s * i,
    c * i * k - s * j, c * j * k + s * i, 1 - c * (i * i + j * j),
  ];
}
const times = (a, b) => [0, 3, 6].flatMap((r) => [0, 1, 2].map((c) => a[r] * b[c] + a[r + 1] * b[3 + c] + a[r + 2] * b[6 + c]));
const apply = (a, x, y, z) => [a[0] * x + a[1] * y + a[2] * z, a[3] * x + a[4] * y + a[5] * z, a[6] * x + a[7] * y + a[8] * z];

/** What moving a person needs from the body model, in a form that can be saved. */
export function rig(body, person) {
  const pose = new Float32Array(POSE);
  pose.set(person.proportions, PROPORTIONS);
  const state = body.skeleton(pose);
  return {
    parents: Uint8Array.from(body.parents),
    still: body.matrices(state, [0, 0, 0]),
    joints: body.joints3d(state, [0, 0, 0]),
  };
}

/** Poses a person for the renderer. */
export class Mover {
  /** @param {{parents:Uint8Array, still:Float32Array, joints:Float32Array}} rig */
  constructor({ parents, still, joints }) {
    Object.assign(this, { parents, still, joints });
    this.ground = Math.max(...SOLES.map((j) => joints[j * 3 + 1])) + 0.03;
    this.top = Math.min(...Array.from({ length: JOINTS }, (_, j) => joints[j * 3 + 1]));
  }

  /** Bones in body space for a move at time t (seconds). */
  move(name, t) {
    const { rise = 0, ...turns } = MOVES[name](t);
    const P = this.joints;
    const R = [], T = [];
    const out = new Float32Array(JOINTS * 12);
    for (let j = 0; j < JOINTS; j++) {
      const parent = this.parents[j];
      let r = parent === 255 ? [1, 0, 0, 0, 1, 0, 0, 0, 1] : R[parent];
      let t0 = parent === 255 ? [0, 0, 0] : T[parent];
      if (turns[j]) {
        // To camera axes: y and z flip.
        let own = [1, 0, 0, 0, 1, 0, 0, 0, 1];
        for (const [x, y, z] of turns[j]) own = times(rotation([x, -y, -z]), own);
        const p = [P[j * 3], P[j * 3 + 1], P[j * 3 + 2]];
        const q = apply(own, ...p);
        const d = apply(r, p[0] - q[0], p[1] - q[1], p[2] - q[2]);
        t0 = [t0[0] + d[0], t0[1] + d[1], t0[2] + d[2]];
        r = times(r, own);
      }
      R[j] = r; T[j] = t0;
      place(out, j, r, t0, this.still);
    }
    // Keep the lower foot on the floor, or `rise` above it.
    const low = Math.max(...SOLES.map((j) => apply(R[j], P[j * 3], P[j * 3 + 1], P[j * 3 + 2])[1] + T[j][1])) + 0.03;
    for (let j = 0; j < JOINTS; j++) out[j * 12 + 7] += this.ground - low - rise;
    return out;
  }

  /** The motion of a clip, there and back, on the spot. */
  replay({ frames, seconds }, t) {
    const n = frames.length;
    const at = Math.min(1, Math.abs(((t / seconds) % 2 + 2) % 2 - 1)) * (n - 1);
    const i = Math.max(0, Math.min(n - 2, Math.floor(at))), f = at - i;
    const a = frames[i], b = frames[i + 1] ?? a;
    const out = new Float32Array(JOINTS * 12);
    const pivot = (j, k) => a.pivots[j * 4 + k] * (1 - f) + b.pivots[j * 4 + k] * f;
    for (let e = 0; e < out.length; e++) out[e] = a.bones[e] * (1 - f) + b.bones[e] * f;
    const shift = [
      this.joints[HIPS * 3] - pivot(HIPS, 0),
      this.ground - 0.03 - Math.max(...SOLES.map((j) => pivot(j, 1))),
      this.joints[HIPS * 3 + 2] - pivot(HIPS, 2),
    ];
    for (let j = 0; j < JOINTS; j++) for (let k = 0; k < 3; k++) out[j * 12 + k * 4 + 3] += shift[k];
    return out;
  }

  /**
   * Turns the whole person and puts the camera in front: bones and a view for SplatTrainer,
   * and `floor(angle, radius)`, where a point on the floor around the person is in the picture.
   */
  view(bones, { yaw, pitch = 0.1 }, width, height) {
    const focal = 1.9 * height;
    const tall = (this.ground - this.top) * 1.34;
    const distance = Math.max((focal * tall) / height, (focal * 1.6) / width);
    const out = new Float32Array(bones.length);
    const turn = times(rotation([pitch, 0, 0]), rotation([0, yaw, 0]));
    const middle = this.ground - tall * 0.41;
    const move = apply(turn, 0, -middle, 0);
    move[2] += distance;
    for (let j = 0; j < JOINTS; j++) place(out, j, turn, move, bones);
    return {
      bones: out,
      view: { width, height, fx: focal, fy: focal, cx: width / 2, cy: height / 2, zNear: distance - 1.5, zFar: distance + 1.5, bg: 0 },
      floor: (angle, radius) => {
        const p = apply(turn, radius * Math.sin(angle), this.ground, -radius * Math.cos(angle)).map((v, k) => v + move[k]);
        return [(p[0] / p[2]) * focal + width / 2, (p[1] / p[2]) * focal + height / 2];
      },
    };
  }
}

/** out[j] = (r, t) after the matrix of joint j in `bones`. */
function place(out, j, r, t, bones) {
  const o = j * 12;
  for (let c = 0; c < 4; c++) {
    const v = apply(r, bones[o + c], bones[o + 4 + c], bones[o + 8 + c]);
    for (let k = 0; k < 3; k++) out[o + k * 4 + c] = v[k] + (c === 3 ? t[k] : 0);
  }
}
