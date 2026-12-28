// Where everything is. Metres, x east, z south, y up; the surveyed outlines live in geo.js.
import { TERRAIN, BUILDINGS, WALK } from './geo.js';
export { BUILDINGS };

// ── Terrain: the campus sits on a plateau, the railway and the sports field in the old moat
const T = Uint8Array.from(atob(TERRAIN.data), (c) => c.charCodeAt(0));
export const node = (i, j) => TERRAIN.min + T[j * TERRAIN.w + i] / 10;
export const BRIDGE = [[-330, -236], [-205, -200], [-106, -182], [-106, -141.5], [-118, -143.5], [-160, -151], [-205, -158], [-330, -178]]; // Yotsuya-mitsuke bridge
export function ground(x, z) {
  if (x < -104 && inside(BRIDGE, x, z)) return -0.9;
  const u = (x - TERRAIN.x) / TERRAIN.step, v = (z - TERRAIN.z) / TERRAIN.step, i = Math.floor(u), j = Math.floor(v);
  if (i < 0 || j < 0 || i >= TERRAIN.w - 1 || j >= TERRAIN.h - 1) return 0;
  const a = u - i, b = v - j;
  return (node(i, j) * (1 - a) + node(i + 1, j) * a) * (1 - b) + (node(i, j + 1) * (1 - a) + node(i + 1, j + 1) * a) * b;
}

// Doors: a point on a wall, the direction out of the building, the floors in use
export const DOORS = {
  1: { at: [-53.5, 47.4], n: [-0.41, -0.912], floors: [1, 4] }, 2: { at: [-12.6, -23.6], n: [0.919, -0.395], floors: [3, 12] },
  3: { at: [23.7, 45.4], n: [0.917, -0.399], floors: [1, 5] }, 6: { at: [27.1, -16.9], n: [-0.921, 0.389], floors: [2, 6] },
  7: { at: [-5.4, -71.2], n: [-0.4, -0.917], floors: [4, 11] }, 9: { at: [40.6, 92.4], n: [0.395, 0.919], floors: [2, 4] },
  10: { at: [56.4, 152.4], n: [-0.478, -0.878], floors: [1, 3] }, 11: { at: [119, 180], n: [-0.343, -0.939], floors: [2, 7] },
  12: { at: [-25.6, -78.3], n: [0.927, -0.375], floors: [2, 5] }, 13: { at: [12, 175.2], n: [-0.336, -0.942], floors: [2, 6] },
  L: { at: [80.2, 144.3], n: [-0.918, 0.397], floors: [2, 9] },
};

// Yotsuya station, Kojimachi entrance: centre of the front, direction it faces
export const STATION = { at: [-88.4, -197.5], n: [0.97, 0.243] };
const st = (a, b) => [STATION.at[0] + 0.243 * a + 0.97 * b, STATION.at[1] - 0.97 * a + 0.243 * b];
export const START = st(0, -4.8), TRAIN = st(0, -16);
export const HEADING = Math.atan2(...STATION.n);

// Roads with cars: centre line in driving direction (they keep left), width, speed, where the lights stop them
export const ROADS = [
  { p: [[-320, -212], [-205, -188], [-157, -180.5], [-116, -172], [-86, -165], [-61, -157], [6, -129], [55, -109], [92, -92], [115, -79], [138, -64], [208, -17], [280, 34]], w: 12.5, lanes: [-2.9, 2.9], v: 11, stop: [-83, -164.3] },
  { p: [[290, 60], [208, -1], [175, -22], [130, -52], [102, -70], [57, -92], [-27, -127], [-65, -143], [-92, -151], [-113, -156], [-157, -164], [-205, -174], [-320, -200]], w: 12.5, lanes: [-2.9, 2.9], v: 11, stop: [-59, -140.7] },
  { p: [[-92, -151], [-95, -139], [-108, -96], [-108.5, -66], [-109, -39], [-108, -34], [-74, 47], [-15, 179], [16, 250], [48, 278]], w: 7, lanes: [0], v: 7 },
  { p: [[95, -18], [115, 40], [131, 88], [143, 127], [190, 174], [218, 207]], w: 6, lanes: [0], v: 7 },
];
export const FIVE = [139, 163]; // the door that is not on the map
export const STATUE = [67.6, 142.6];
export const TAIYAKI = [[-62, 116], [-33, 25], [58, 60], [2, 122], [117, 198]];
export const CERTIFICATE = [[-101, -178], [40, -79], [-112, -46], [-33, -114], [-126, -50]];
export const FOOD = [[-20, -87], [-5, 17], [26, 24], [57, 94], [118, 175], [33, 157], [-44, 99], [-65, -133], [49, -8], [-66, -176]];
export const SPOTS = { station: st(0, 4), field: [-109, 8], church: [-66, -132], north: [-29, -106], main: [-65, 44], seven: [-22, -80], brick: [-25, 31], tower: [16, -27], statue: [66, 139], library: [77, 142], garden: [38, 36], courtyard: [14, 112] };

const solid = BUILDINGS.filter((b) => !b.air);
const ring = (p) => p.map((a, i) => [...a, ...p[(i + 1) % p.length]]);
export const SEGMENTS = WALK.flatMap(ring);
/** Building outlines (not upper storeys), for things that should not see or stand inside them. */
export const SOLID = solid.map((b) => b.p);

