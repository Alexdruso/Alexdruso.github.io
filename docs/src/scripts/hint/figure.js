// A synthetic person for testing the trainer: a jointed body whose surface is
// covered in splats. It stands in for a real video, so the test has known
// camera, known poses and a known right answer.

/** Joints: parent, then offset from the parent in metres. x is the person's left, y up, z forward. */
const JOINTS = [
  [-1, 0, 0.95, 0], [0, 0, 0.1, 0], [1, 0, 0.2, 0], [2, 0, 0.25, 0], [3, 0, 0.1, 0],
  [2, 0.185, 0.18, 0], [5, 0, -0.28, 0], [6, 0, -0.25, 0],
  [2, -0.185, 0.18, 0], [8, 0, -0.28, 0], [9, 0, -0.25, 0],
  [0, 0.095, -0.04, 0], [11, 0, -0.42, 0], [12, 0, -0.41, 0],
  [0, -0.095, -0.04, 0], [14, 0, -0.42, 0], [15, 0, -0.41, 0],
];
export const BONES = JOINTS.length;

const SHIRT = [0.82, 0.86, 0.84], STRIPE = [0.12, 0.34, 0.56], JEANS = [0.2, 0.26, 0.36];
const SKIN = [0.83, 0.62, 0.5], HAIR = [0.2, 0.14, 0.11], SHOE = [0.45, 0.27, 0.18];

/** Rounded tubes: joint, from, to, radii at both ends (x, z), colour. */
const PARTS = [
  [0, [0, -0.09, 0], [0, 0.1, 0], 0.165, 0.115, 0.15, 0.1, JEANS],
  [1, [0, -0.02, 0], [0, 0.2, 0], 0.148, 0.1, 0.165, 0.112, SHIRT],
  [2, [0, 0, 0], [0, 0.2, 0], 0.168, 0.115, 0.165, 0.09, SHIRT],
  [3, [0, -0.05, 0], [0, 0.07, 0.005], 0.055, 0.055, 0.05, 0.052, SKIN],
  [4, [0, 0.03, 0.012], [0, 0.13, 0], 0.07, 0.085, 0.076, 0.092, SKIN],
];
for (const [arm, leg, k] of [[5, 11, 1], [8, 14, -1]]) {
  PARTS.push(
    [arm, [0, 0, 0], [0, -0.17, 0], 0.062, 0.066, 0.056, 0.058, SHIRT],
    [arm, [0, -0.17, 0], [0, -0.28, 0], 0.043, 0.045, 0.038, 0.04, SKIN],
    [arm + 1, [0, 0, 0], [0, -0.24, 0], 0.039, 0.041, 0.027, 0.03, SKIN],
    [arm + 2, [0, -0.02, 0.005], [0, -0.13, 0.012], 0.022, 0.038, 0.017, 0.03, SKIN],
    [leg, [0, 0, 0], [0, -0.42, 0], 0.09, 0.098, 0.062, 0.068, JEANS],
    [leg + 1, [0, 0, 0], [0, -0.36, 0], 0.062, 0.068, 0.05, 0.055, JEANS],
    [leg + 2, [k * 0.006, -0.05, -0.04], [k * 0.012, -0.05, 0.15], 0.047, 0.036, 0.045, 0.026, SHOE],
  );
}

const REST = [];
JOINTS.forEach(([p, x, y, z]) => REST.push(p < 0 ? [x, y, z] : [REST[p][0] + x, REST[p][1] + y, REST[p][2] + z]));

const mul = (a, b) => [0, 3, 6].flatMap((r) => [0, 1, 2].map((c) => a[r] * b[c] + a[r + 1] * b[3 + c] + a[r + 2] * b[6 + c]));
const rotX = (a) => [1, 0, 0, 0, Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a)];
const rotY = (a) => [Math.cos(a), 0, Math.sin(a), 0, 1, 0, -Math.sin(a), 0, Math.cos(a)];
const rotZ = (a) => [Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a), 0, 0, 0, 1];

function random(seed) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** Shortest rotation taking +z to the unit vector n, as x, y, z, w. */
function facing([x, y, z]) {
  if (z < -0.9999) return [1, 0, 0, 0];
  const w = Math.sqrt((1 + z) / 2);
  return [-y / (2 * w), x / (2 * w), 0, w];
}

function paint(joint, x, y, z, n, base) {
  if (joint === 4) {
    if (y > (n[2] > 0.35 ? 0.16 : 0.04)) return HAIR;
    if (n[2] > 0.5 && Math.abs(Math.abs(x) - 0.03) < 0.012 && Math.abs(y - 0.085) < 0.008) return [0.12, 0.1, 0.1];
    if (n[2] > 0.6 && Math.abs(x) < 0.026 && Math.abs(y - 0.022) < 0.006) return [0.66, 0.36, 0.33];
  }
  if ((joint === 1 || joint === 2) && Math.sin((y + (joint === 2 ? 0.2 : 0)) * 88) > 0.35) return STRIPE;
  if ((joint === 13 || joint === 16) && y < -0.075) return [0.93, 0.92, 0.88];
  return base;
}

/**
 * Covers the body with flat splats.
 * With `template`, colours are plain and the surface is off by up to 1.5 cm:
 * that is what a body model predicted from a video gives the trainer to start from.
 */
