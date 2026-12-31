// From what the networks saw in each picture to a learned, movable person.
//
// Every frame brings a pose, a cut-out and a camera. They become: one body shape
// for all frames, splats in left-right pairs on its surface, starting colours
// read off the pictures, and then the training schedule.
import { JOINTS, PROPORTIONS } from './body.js';
import { SplatTrainer } from './trainer.js';

/** Joints the training may turn: hips, spine, neck, shoulders, elbows, wrists, knees, ankles. */
const TURNING = [1, 2, 3, 4, 18, 19, 20, 35, 37, 39, 40, 41, 75, 76, 77, 110, 113];
const HIPS = 1;

function random(seed) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

const average = (lists) => lists[0].map((_, i) => lists.reduce((sum, l) => sum + l[i], 0) / lists.length);

/** Solves a small symmetric system by elimination. */
function solve(A, b) {
  const m = A.map((row, i) => [...row, b[i]]);
  const size = b.length;
  for (let i = 0; i < size; i++) {
    for (let r = 0; r < size; r++) {
      if (r === i) continue;
      const f = m[r][i] / m[i][i];
      for (let c = i; c <= size; c++) m[r][c] -= f * m[i][c];
    }
  }
  return m.map((row, i) => row[size] / row[i]);
}

/** Where the body must stand so that its points (camera axes, metres) fall on the rays seen in the picture. */
function place(points, rays) {
  const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  const b = [0, 0, 0];
  for (let p = 0; p < rays.length / 2; p++) {
    for (let axis = 0; axis < 2; axis++) {
      const ray = rays[p * 2 + axis];
      const row = [axis === 0 ? 1 : 0, axis === 1 ? 1 : 0, -ray];
      const y = ray * points[p * 3 + 2] - points[p * 3 + axis];
      for (let i = 0; i < 3; i++) {
        b[i] += row[i] * y;
        for (let j = 0; j < 3; j++) A[i][j] += row[i] * row[j];
      }
    }
  }
  return solve(A, b);
}

/**
 * One person from many looks at them.
 * @param {import('./body.js').Body} body
 * @param {{pose:ArrayLike<number>, shape:ArrayLike<number>, rays:ArrayLike<number>}[]} looks
 *   `rays`: shoulders to feet as (x, y) at distance 1 from the camera
 * @param {{shape:number[], proportions:number[]}} [known] puts these poses on somebody else's body
 */
export function assemble(body, looks, known) {
  const { shape, proportions } = known ?? {
    shape: average(looks.map((l) => Array.from(l.shape))),
    proportions: average(looks.map((l) => Array.from(l.pose).slice(PROPORTIONS))),
  };
  const rest = body.rest(shape);
  const frames = looks.map((look) => {
    const pose = Float32Array.from(look.pose);
    pose.set(proportions, PROPORTIONS);
    const state = body.skeleton(pose);
    const still = body.matrices(state, [0, 0, 0]);
    const move = place(body.landmarks(rest, state, still, [0, 0, 0]), look.rays);
    return { state, move, bones: body.matrices(state, move), pivots: pivots(body, state, move) };
  });
  return { rest, shape, proportions, frames };
}

/** How far from the bare body clothes and hair may be, in metres. Hands and feet have little on them, and touch other things. */
const LOOSE = { hand: 0.03, foot: 0.04, forearm: 0.07, head: 0.12, other: 0.14 };
const WRISTS = [41, 77], ELBOWS = [40, 76], NECK = 110;

/** The body of one look in the picture: its box, and points (x, y, reach), all in pixels. */
export function figure(body, look, focal, width, height) {
  const { rest, frames: [{ bones }] } = assemble(body, [look]);
  body.areas ??= areas(body);
  const list = body.areas.vertices;
  const posed = body.pose(rest, bones, list);
  const points = new Float32Array(list.length * 3);
  const box = [1e9, 1e9, -1e9, -1e9];
  list.forEach((v, i) => {
    const k = focal / posed[v * 3 + 2];
    const x = posed[v * 3] * k + width / 2, y = posed[v * 3 + 1] * k + height / 2;
    points.set([x, y, body.areas.loose[i] * k], i * 3);
    box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y);
    box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y);
  });
  return { box, points };
}

