// The Yotsuya campus as a plan. Coordinates are in "map units", read off Sophia's
// public accessibility map, and turned into metres by P().
export const S = 0.3;
export const P = (px, py) => [(px - 640) * S, (py - 440) * S];

const box = (a, b, c, d) => [[a, b], [c, b], [c, d], [a, d]];
const oval = (x, y, rx, ry, n = 24) => Array.from({ length: n }, (_, i) => [x + rx * Math.cos((i / n) * 2 * Math.PI), y + ry * Math.sin((i / n) * 2 * Math.PI)]);

// id, footprint, height in metres, wall material. `lift` starts the walls higher up;
// `air` parts are upper storeys that nobody can bump into. Shapes follow photos of the campus.
export const BUILDINGS = [
  { id: '6', p: [[527, 147], [617, 235], [600, 350], [600, 380], [580, 392], [520, 392], [497, 357], [432, 357], [363, 318]], h: 6, m: 'dark' },
  // Sophia Tower steps back three times behind white vertical fins
  { air: 1, p: [[527, 147], [617, 235], [600, 350], [600, 380], [580, 392], [520, 392], [497, 357], [432, 357], [363, 318]], lift: 6, h: 20.4, m: 'fins' },
  { air: 1, p: [[405, 274], [527, 147], [617, 235], [600, 350], [497, 357], [450, 340]], lift: 20.4, h: 38.4, m: 'fins' },
  { air: 1, p: [[438, 240], [517, 158], [597, 236], [585, 334], [505, 338], [462, 304]], lift: 38.4, h: 77, m: 'fins' },
  { air: 1, p: [[490, 200], [517, 172], [585, 238], [576, 322], [545, 325]], lift: 77, h: 83, m: 'panel' },
  { p: box(-132, 593, -129, 596), h: 4.4, m: 'panel' }, // the pillar in the station entrance
  { id: '15', p: [[570, 100], [610, 150], [600, 162], [553, 132]], h: 11.5, lift: 4, m: 'timber', core: [[572, 106], [605, 148], [598, 157], [559, 131]], coreM: 'dark' },
  { p: [[670, 212], [798, 222], [815, 345], [815, 402], [762, 400], [752, 250], [712, 250], [712, 420], [670, 420]], h: 17, m: 'beige' },
  { id: '12', p: [[205, 447], [340, 447], [340, 465], [358, 465], [358, 500], [250, 475], [205, 475]], h: 22, m: 'tile' },
  { id: '7', p: box(365, 387, 407, 490), h: 52, m: 'square', lift: 5, core: box(365, 472, 407, 490) },
  { id: '2', p: box(442, 497, 585, 712), h: 21.6, m: 'square' },
  { air: 1, p: box(442, 552, 585, 706), lift: 21.6, h: 61.2, m: 'square' },
  { air: 1, p: box(442, 552, 585, 706), lift: 61.2, h: 70, m: 'louvre' },
  { p: box(345, 530, 427, 645), h: 14, m: 'beige' },
  { p: [[290, 652], [427, 652], [427, 730], [372, 730], [318, 706], [293, 680]], h: 21, m: 'beige' },
  { p: oval(268, 672, 5, 5, 8), h: 3, m: 'panel' },
  { id: '1', p: box(658, 507, 700, 733), h: 16, m: 'brick' },
  { p: box(650, 520, 658, 668), h: 0.4, m: 'panel' },
  { p: box(664, 466, 792, 507), h: 13, m: 'beige' },
  { p: box(700, 507, 792, 690), h: 9, m: 'white' },
  { id: '3', p: box(792, 464, 865, 690), h: 24, m: 'beige' },
  { id: '9', p: box(892, 464, 966, 530), h: 16, m: 'glass' },
  { p: box(865, 464, 892, 500), h: 12, m: 'beige' },
  { id: '4', p: box(966, 464, 1048, 690), h: 20, m: 'beige' },
  { p: [[700, 690], [1062, 666], [1062, 712], [700, 733]], h: 20, m: 'beige' },
  { id: '10', p: [[1095, 543], [1097, 515], [1110, 488], [1135, 470], [1170, 464], [1205, 470], [1230, 488], [1243, 515], [1245, 543]], h: 5, m: 'dark' },
  { air: 1, p: box(1092, 461, 1247, 545), lift: 5, h: 23, m: 'comb' },
  { p: box(1086, 466, 1092, 472), h: 0.9, m: 'dark' },
  { id: '13', p: box(1118, 585, 1236, 712), h: 34, m: 'white' },
  { id: 'L', p: box(1006, 308, 1217, 425), h: 34, m: 'square' },
  { p: [[985, 238], [1120, 250], [1325, 168], [1330, 210], [1120, 288], [985, 262]], h: 8, m: 'brick' },
  { p: box(1262, 258, 1330, 326), h: 12, m: 'white' },
  { p: box(1350, 175, 1387, 326), h: 16, m: 'white' },
  { p: box(1405, 150, 1457, 330), h: 20, m: 'glass' },
  { id: '11', p: box(1360, 345, 1443, 402), h: 28, m: 'white' },
  { p: box(1272, 408, 1405, 462), h: 18, m: 'beige' },
];
export const CHURCH = oval(203, 562, 62, 46);