export function makeSplats(count, { seed = 7, template = false } = {}) {
  const R = random(seed);
  const params = new Float32Array(count * 16);
  const skin = new Uint32Array(count * 2);
  const area = PARTS.map(([, a, b, x0, z0, x1, z1]) =>
    (Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) + (x0 + x1) * 0.8) * (x0 + z0 + x1 + z1) * (Math.PI / 2));
  const total = area.reduce((a, b) => a + b, 0);
  const spread = Math.sqrt(total / count);
  let i = 0;
  PARTS.forEach(([joint, A, B, x0, z0, x1, z1, base], pi) => {
    const end = pi === PARTS.length - 1 ? count : Math.min(count, i + Math.round((count * area[pi]) / total));
    const d = [B[0] - A[0], B[1] - A[1], B[2] - A[2]];
    const len = Math.hypot(...d);
    const cap = (x0 + x1) * 0.4;
    const flat = joint === 13 || joint === 16;
    for (; i < end; i++) {
      const s = -cap + R() * (len + 2 * cap);
      const t = Math.min(1, Math.max(0, s / len));
      const over = s < 0 ? s / cap : s > len ? (s - len) / cap : 0;
      const k = Math.sqrt(Math.max(0, 1 - over * over));
      const th = R() * 2 * Math.PI, c = Math.cos(th), q = Math.sin(th);
      const rx = (x0 + (x1 - x0) * t) * k, rz = (z0 + (z1 - z0) * t) * k;
      let p, n;
      if (flat) {
        p = [A[0] + d[0] * t + c * rx, A[1] + q * rz, A[2] + (s * d[2]) / len];
        n = [c * k, q * k, over];
      } else {
        p = [A[0] + c * rx, A[1] + (s * d[1]) / len, A[2] + d[2] * t + q * rz];
        n = [c * k, over * Math.sign(d[1]), q * k];
      }
      const nl = Math.hypot(...n) || 1;
      n = n.map((v) => v / nl);
      const j = REST[joint];
      let rgb = paint(joint, ...p, n, base);
      if (template) {
        const off = 0.015 * Math.sin(p[0] * 31 + joint) * Math.cos(p[1] * 23 + p[2] * 17);
        p = p.map((v, a) => v + n[a] * off);
        rgb = [0.5, 0.5, 0.5];
      } else {
        const light = 0.72 + 0.3 * Math.max(0, n[1] * 0.5 + n[0] * 0.35 + n[2] * 0.6);
        const weave = 0.94 + 0.12 * R();
        rgb = rgb.map((v) => v * light * weave);
      }
      const e = Math.log(spread * (template ? 0.75 : 0.55));
      params.set([
        j[0] + p[0], j[1] + p[1], j[2] + p[2], template ? 1 : 3,
        e, e, Math.log(spread * 0.15), 0,
        ...facing(n), ...rgb, 0,
      ], i * 16);
      // Blend with the parent bone within 7 cm of the joint, so elbows and knees bend smoothly.
      const parent = Math.max(0, JOINTS[joint][0]);
      const wp = Math.round(127 * Math.max(0, 1 - Math.hypot(...p) / 0.07));
      skin[i * 2] = joint | (parent << 8);
      skin[i * 2 + 1] = (255 - wp) | (wp << 8);
    }
  });
  return { params, skin };
}

/**
 * Bone matrices, straight to camera space (x right, y down, z away).
 * @param {{yaw?:number, distance?:number, sway?:number, walk?:number}} o
 *   yaw turns the person on the spot; walk is the phase of a walking cycle.
 */
export function pose({ yaw = 0, distance = 3, sway = 0, walk = null } = {}) {
  const r = JOINTS.map(() => [0, 0, 0]);
  r[5][2] = 0.3 + 0.08 * Math.sin(sway); r[8][2] = -0.3 + 0.08 * Math.sin(sway * 1.3);
  r[6][0] = -0.15 + 0.1 * Math.sin(sway * 0.7); r[9][0] = -0.15;
  r[4][1] = 0.1 * Math.sin(sway);
  if (walk !== null) {
    const s = Math.sin(walk);
    r[11][0] = -0.5 * s; r[14][0] = 0.5 * s;
    r[12][0] = 0.12 + 0.75 * Math.max(0, -Math.cos(walk)); r[15][0] = 0.12 + 0.75 * Math.max(0, Math.cos(walk));
    r[5][0] = 0.5 * s; r[8][0] = -0.5 * s; r[5][2] = 0.12; r[8][2] = -0.12;
    r[6][0] = r[9][0] = -0.4;
  }
  const M = [], T = [], out = new Float32Array(BONES * 12);
  JOINTS.forEach(([p, x, y, z], i) => {
    let m = mul(rotZ(r[i][2]), mul(rotY(r[i][1]), rotX(r[i][0])));
    if (p < 0) { m = mul(rotY(yaw), m); T[i] = [x, y, z]; } else {
      const a = M[p], t = T[p];
      T[i] = [0, 1, 2].map((k) => t[k] + a[k * 3] * x + a[k * 3 + 1] * y + a[k * 3 + 2] * z);
      m = mul(a, m);
    }
    M[i] = m;
    const o = REST[i];
    const w = [0, 1, 2].map((k) => T[i][k] - m[k * 3] * o[0] - m[k * 3 + 1] * o[1] - m[k * 3 + 2] * o[2]);
    out.set([
      m[0], m[1], m[2], w[0],
      -m[3], -m[4], -m[5], 0.88 - w[1],
      -m[6], -m[7], -m[8], distance - w[2],
    ], i * 12);
  });
  return out;
}