/** Whether a joint is one of these or hangs from one. */
function under(body, j, tops) {
  for (let a = j; a !== 255; a = body.parents[a]) if (tops.includes(a)) return true;
  return false;
}

/** Every fourth point of the surface, and how loose clothes may be there. */
function areas(body) {
  let floor = 1e9;
  for (let v = 0; v < body.vertices; v++) floor = Math.min(floor, body.base[v * 3 + 1]);
  const vertices = Array.from({ length: Math.floor(body.vertices / 4) }, (_, i) => i * 4);
  const loose = vertices.map((v) => {
    const j = body.joints[v * 4];
    if (body.base[v * 3 + 1] < floor + 9) return LOOSE.foot;
    if (under(body, j, WRISTS)) return LOOSE.hand;
    if (under(body, j, ELBOWS)) return LOOSE.forearm;
    return under(body, j, [NECK]) ? LOOSE.head : LOOSE.other;
  });
  return { vertices, loose };
}

function pivots(body, state, move) {
  const joints = body.joints3d(state, move);
  const out = new Float32Array(JOINTS * 4);
  for (let j = 0; j < JOINTS; j++) out.set(joints.subarray(j * 3, j * 3 + 3), j * 4);
  for (const j of TURNING) out[j * 4 + 3] = 1;
  return out;
}

/** Copied poses are found one by one, so they shake a little: each is averaged with its neighbours. */
export function steady(frames) {
  const mix = (key, i) => frames[i][key].map((v, e) => (v * 2
    + frames[Math.max(0, i - 1)][key][e] + frames[Math.min(frames.length - 1, i + 1)][key][e]) / 4);
  return frames.map((_, i) => ({ bones: mix('bones', i), pivots: mix('pivots', i) }));
}

/** From where each frame was filmed, as angles around the person: 0 is the front, a quarter turn their left. */
export function angles(frames) {
  return frames.map(({ bones, pivots: p }) => {
    const m = HIPS * 12, to = [0, 1, 2].map((k) => -p[HIPS * 4 + k]);
    // The hips' turn, undone; y and z of the rest pose point the other way in the camera.
    const [x, z] = [0, 2].map((c) => bones[m + c] * to[0] + bones[m + 4 + c] * to[1] + bones[m + 8 + c] * to[2]);
    return Math.atan2(x, z);
  });
}

/**
 * Covers the surface with flat splats; numbers 2k and 2k+1 are each other's mirror image.
 * @param {(face:number)=>number} [density] how much denser than normal each part should be
 */