// Doors: a point on a wall, and the direction out of the building
export const DOORS = {
  1: { at: [658, 690], n: [-1, 0], floors: [1, 4] }, 2: { at: [523, 497], n: [0, -1], floors: [3, 12] },
  3: { at: [828, 464], n: [0, -1], floors: [1, 5] }, 6: { at: [550, 392], n: [0, 1], floors: [2, 6] },
  7: { at: [386, 472], n: [0, -1], floors: [4, 11] }, 9: { at: [929, 464], n: [0, -1], floors: [2, 4] },
  10: { at: [1096, 525], n: [-1, 0], floors: [1, 3] }, 11: { at: [1360, 375], n: [-1, 0], floors: [2, 7] },
  12: { at: [320, 447], n: [0, -1], floors: [2, 5] }, 13: { at: [1118, 655], n: [-1, 0], floors: [2, 6] },
  L: { at: [1110, 425], n: [0, 1], floors: [2, 9] },
};

export const FENCES = [
  [[357, 322], [290, 374]], [[205, 475], [180, 482]], [[180, 482], [345, 512]], [[345, 512], [442, 520]],
  [[427, 738], [622, 738]], [[658, 738], [1066, 738]], [[1094, 738], [1240, 738]], [[700, 733], [700, 738]],
  [[570, 100], [527, 147]], [[600, 162], [625, 215]], [[1245, 543], [1250, 585]], [[1236, 585], [1250, 585]],
];
export const BOUNDS = [[-130, 520], [15, 533], [560, 18], [625, 95], [625, 215], [660, 196], [985, 226], [1120, 240], [1335, 158], [1460, 140], [1445, 470], [1250, 470], [1250, 738], [1390, 738], [1390, 784], [362, 784], [168, 704], [60, 704], [-130, 704],
  [-130, 643], [-186, 643], [-186, 581], [-130, 581]]; // the station concourse

// Roads: centre line, width in map units
export const ROADS = [
  { p: [[40, 560], [185, 680], [370, 757], [1400, 757]], w: 26 },
  { p: [[20, 580], [600, 32]], w: 40 },
];
export const MAIN_STREET = box(290, 396, 1257, 462);
export const START = [-146, 612];
export const TRAIN = [-184, 612];
export const FIVE = [1236, 262];
export const FIELD = [[60, 716], [160, 716], [352, 797], [960, 797], [960, 960], [60, 960]]; // Sanadabori, in the old castle moat
export const SPIRE = [268, 672], STATUE = [1089, 469];
export const TAIYAKI = [[118, 560], [600, 655], [1000, 290], [1105, 720], [1300, 375]];
export const CERTIFICATE = [[-30, 560], [40, 690], [430, 260], [330, 740], [240, 420]];
export const FOOD = [[330, 420], [640, 520], [700, 440], [935, 445], [1235, 380], [1080, 600], [820, 742], [130, 480], [640, 330]];
export const SPOTS = { station: [-100, 612], field: [270, 768], church: [150, 490], north: [285, 425], main: [640, 725], seven: [335, 435], brick: [640, 600], tower: [540, 405], statue: [1080, 478], library: [1080, 440] };

// Everything solid, as segments in metres
const ring = (p) => p.map((a, i) => [a, p[(i + 1) % p.length]]);
const solid = [...BUILDINGS.filter((b) => !b.air).map((b) => b.core ?? b.p), CHURCH];
export const SEGMENTS = [...ring(BOUNDS), ...solid.flatMap(ring), ...FENCES].map(([a, b]) => [...P(...a), ...P(...b)]);

export function inside(poly, x, z) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}
export const SOLID = solid.map((p) => p.map((a) => P(...a)));
const bounds = BOUNDS.map((a) => P(...a));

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
const [X0, Z0] = P(-195, 10), [X1, Z1] = P(1465, 790);
const W = Math.ceil(X1 - X0), H = Math.ceil(Z1 - Z0), free = new Uint8Array(W * H);
for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
  const x = X0 + i + 0.5, z = Z0 + j + 0.5;
  free[j * W + i] = +(inside(bounds, x, z) && !SOLID.some((s) => inside(s, x, z)));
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
export const fromStart = new Field(...P(...START));
home = fromStart.d;
/** Nearest reachable spot to a map point, in metres. */
export function spot([px, py]) {
  const k = nearestFree(...P(px, py));
  return [X0 + (k % W) + 0.5, Z0 + ((k / W) | 0) + 0.5];
}