export function inside(poly, x, z) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}
/** Push a circle out of every segment. Mutates and returns p. */
export function pushOut(p, r, segs) {
  for (const [ax, az, bx, bz] of segs) {
    const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.z - az) * dz) / (dx * dx + dz * dz)));
    const ex = p.x - ax - dx * t, ez = p.z - az - dz * t, d = Math.hypot(ex, ez);
    if (d < r && d > 1e-6) { p.x += (ex / d) * (r - d); p.z += (ez / d) * (r - d); }
  }
  return p;
}

// ── Walkable grid (1 m cells) and distance fields for the arrow and the professor
const X0 = Math.floor(Math.min(...WALK[0].map((a) => a[0]))) - 1, Z0 = Math.floor(Math.min(...WALK[0].map((a) => a[1]))) - 1;
const W = Math.ceil(Math.max(...WALK[0].map((a) => a[0]))) + 1 - X0, H = Math.ceil(Math.max(...WALK[0].map((a) => a[1]))) + 1 - Z0, free = new Uint8Array(W * H);
for (let j = 0; j < H; j++) { // scanline: a cell is walkable when an odd number of edges lies to its left
  const z = Z0 + j + 0.5, cuts = [];
  for (const [ax, az, bx, bz] of SEGMENTS) if (az > z !== bz > z) cuts.push(ax + ((bx - ax) * (z - az)) / (bz - az));
  cuts.sort((a, b) => a - b);
  for (let k = 0; k + 1 < cuts.length; k += 2) for (let i = Math.max(0, Math.ceil(cuts[k] - X0 - 0.5)); i + 0.5 + X0 < cuts[k + 1]; i++) free[j * W + i] = 1;
}
for (const [ax, az, bx, bz] of SEGMENTS) { // keep a body's width from walls
  const l = Math.hypot(bx - ax, bz - az), n = Math.ceil(l * 2);
  for (let k = 0; k <= n; k++) {
    const x = ax + ((bx - ax) * k) / n, z = az + ((bz - az) * k) / n;
    for (let j = Math.floor(z - Z0 - 1); j <= z - Z0 + 1; j++) for (let i = Math.floor(x - X0 - 1); i <= x - X0 + 1; i++)
      if (i >= 0 && j >= 0 && i < W && j < H && Math.hypot(X0 + i + 0.5 - x, Z0 + j + 0.5 - z) < 0.75) free[j * W + i] = 0;
  }
}
const NEAR = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]];

export class Field {
  constructor(x, z) {
    const d = (this.d = new Float32Array(W * H).fill(Infinity)), c = nearestFree(x, z);
    d[c] = 0;
    const buckets = [[c]]; // Dial's algorithm: distances in half metres
    for (let b = 0; b < buckets.length; b++) for (const q of buckets[b] ?? []) {
      if (Math.floor(d[q] * 2) < b) continue;
      const i = q % W, j = (q / W) | 0;
      for (const [di, dj, w] of NEAR) {
        const a = i + di, e = j + dj, k = e * W + a;
        if (a < 0 || e < 0 || a >= W || e >= H || !free[k] || (di && dj && (!free[j * W + a] || !free[e * W + i]))) continue;
        if (d[q] + w < d[k] - 1e-4) { d[k] = d[q] + w; (buckets[Math.floor(d[k] * 2)] ??= []).push(k); }
      }
    }
  }
  at(x, z) { return this.d[nearestFree(x, z)]; }
  /** The point `ahead` metres further along the way there. */
  towards(x, z, ahead = 7) {
    let q = nearestFree(x, z);
    for (let n = 0; n < ahead; n++) {
      const i = q % W, j = (q / W) | 0; let best = q;
      for (const [di, dj] of NEAR) {
        const a = i + di, e = j + dj, k = e * W + a;
        if (a < 0 || e < 0 || a >= W || e >= H || (di && dj && (!free[j * W + a] || !free[e * W + i]))) continue;
        if (this.d[k] < this.d[best]) best = k;
      }
      if (best === q) break; q = best;
    }
    return [X0 + (q % W) + 0.5, Z0 + ((q / W) | 0) + 0.5];
  }
}
let home = null; // cells connected to the start, so nothing is ever placed out of reach
function nearestFree(x, z) {
  const i = Math.max(0, Math.min(W - 1, Math.floor(x - X0))), j = Math.max(0, Math.min(H - 1, Math.floor(z - Z0)));
  const ok = (k) => free[k] && (!home || home[k] < Infinity);
  if (ok(j * W + i)) return j * W + i;
  let best = -1, bd = Infinity;
  for (let r = 1; r < 60 && (best < 0 || r <= bd); r++) for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) {
    if (Math.max(Math.abs(a), Math.abs(b)) !== r) continue;
    const u = i + a, v = j + b, dd = Math.hypot(a, b);
    if (u >= 0 && v >= 0 && u < W && v < H && dd < bd && ok(v * W + u)) { bd = dd; best = v * W + u; }
  }
  return best;
}
export const fromStart = new Field(...START);
home = fromStart.d;
/** Nearest reachable spot to a point. */
export function spot([x, z]) {
  const k = nearestFree(x, z);
  return [X0 + (k % W) + 0.5, Z0 + ((k / W) | 0) + 0.5];
}