export function seed(body, rest, count, density = () => 1) {
  const R = random(7);
  const { faces } = body;
  const at = (v) => [rest[v * 3], rest[v * 3 + 1], rest[v * 3 + 2]];
  const cross = (a, b, c) => {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  };
  const area = new Float32Array(faces.length / 3);
  let total = 0;
  for (let f = 0; f < area.length; f++) {
    total += Math.hypot(...cross(at(faces[f * 3]), at(faces[f * 3 + 1]), at(faces[f * 3 + 2]))) / 2 * density(f);
    area[f] = total;
  }
  const spread = Math.sqrt(total / count);
  const params = new Float32Array(count * 16);
  const skin = new Uint32Array(count * 2);
  const normals = new Float32Array(count * 3);
  const put = (i, corners, bary, flip, size) => {
    const [a, b, c] = corners.map(at);
    const p = [0, 1, 2].map((k) => a[k] * bary[0] + b[k] * bary[1] + c[k] * bary[2]);
    const n = cross(a, b, c);
    const length = (Math.hypot(...n) || 1) * (flip ? -1 : 1);
    const [nx, ny, nz] = n.map((v) => v / length);
    const w = Math.sqrt(Math.max(1e-6, (1 + nz) / 2));
    const q = nz < -0.9999 ? [1, 0, 0, 0] : [-ny / (2 * w), nx / (2 * w), 0, w];
    const e = Math.log(size * 0.75);
    params.set([...p, 2, e, e, Math.log(size * 0.2), 0, ...q, 0.5, 0.5, 0.5, 0], i * 16);
    normals.set([nx, ny, nz], i * 3);
    const sum = new Map();
    corners.forEach((v, k) => {
      for (let s = 0; s < 4; s++) {
        const weight = body.weights[v * 4 + s] * bary[k];
        if (weight) sum.set(body.joints[v * 4 + s], (sum.get(body.joints[v * 4 + s]) ?? 0) + weight);
      }
    });
    const top = [...sum].sort((x, y) => y[1] - x[1]).slice(0, 4);
    const all = top.reduce((s, [, weight]) => s + weight, 0);
    let left = 255, joints = 0, weights = 0;
    top.forEach(([j, weight], s) => {
      const byte = s === top.length - 1 ? left : Math.min(left, Math.round((weight / all) * 255));
      left -= byte;
      joints |= j << (8 * s);
      weights |= byte << (8 * s);
    });
    skin[i * 2] = joints >>> 0;
    skin[i * 2 + 1] = weights >>> 0;
  };
  for (let i = 0; i + 1 < count; i += 2) {
    // Evenly spaced along the total area, so no patch is left bare by chance.
    const want = ((i + 2 * R()) / count) * total;
    let lo = 0, hi = area.length - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (area[mid] < want) lo = mid + 1; else hi = mid; }
    const r = Math.sqrt(R()), s = R();
    const bary = [1 - r, r * (1 - s), r * s];
    const corners = [0, 1, 2].map((k) => faces[lo * 3 + k]);
    const size = spread / Math.sqrt(density(lo));
    put(i, corners, bary, false, size);
    put(i + 1, corners.map((v) => body.mirror[v]), bary, true, size);
  }
  const arm = Uint8Array.from({ length: count }, (_, i) => Number(under(body, skin[i * 2] & 255, ELBOWS)));
  return { params, skin, normals, arm };
}

/** Every splat that lands in the picture: centre in camera axes, normal, and pixel (not rounded). */
function project({ params, skin, normals }, bones, c) {
  const m = new Float32Array(12);
  const found = [];
  for (let i = 0; i < params.length / 16; i++) {
    m.fill(0);
    for (let k = 0; k < 4; k++) {
      const w = ((skin[i * 2 + 1] >>> (8 * k)) & 255) / 255;
      if (!w) continue;
      const b = ((skin[i * 2] >>> (8 * k)) & 255) * 12;
      for (let e = 0; e < 12; e++) m[e] += w * bones[b + e];
    }
    const turn = (r, from, o) => m[r * 4] * from[o] + m[r * 4 + 1] * from[o + 1] + m[r * 4 + 2] * from[o + 2];
    const p = [turn(0, params, i * 16) + m[3], turn(1, params, i * 16) + m[7], turn(2, params, i * 16) + m[11]];
    const n = [turn(0, normals, i * 3), turn(1, normals, i * 3), turn(2, normals, i * 3)];
    const u = (p[0] / p[2]) * c.fx + c.cx, v = (p[1] / p[2]) * c.fy + c.cy;
    if (u < 0 || v < 0 || u >= c.width || v >= c.height) continue;
    const long = Math.hypot(...n) || 1;
    found.push({ i, p, n: [n[0] / long, n[1] / long, n[2] / long], u, v, facing: -(n[0] * p[0] + n[1] * p[1] + n[2] * p[2]) / (Math.hypot(...p) * long) });
  }
  return found;
}

/** How close to a forearm or hand the outline of the rest cannot be trusted, in metres. */
const ARM_ROOM = 0.1;

/**
 * Dresses the body: moves the splats' starting places from the bare skin out to the
 * clothes and the hair (or in, where the body model is too wide). Where the surface
 * turns away from the camera it draws the person's outline, so the way from there to
 * the edge of the cut-out is how far the clothes stand off. As the person turns, the
 * outline passes over the whole body.
 * Returns how far each splat moved along its normal, in metres.
 */
export function dress(seeds, frames, targets, { rounds = 3, most = 0.2, edge = 0.35, near = 0.02, looks = 20 } = {}) {
  const { params, skin, normals, arm } = seeds;
  const count = params.length / 16;
  const moved = new Float32Array(count);
  // Neighbouring frames show nearly the same outline, so some of them are enough.
  const every = Math.max(1, frames.length / looks);
  const chosen = Array.from({ length: Math.min(looks, frames.length) }, (_, k) => Math.floor(k * every));
  for (let round = 0; round < rounds; round++) {
    const found = [];
    for (const f of chosen) {
      const { bones } = frames[f];
      const { pixels, camera: c } = targets[f];
      const splats = project(seeds, bones, c);
      const body = new Uint8Array(c.width * c.height), arms = new Uint8Array(c.width * c.height);
      const r = c.height / 110;
      const disc = (out, u, v, r) => {
        for (let y = Math.max(0, Math.ceil(v - r)); y <= Math.min(c.height - 1, v + r); y++) {
          const w = Math.sqrt(r * r - (y - v) ** 2);
          out.fill(1, y * c.width + Math.max(0, Math.ceil(u - w)), y * c.width + Math.max(0, Math.min(c.width, Math.floor(u + w) + 1)));
        }
      };
      for (const { i, p, u, v } of splats) {
        disc(body, u, v, r);
        if (arm[i] && i % 8 === 0) disc(arms, u, v, (ARM_ROOM * c.fx) / p[2]);
      }
      const drawn = (u, v) => u >= 0 && v >= 0 && u < c.width && v < c.height && body[Math.round(v) * c.width + Math.round(u)];
      const inside = (u, v) => u >= 0 && v >= 0 && u < c.width && v < c.height && pixels[(v | 0) * c.width + (u | 0)] >>> 24 > 127;
      const parts = new Map();
      for (const { i, p, n, u, v, facing } of splats) {
        if (Math.abs(facing) > edge) continue;
        // An arm in front of the chest or next to the hip hides where the clothes end.
        if (!arm[i] && arms[(v | 0) * c.width + (u | 0)]) continue;
        const long = Math.hypot(n[0], n[1]);
        const x = n[0] / long, y = n[1] / long;
        const pixel = p[2] / c.fx;
        const far = most / pixel;
        // Where the body itself ends. Another part of it lies beyond? Then this is not the outline.
        let own = 0;
        while (own < r * 3 && drawn(u + x * own, v + y * own)) own += 0.5;
        if (own >= r * 3 || u + x * own < 1 || v + y * own < 1 || u + x * own >= c.width - 1 || v + y * own >= c.height - 1) continue;
        const skinEdge = own - 0.25 - r + Math.exp(params[i * 16 + 4]) / pixel;
        // And where the person in the picture ends.
        const a = u + x * skinEdge, b = v + y * skinEdge;
        const start = inside(a, b);
        let d = 0.5;
        for (; d < far; d += 0.5) {
          const q = start ? d : -d;
          if (start && d > r * 2 && drawn(a + x * q, b + y * q)) { d = far; break; }
          if (inside(a + x * q, b + y * q) !== start) break;
        }
        if (d >= far) continue;
        const j = skin[i * 2] & 255;
        if (!parts.has(j)) parts.set(j, []);
        parts.get(j).push([i, (start ? d - 0.25 : 0.25 - d) * pixel, x, y, 1 - Math.abs(facing) / edge]);
      }
      for (const list of parts.values()) {
        // A limb posed a little off shifts as a whole, out on one side and in on the other: that is pose, not clothes.
        let xx = 0.5, xy = 0, yy = 0.5, dx = 0, dy = 0, mx = 0, my = 0, md = 0, all = 1e-6;
        for (const [, d, x, y, w] of list) { all += w; mx += w * x; my += w * y; md += w * d; }
        mx /= all; my /= all; md /= all;
        for (const [, d, x, y, w] of list) {
          xx += w * (x - mx) ** 2; xy += w * (x - mx) * (y - my); yy += w * (y - my) ** 2;
          dx += w * (x - mx) * (d - md); dy += w * (y - my) * (d - md);
        }
        const det = xx * yy - xy * xy;
        const tx = (dx * yy - dy * xy) / det, ty = (dy * xx - dx * xy) / det;
        for (const [i, d, x, y, w] of list) found.push([i, d - tx * x - ty * y, w]);
      }
    }
    // Frames that disagree with the others lose their say: a wrong pose, or something that is not the person.
    let off = null;
    for (let pass = 0; pass < 3; pass++) {
      const sum = new Float64Array(count), weight = new Float64Array(count);
      for (const [i, d, w] of found) {
        const k = off ? w / (1 + ((d - off[i]) / 0.015) ** 2) ** 2 : w;
        sum[i] += k * d;
        weight[i] += k;
      }
      off = smooth(seeds, sum, weight, near);
    }
    for (let i = 0; i < count; i++) {
      const to = Math.max(-most / 2, Math.min(most, moved[i] + off[i]));
      for (let k = 0; k < 3; k++) params[i * 16 + k] += (to - moved[i]) * normals[i * 3 + k];
      moved[i] = to;
    }
  }
  return moved;
}

/** Weighted averages over what is near and faces the same way, twins included; fades to nothing where nothing is known. */
function smooth({ params, normals }, sum, weight, near) {
  const count = params.length / 16;
  const cell = near * 2, grid = new Map();
  const key = (x, y, z) => (x + 200) * 160000 + (y + 200) * 400 + z + 200;
  const at = (i) => [0, 1, 2].map((k) => Math.floor(params[i * 16 + k] / cell));
  for (let i = 0; i < count; i++) {
    if (!weight[i] && !weight[i ^ 1]) continue;
    const k = key(...at(i));
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(i);
  }
  const out = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const [x, y, z] = at(i);
    let s = 0, w = 0.3;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
      for (const j of grid.get(key(x + a, y + b, z + c)) ?? []) {
        const same = normals[i * 3] * normals[j * 3] + normals[i * 3 + 1] * normals[j * 3 + 1] + normals[i * 3 + 2] * normals[j * 3 + 2];
        if (same < 0.3) continue;
        const d = (params[i * 16] - params[j * 16]) ** 2 + (params[i * 16 + 1] - params[j * 16 + 1]) ** 2 + (params[i * 16 + 2] - params[j * 16 + 2]) ** 2;
        const k = same * Math.exp(-d / (2 * near * near));
        s += k * (sum[j] + 0.3 * sum[j ^ 1]);
        w += k * (weight[j] + 0.3 * weight[j ^ 1]);
      }
    }
    out[i] = s / w;
  }
  return out;
}

/** The splats each picture shows from the front, with the ones hidden behind others left out. */
function* visible(seeds, bones, { pixels, camera: c }) {
  // A coarse depth image keeps the far arm from taking the colour of the body in front of it.
  const wide = Math.ceil(c.width / 8);
  const near = new Float32Array(wide * Math.ceil(c.height / 8)).fill(1e9);
  const splats = project(seeds, bones, c);
  const cell = ({ u, v }) => (v >> 3) * wide + (u >> 3);
  for (const s of splats) near[cell(s)] = Math.min(near[cell(s)], s.p[2]);
  for (const s of splats) {
    if (s.facing <= 0.25 || s.p[2] > near[cell(s)] + 0.08) continue;
    const rgba = pixels[(s.v | 0) * c.width + (s.u | 0)];
    if (rgba >>> 24 >= 230) yield { ...s, color: [rgba & 255, (rgba >>> 8) & 255, (rgba >>> 16) & 255] };
  }
}

/** What the shader multiplies with the numbers of the light, for a direction in camera axes. */
const directions = ([x, y, z]) => [1, x, y, z, x * y, y * z, z * x, x * x - y * y, 3 * z * z - 1];

/**
 * The light in every frame. Somebody who turns next to a window has one bright side, and it is
 * another side in every picture. A splat has one colour, so without this the training would
 * imitate the change with tilted and layered splats, which look like a rough, streaky surface.
 *
 * Brightness (as a logarithm) = the splat's own + the light's, where the light depends on the
 * direction the splat faces: one light for the clip, and a simpler correction for each frame.
 * Both sides are estimated in turns.
 */
export function lights(seeds, frames, targets, { rounds = 12, samples = 4000 } = {}) {
  const count = seeds.params.length / 16;
  // Pairs, evenly spread.
  const step = Math.max(1, Math.round(count / samples));
  const some = Array.from({ length: Math.floor(count / step) }, (_, k) => k * step);
  const take = (list, size, of) => { const out = new list.constructor(some.length * size); some.forEach((i, k) => out.set(of(i), k * size)); return out; };
  const few = {
    params: take(seeds.params, 16, (i) => seeds.params.subarray(i * 16, i * 16 + 16)),
    skin: take(seeds.skin, 2, (i) => seeds.skin.subarray(i * 2, i * 2 + 2)),
    normals: take(seeds.normals, 3, (i) => seeds.normals.subarray(i * 3, i * 3 + 3)),
  };
  const looks = frames.map(({ bones }, f) => Array.from(visible(few, bones, targets[f]), ({ i, n, facing, color }) => ({
    i, y: directions(n), w: facing * Math.min(1, (color[0] + color[1] + color[2]) / 120), log: color.map((c) => Math.log((c + 4) / 255)),
  })));
  const out = new Float32Array(frames.length * 36);
  const total = looks.reduce((s, l) => s + l.length, 0);
  if (!total) return out;
  for (let c = 0; c < 3; c++) {
    const clip = new Float64Array(9), each = looks.map(() => new Float64Array(4));
    const light = (y, f) => { let s = 0; for (let k = 0; k < 9; k++) s += y[k] * clip[k]; for (let k = 0; k < 4; k++) s += y[k] * each[f][k]; return s; };
    const own = new Float64Array(some.length);
    for (let round = 0; round < rounds; round++) {
      const sum = new Float64Array(some.length), weight = new Float64Array(some.length);
      looks.forEach((l, f) => l.forEach(({ i, y, w, log }) => { sum[i] += w * (log[c] - light(y, f)); weight[i] += w; }));
      for (let i = 0; i < own.length; i++) own[i] = weight[i] ? sum[i] / weight[i] : 0;
      // Least squares for the light, with a little pull to none; far-off samples (shadows, wrong matches) count less.
      const solveFor = (size, lists, rest, ridge) => {
        const A = Array.from({ length: size }, () => new Float64Array(size)), b = new Float64Array(size);
        for (const [l, f] of lists) for (const { i, y, w, log } of l) {
          const r = log[c] - own[i] - rest(y, f), k = w / (1 + ((log[c] - own[i] - light(y, f)) / 0.3) ** 2);
          for (let p = 0; p < size; p++) { b[p] += k * y[p] * r; for (let q = 0; q < size; q++) A[p][q] += k * y[p] * y[q]; }
        }
        for (let p = 0; p < size; p++) A[p][p] += ridge;
        return solve(A, b);
      };
      clip.set(solveFor(9, looks.map((l, f) => [l, f]), (y, f) => y[0] * each[f][0] + y[1] * each[f][1] + y[2] * each[f][2] + y[3] * each[f][3], total * 0.002));
      looks.forEach((l, f) => { if (l.length > 50) each[f].set(solveFor(4, [[l, f]], (y) => y.reduce((s, v, k) => s + v * clip[k], 0), l.length * 0.02)); });
    }
    each.forEach((e, f) => { for (let k = 0; k < 9; k++) out[(f * 9 + k) * 4 + c] = clip[k] + (k < 4 ? e[k] : 0); });
    // The colours are meant for the average light on what the camera saw, not for darkness.
    let mean = 0, all = 0;
    looks.forEach((l, f) => l.forEach(({ y, w }) => { mean += w * light(y, f); all += w; }));
    for (let f = 0; f < frames.length; f++) out[f * 36 + c] -= mean / all;
  }
  return out;
}

/**
 * Starting colours: the average of what each splat covers in the pictures that see
 * it from the front. With `mirror`, a side that was not filmed takes its twin's.
 * Returns which splats were filmed.
 */
export function paint(seeds, frames, targets, mirror = true, light = null) {
  const { params } = seeds;
  const count = params.length / 16;
  const sum = new Float64Array(count * 4);
  frames.forEach(({ bones }, f) => {
    for (const { i, n, facing, color } of visible(seeds, bones, targets[f])) {
      const weight = facing * facing, y = light && directions(n);
      for (let c = 0; c < 3; c++) {
        let s = 0;
        if (light) for (let k = 0; k < 9; k++) s += y[k] * light[(f * 9 + k) * 4 + c];
        sum[i * 4 + c] += weight * Math.min(255, color[c] * Math.exp(-Math.max(-1.2, Math.min(1.2, s))));
      }
      sum[i * 4 + 3] += weight;
    }
  });
  const color = (i) => [0, 1, 2].map((c) => sum[i * 4 + c] / sum[i * 4 + 3] / 255);
  const good = (i) => sum[i * 4 + 3] > 0.05;
  const twin = (i) => mirror && good(i ^ 1);
  const seen = Uint8Array.from({ length: count }, (_, i) => Number(good(i)));
  const known = [];
  for (let i = 0; i < count; i++) {
    if (good(i) && i % 4 < 2) known.push(i);
    if (good(i) || twin(i)) params.set(color(good(i) ? i : i ^ 1), i * 16 + 12);
  }
  if (!known.length) return seen;
  // Never filmed on either side: borrow from the nearest filmed surface, at the
  // same height if possible, so a shirt's back takes the shirt's colour.
  const colors = known.map(color);
  for (let i = 0; i < count; i++) {
    if (good(i) || twin(i)) continue;
    let weight = 0;
    const mix = [0, 0, 0];
    known.forEach((k, n) => {
      const dx = params[i * 16] - params[k * 16], dy = 3 * (params[i * 16 + 1] - params[k * 16 + 1]), dz = params[i * 16 + 2] - params[k * 16 + 2];
      const w = 1 / (dx * dx + dy * dy + dz * dz + 1e-4) ** 3;
      weight += w;
      for (let c = 0; c < 3; c++) mix[c] += w * colors[n][c];
    });
    params.set(mix.map((v) => v / weight), i * 16 + 12);
  }
  return seen;
}

/** A trainer for this person with every frame's picture loaded, at full and half size. */
export async function prepare(device, body, person, targets, { splats = 24000, spare = 1, maxWidth, maxHeight, mirror = true } = {}) {
  const { width, height } = targets[0].camera;
  const size = width * height;
  const trainer = await new SplatTrainer(device, {
    count: splats, bones: JOINTS, frames: targets.length + spare, maxWidth: maxWidth ?? width, maxHeight: maxHeight ?? height,
    targetPixels: targets.length * size * 1.25, parents: body.parents,
  }).init();
  const views = targets.map(({ pixels, camera }, f) => {
    trainer.setBones(person.frames[f].bones, f);
    trainer.setPivots(person.frames[f].pivots, f);
    trainer.setTarget(pixels, f * size);
    trainer.setTarget(half(pixels, width, height), targets.length * size + (f * size) / 4);
    const depth = person.frames[f].move[2];
    const full = { ...camera, frame: f, targetOffset: f * size, zNear: Math.max(0.2, depth - 1.5), zFar: depth + 1.5 };
    const small = {
      ...full, targetOffset: targets.length * size + (f * size) / 4, width: width / 2, height: height / 2,
      fx: camera.fx / 2, fy: camera.fy / 2, cx: camera.cx / 2, cy: camera.cy / 2,
    };
    return { full, small };
  });
  const seeds = seed(body, person.rest, splats);
  dress(seeds, person.frames, targets);
  const light = lights(seeds, person.frames, targets);
  trainer.setLights(light);
  const seen = paint(seeds, person.frames, targets, mirror, light);
  trainer.setSplats(seeds);
  return { trainer, views, skin: seeds.skin, seen, filmed: seen.reduce((a, b) => a + b, 0) / splats };
}

function half(pixels, width, height) {
  const out = new Uint32Array(pixels.length / 4);
  for (let y = 0; y < height / 2; y++) {
    for (let x = 0; x < width / 2; x++) {
      const i = y * 2 * width + x * 2;
      const four = [pixels[i], pixels[i + 1], pixels[i + width], pixels[i + width + 1]];
      let v = 0;
      for (let s = 0; s < 32; s += 8) v |= Math.round(four.reduce((a, p) => a + ((p >>> s) & 255), 0) / 4) << s;
      out[(y * width) / 2 + x] = v >>> 0;
    }
  }
  return out;
}

/** The settings of training step n of `steps`: small pictures first, and rates that fall tenfold. */
export function schedule(n, steps, views, order, options = {}) {
  const t = n / steps;
  const fall = 0.1 ** t;
  const view = views[order[n % order.length]];
  return {
    ...(t < 0.3 ? view.small : view.full), bg: Math.random(),
    // Low rates: no two frames agree fully, and splats free to turn, thin out and move would show it as streaks.
    lrPos: 1.5e-4 * fall, lrScale: 0.01 * fall, lrRot: 0.002 * fall, lrColor: 0.005 * fall, lrOpacity: 0.01 * fall,
    lrTurn: 0.006 * fall, lrMove: 0.004 * fall, symmetry: 0.05, leash: 0.1, ...options,
  };
}

/**
 * Trains on all frames, in a new random order each round.
 * @param {(share:number, step:number)=>(boolean|void)} progress called after each
 *   batch reaches the GPU; return true to stop early
 */
export async function learn(trainer, views, steps, progress = () => {}, options = {}) {
  const { queue } = trainer.device;
  let order = [], batch = 8, n = 0;
  const waiting = [];
  while (n < steps) {
    const began = performance.now();
    const now = Math.min(batch, steps - n);
    trainer.trainSteps(Array.from({ length: now }, () => {
      if (!order.length) order = views.map((_, i) => i).sort(() => Math.random() - 0.5);
      return schedule(n++, steps, views, [order.pop()], options);
    }));
    waiting.push(queue.onSubmittedWorkDone());
    // Two batches in flight keep the GPU busy; each should take about 50 ms, so the page stays alive.
    if (waiting.length > 1) await waiting.shift();
    const took = performance.now() - began;
    if (took > 80) batch = Math.max(2, batch >> 1);
    else if (took < 35) batch = Math.min(32, batch * 2);
    if (progress(n / steps, n)) break;
  }
  await Promise.all(waiting);
  return n;
}

/** The poses after training corrected them. */
export async function corrected(trainer, frames) {
  const [bones, pivots] = await Promise.all([trainer.read(trainer.b.bones), trainer.read(trainer.b.pivots)]);
  return frames.map((_, f) => ({
    bones: new Float32Array(bones, f * JOINTS * 48, JOINTS * 12),
    pivots: new Float32Array(pivots, f * JOINTS * 16, JOINTS * 4),
  }));
}
