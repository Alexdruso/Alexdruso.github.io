// WGSL for the splat trainer (see trainer.js for the pipeline order).
//
// The rasterizer works on 8x8 pixel tiles: one workgroup per tile, one
// invocation per pixel. Every tile owns a depth-sorted list of the splats that
// touch it, so the forward and backward passes are plain loops over that list.
// Gradients are derived by hand and accumulated in fixed point, because WGSL
// has no floating-point atomics.

/** Largest number of splats one tile can hold (the rest are dropped). */
export const MAX_PER_TILE = 1024;
/** Fixed-point scale of the accumulated gradients. */
export const GRAD_SCALE = 262144;
/** Accumulated values per splat: d/d mean (2), covariance (3), opacity, colour (3); then how visible it was. */
export const GRADS_PER_SPLAT = 10;
/** Fixed-point scale of the forces and torques on the skeleton. */
const TWIST_SCALE = 16;

const COMMON = /* wgsl */ `
struct U {
  focal: vec2f, center: vec2f,
  size: vec2u, tiles: vec2u,
  n: u32, frame: u32, bones: u32, targetOffset: u32,
  zNear: f32, zFar: f32, bg: f32, step: f32,
  lrPos: f32, lrScale: f32, lrRot: f32, lrColor: f32,
  lrOpacity: f32, capacity: u32, minScale: f32, maxScale: f32,
  lrTurn: f32, lrMove: f32, symmetry: f32, leash: f32,
};
struct Splat2D { a: vec4f, b: vec4f, c: vec4f }; // mean, extent | inverse covariance, opacity | rgb, depth
@group(0) @binding(0) var<uniform> u: U;
`;

// Skinning and projection, shared by the forward pass and the backward pass.
const GEOMETRY = /* wgsl */ `
struct Geo {
  pc: vec3f,                      // centre in camera space
  l0: vec3f, l1: vec3f, l2: vec3f, // rows of the blended bone matrix
  w0: vec3f, w1: vec3f,           // rows of J * L
  q: vec4f, qlen: f32,
  r0: vec3f, r1: vec3f, r2: vec3f, // rows of the splat rotation
  s: vec3f,
  m0: vec3f, m1: vec3f,           // rows of M = J L R S, covariance = M M^T
};
fn geometry(i: u32) -> Geo {
  var g: Geo;
  let p = vec4f(params[i * 4u].xyz, 1.0);
  let sk = skin[i];
  let w = unpack4x8unorm(sk.y);
  var a0 = vec4f(0); var a1 = vec4f(0); var a2 = vec4f(0);
  for (var k = 0u; k < 4u; k++) {
    if (w[k] == 0.0) { continue; }
    let b = (u.frame * u.bones + ((sk.x >> (8u * k)) & 255u)) * 3u;
    a0 += w[k] * bones[b]; a1 += w[k] * bones[b + 1u]; a2 += w[k] * bones[b + 2u];
  }
  g.pc = vec3f(dot(a0, p), dot(a1, p), dot(a2, p));
  g.l0 = a0.xyz; g.l1 = a1.xyz; g.l2 = a2.xyz;
  let iz = 1.0 / g.pc.z;
  g.w0 = u.focal.x * iz * (g.l0 - g.pc.x * iz * g.l2);
  g.w1 = u.focal.y * iz * (g.l1 - g.pc.y * iz * g.l2);
  let q = params[i * 4u + 2u];
  g.qlen = max(length(q), 1e-8);
  g.q = q / g.qlen;
  let x = g.q.x; let y = g.q.y; let z = g.q.z; let v = g.q.w;
  g.r0 = vec3f(1.0 - 2.0 * (y * y + z * z), 2.0 * (x * y - z * v), 2.0 * (x * z + y * v));
  g.r1 = vec3f(2.0 * (x * y + z * v), 1.0 - 2.0 * (x * x + z * z), 2.0 * (y * z - x * v));
  g.r2 = vec3f(2.0 * (x * z - y * v), 2.0 * (y * z + x * v), 1.0 - 2.0 * (x * x + y * y));
  g.s = exp(params[i * 4u + 1u].xyz);
  g.m0 = (g.w0.x * g.r0 + g.w0.y * g.r1 + g.w0.z * g.r2) * g.s;
  g.m1 = (g.w1.x * g.r0 + g.w1.y * g.r1 + g.w1.z * g.r2) * g.s;
  return g;
}
`;

/** Numbers that describe the light of one frame, each for red, green and blue. */
export const LIGHTS = 9;

/** How bright a splat is in this frame, from which way it faces the camera's surroundings. All zeros: as it is. */
const LIGHT = /* wgsl */ `
fn lit(i: u32, g: Geo) -> vec3f {
  let r = normals[i].xyz;
  let n = normalize(vec3f(dot(g.l0, r), dot(g.l1, r), dot(g.l2, r)) + vec3f(0.0, 0.0, -1e-4));
  let o = u.frame * ${LIGHTS}u;
  let s = lights[o].xyz + lights[o + 1u].xyz * n.x + lights[o + 2u].xyz * n.y + lights[o + 3u].xyz * n.z
    + lights[o + 4u].xyz * n.x * n.y + lights[o + 5u].xyz * n.y * n.z + lights[o + 6u].xyz * n.z * n.x
    + lights[o + 7u].xyz * (n.x * n.x - n.y * n.y) + lights[o + 8u].xyz * (3.0 * n.z * n.z - 1.0);
  return exp(clamp(s, vec3f(-1.2), vec3f(1.2)));
}
`;

/** Pass 1: skin and project every splat, and count how many land in each tile. */
export const project = /* wgsl */ `${COMMON}
@group(0) @binding(1) var<storage, read> params: array<vec4f>;
@group(0) @binding(2) var<storage, read> skin: array<vec2u>;
@group(0) @binding(3) var<storage, read> bones: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> splats: array<Splat2D>;
@group(0) @binding(5) var<storage, read_write> counts: array<atomic<u32>>;
@group(0) @binding(6) var<storage, read> normals: array<vec4f>;
@group(0) @binding(7) var<storage, read> lights: array<vec4f>;
${GEOMETRY}
${LIGHT}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= u.n) { return; }
  let g = geometry(i);
  var out: Splat2D;
  out.a = vec4f(0.0, 0.0, -1.0, -1.0);
  if (g.pc.z > u.zNear && g.pc.z < u.zFar) {
    let mean = u.focal * g.pc.xy / g.pc.z + u.center;
    // A tenth of a pixel of blur keeps the covariance invertible.
    let xx = dot(g.m0, g.m0) + 0.1; let xy = dot(g.m0, g.m1); let yy = dot(g.m1, g.m1) + 0.1;
    let inv = 1.0 / (xx * yy - xy * xy);
    let ext = 3.0 * sqrt(vec2f(xx, yy));
    if (all(mean + ext > vec2f(0)) && all(mean - ext < vec2f(u.size))) {
      out.a = vec4f(mean, ext);
      out.b = vec4f(yy * inv, -xy * inv, xx * inv, 0.99 / (1.0 + exp(-params[i * 4u].w)));
      out.c = vec4f(params[i * 4u + 3u].xyz * lit(i, g), g.pc.z);
      let lo = vec2u(max(mean - ext, vec2f(0)) / 8.0);
      let hi = min(vec2u(max(mean + ext, vec2f(0)) / 8.0), u.tiles - 1u);
      for (var y = lo.y; y <= hi.y; y++) { for (var x = lo.x; x <= hi.x; x++) {
        atomicAdd(&counts[y * u.tiles.x + x], 1u);
      } }
    }
  }
  splats[i] = out;
}`;

/** Pass 2: running total of the counts, and the list of tiles with work in them. */
export const prefix = /* wgsl */ `${COMMON}
@group(0) @binding(1) var<storage, read_write> counts: array<u32>;
@group(0) @binding(2) var<storage, read_write> tileInfo: array<u32>; // offsets (tiles + 1), then active tiles
@group(0) @binding(3) var<storage, read_write> indirect: array<u32>;
@compute @workgroup_size(1) fn main() {
  let tiles = u.tiles.x * u.tiles.y;
  var sum = 0u; var used = 0u; var most = 0u;
  for (var t = 0u; t < tiles; t++) {
    let c = counts[t];
    tileInfo[t] = sum;
    if (c > 0u) { tileInfo[tiles + 1u + used] = t; used++; counts[t] = 0u; most = max(most, c); }
    sum += c;
  }
  tileInfo[tiles] = sum;
  indirect[0] = used; indirect[1] = 1u; indirect[2] = 1u;
  indirect[3] = sum; indirect[4] = most;
}`;

/** Pass 3: write each splat into the lists of its tiles, as depth (16 bits) | index (16 bits). */
export const fill = /* wgsl */ `${COMMON}
@group(0) @binding(1) var<storage, read> splats: array<Splat2D>;
@group(0) @binding(2) var<storage, read_write> counts: array<atomic<u32>>;
@group(0) @binding(3) var<storage, read> tileInfo: array<u32>;
@group(0) @binding(4) var<storage, read_write> entries: array<u32>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= u.n) { return; }
  let s = splats[i];
  if (s.a.z < 0.0) { return; }
  let depth = u32(clamp((s.c.w - u.zNear) / (u.zFar - u.zNear), 0.0, 1.0) * 65534.0);
  let lo = vec2u(max(s.a.xy - s.a.zw, vec2f(0)) / 8.0);
  let hi = min(vec2u(max(s.a.xy + s.a.zw, vec2f(0)) / 8.0), u.tiles - 1u);
  for (var y = lo.y; y <= hi.y; y++) { for (var x = lo.x; x <= hi.x; x++) {
    let t = y * u.tiles.x + x;
    let at = tileInfo[t] + atomicAdd(&counts[t], 1u);
    if (at < u.capacity) { entries[at] = (depth << 16u) | i; }
  } }
}`;

const TILE_RANGE = /* wgsl */ `
fn tileCount(t: u32) -> u32 {
  let start = min(tileInfo[t], u.capacity);
  return min(min(tileInfo[t + 1u], u.capacity) - start, ${MAX_PER_TILE}u);
}`;

/** Pass 4: sort every tile's list front to back (bitonic sort in workgroup memory). */
export const sort = /* wgsl */ `${COMMON}
@group(0) @binding(1) var<storage, read> tileInfo: array<u32>;
@group(0) @binding(2) var<storage, read_write> entries: array<u32>;
var<workgroup> keys: array<u32, ${MAX_PER_TILE}>;
var<workgroup> shared_n: u32;
${TILE_RANGE}
@compute @workgroup_size(64) fn main(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) lid: u32) {
  let t = tileInfo[u.tiles.x * u.tiles.y + 1u + wg.x];
  let base = tileInfo[t];
  if (lid == 0u) { shared_n = tileCount(t); }
  let n = workgroupUniformLoad(&shared_n);
  if (n < 2u) { return; }
  let size = 1u << (32u - countLeadingZeros(n - 1u));
  for (var i = lid; i < size; i += 64u) { keys[i] = select(0xffffffffu, entries[base + i], i < n); }
  workgroupBarrier();
  for (var k = 2u; k <= size; k = k << 1u) {
    for (var j = k >> 1u; j > 0u; j = j >> 1u) {
      for (var i = lid; i < size / 2u; i += 64u) {
        // First step of a merge compares mirrored pairs, later steps compare at distance j.
        let lo = (i / j) * 2u * j + (i % j);
        let hi = select(lo + j, lo + 2u * (j - (i % j)) - 1u, j == (k >> 1u));
        let a = keys[lo]; let b = keys[hi];
        if (a > b) { keys[lo] = b; keys[hi] = a; }
      }
      workgroupBarrier();
    }
  }
  for (var i = lid; i < n; i += 64u) { entries[base + i] = keys[i]; }
}`;

/**
 * Pass 5: composite each pixel front to back; when training, compare it with the
 * target and walk back through the same list to accumulate gradients.
 */
export const raster = ({ train }) => /* wgsl */ `${COMMON}
@group(0) @binding(1) var<storage, read> splats: array<Splat2D>;
@group(0) @binding(2) var<storage, read> tileInfo: array<u32>;
@group(0) @binding(3) var<storage, read> entries: array<u32>;
@group(0) @binding(4) var<storage, read_write> image: array<u32>;
${train ? /* wgsl */ `
@group(0) @binding(5) var<storage, read> targets: array<u32>;
@group(0) @binding(6) var<storage, read_write> grads: array<atomic<i32>>;
var<workgroup> deepest: atomic<u32>;
var<workgroup> loss: atomic<i32>;
var<workgroup> shared_depth: u32;
var<workgroup> acc: array<atomic<i32>, ${64 * GRADS_PER_SPLAT}>;
fn fixed(x: f32) -> i32 { return i32(round(x * ${GRAD_SCALE}.0)); }` : ''}
${TILE_RANGE}
@compute @workgroup_size(8, 8) fn main(@builtin(workgroup_id) wg: vec3u,
    @builtin(local_invocation_id) local: vec3u, @builtin(local_invocation_index) lid: u32) {
  let t = tileInfo[u.tiles.x * u.tiles.y + 1u + wg.x];
  let base = tileInfo[t];
  let n = tileCount(t);
  let pixel = vec2u(t % u.tiles.x, t / u.tiles.x) * 8u + local.xy;
  let at = vec2f(pixel) + 0.5;
  let inside = all(pixel < u.size);

  var through = 1.0;
  var color = vec4f(0);
  var stop = 0u;
  if (inside) {
    stop = n;
    for (var k = 0u; k < n; k++) {
      let i = entries[base + k] & 0xffffu;
      let b = splats[i].b;
      let d = at - splats[i].a.xy;
      let q = d.x * (b.x * d.x + b.y * d.y) + d.y * (b.y * d.x + b.z * d.y);
      if (q > 9.0) { continue; }
      let a = b.w * exp(-0.5 * q);
      color += through * a * vec4f(splats[i].c.rgb, 1.0);
      through *= 1.0 - a;
      if (through < 0.004) { stop = k + 1u; break; }
    }
    image[pixel.y * u.size.x + pixel.x] = pack4x8unorm(color);
  }
${train ? /* wgsl */ `
  var g = vec4f(0);
  if (inside) {
    let goal = unpack4x8unorm(targets[u.targetOffset + pixel.y * u.size.x + pixel.x]);
    let r = vec4f(color.rgb + (through - 1.0 + goal.a) * u.bg - goal.rgb, color.a - goal.a);
    let len = sqrt(r * r + 0.0004); // smooth L1
    let weight = vec4f(1.0, 1.0, 1.0, 0.5);
    g = weight * r / len;
    atomicAdd(&loss, i32(dot(weight, len - 0.02) * 1024.0));
  }
  atomicMax(&deepest, stop);
  workgroupBarrier();
  if (lid == 0u) {
    shared_depth = atomicLoad(&deepest);
    atomicAdd(&grads[u.n * ${GRADS_PER_SPLAT}u], atomicLoad(&loss));
  }
  let depth = workgroupUniformLoad(&shared_depth);
  var behind = vec4f(vec3f(u.bg), 0.0);
  // 64 splats at a time: every pixel adds to the shared sums, then each
  // invocation moves one splat's sums to the global buffer.
  for (var chunk = (depth + 63u) / 64u; chunk > 0u; chunk--) {
    let first = (chunk - 1u) * 64u;
    for (var k = min(stop, first + 64u); k > first; k--) {
      let i = entries[base + k - 1u] & 0xffffu;
      let b = splats[i].b;
      let d = at - splats[i].a.xy;
      let v = vec2f(b.x * d.x + b.y * d.y, b.y * d.x + b.z * d.y);
      let q = dot(d, v);
      if (q > 9.0) { continue; }
      let e = exp(-0.5 * q); let a = b.w * e;
      let c = vec4f(splats[i].c.rgb, 1.0);
      through /= 1.0 - a;
      let ga = dot(g, c - behind) * through;
      behind = a * c + (1.0 - a) * behind;
      let o = (k - 1u - first) * ${GRADS_PER_SPLAT}u;
      let h = 0.5 * ga * a;
      atomicAdd(&acc[o], fixed(ga * a * v.x)); atomicAdd(&acc[o + 1u], fixed(ga * a * v.y));
      atomicAdd(&acc[o + 2u], fixed(h * v.x * v.x)); atomicAdd(&acc[o + 3u], fixed(h * v.x * v.y));
      atomicAdd(&acc[o + 4u], fixed(h * v.y * v.y)); atomicAdd(&acc[o + 5u], fixed(ga * e));
      let gc = g.rgb * through * a;
      atomicAdd(&acc[o + 6u], fixed(gc.r)); atomicAdd(&acc[o + 7u], fixed(gc.g)); atomicAdd(&acc[o + 8u], fixed(gc.b));
      atomicAdd(&acc[o + 9u], i32(through * a * 1024.0));
    }
    workgroupBarrier();
    if (first + lid < depth) {
      let o = (entries[base + first + lid] & 0xffffu) * ${GRADS_PER_SPLAT}u;
      for (var j = 0u; j < ${GRADS_PER_SPLAT}u; j++) {
        let x = atomicExchange(&acc[lid * ${GRADS_PER_SPLAT}u + j], 0);
        if (x != 0) { atomicAdd(&grads[o + j], x); }
      }
    }
    workgroupBarrier();
  }` : ''}
}`;

// The chain rule from the accumulated 2D gradients to camera space, shared by
// the splat update and the pose correction.
const BACKWARD = /* wgsl */ `
struct Back { center: vec3f, scale: vec3f, r0: vec3f, r1: vec3f, r2: vec3f };
fn backward(g: Geo, a: array<f32, 6>) -> Back {
  var b: Back;
  // d/dM of the loss, from d/dcovariance (symmetric): 2 G M.
  let d0 = 2.0 * (a[2] * g.m0 + a[3] * g.m1);
  let d1 = 2.0 * (a[3] * g.m0 + a[4] * g.m1);
  b.scale = d0 * g.m0 + d1 * g.m1;
  // d/dR = W^T dM S.
  let e0 = d0 * g.s; let e1 = d1 * g.s;
  b.r0 = g.w0.x * e0 + g.w1.x * e1; b.r1 = g.w0.y * e0 + g.w1.y * e1; b.r2 = g.w0.z * e0 + g.w1.z * e1;
  // Position: through the projected centre, and through the Jacobian's own dependence on it.
  let iz = 1.0 / g.pc.z; let f = u.focal * iz;
  let t0 = vec3f(dot(e0, g.r0), dot(e0, g.r1), dot(e0, g.r2)); // dM (R S)^T
  let t1 = vec3f(dot(e1, g.r0), dot(e1, g.r1), dot(e1, g.r2));
  let j00 = dot(t0, g.l0); let j02 = dot(t0, g.l2); let j11 = dot(t1, g.l1); let j12 = dot(t1, g.l2);
  let xz = g.pc.xy * iz;
  b.center = vec3f(
    f.x * a[0] - f.x * iz * j02,
    f.y * a[1] - f.y * iz * j12,
    -f.x * xz.x * a[0] - f.y * xz.y * a[1]
      + iz * (-f.x * j00 + 2.0 * f.x * xz.x * j02 - f.y * j11 + 2.0 * f.y * xz.y * j12));
  return b;
}`;

/** Pass 6: add up the pull of every splat on the bones it hangs from, as force and torque. */
export const twist = /* wgsl */ `${COMMON}
@group(0) @binding(1) var<storage, read> params: array<vec4f>;
@group(0) @binding(2) var<storage, read> skin: array<vec2u>;
@group(0) @binding(3) var<storage, read> bones: array<vec4f>;
@group(0) @binding(4) var<storage, read> grads: array<i32>;
@group(0) @binding(5) var<storage, read> pivots: array<vec4f>;
@group(0) @binding(6) var<storage, read_write> pulls: array<atomic<i32>>;
${GEOMETRY}
${BACKWARD}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= u.n || u.lrTurn == 0.0) { return; }
  var a: array<f32, 6>;
  for (var j = 0u; j < 5u; j++) { a[j] = f32(grads[i * ${GRADS_PER_SPLAT}u + j]) / ${GRAD_SCALE}.0; }
  if (grads[i * ${GRADS_PER_SPLAT}u + 9u] == 0) { return; }
  let g = geometry(i);
  let force = backward(g, a).center;
  let torque = cross(g.pc - pivots[u.frame * u.bones].xyz, force);
  let sk = skin[i]; let w = unpack4x8unorm(sk.y);
  for (var k = 0u; k < 4u; k++) {
    if (w[k] == 0.0) { continue; }
    let o = ((sk.x >> (8u * k)) & 255u) * 6u;
    let f = vec3i(round(w[k] * force * ${TWIST_SCALE}.0)); let t = vec3i(round(w[k] * torque * ${TWIST_SCALE}.0));
    for (var c = 0u; c < 3u; c++) { atomicAdd(&pulls[o + c], f[c]); atomicAdd(&pulls[o + 3u + c], t[c]); }
  }
}`;

/** Pass 7: take an Adam step on the splats, then apply the priors. */
export const update = /* wgsl */ `${COMMON}
@group(0) @binding(1) var<storage, read_write> params: array<vec4f>;
@group(0) @binding(2) var<storage, read> skin: array<vec2u>;
@group(0) @binding(3) var<storage, read> bones: array<vec4f>;
@group(0) @binding(4) var<storage, read> grads: array<i32>;
@group(0) @binding(5) var<storage, read_write> moments: array<vec4f>;
@group(0) @binding(6) var<storage, read_write> anchors: array<vec4f>; // where the splat started, how much it was seen
@group(0) @binding(7) var<storage, read> normals: array<vec4f>;
@group(0) @binding(8) var<storage, read> lights: array<vec4f>;
${GEOMETRY}
${BACKWARD}
${LIGHT}
fn adam(at: u32, g: vec4f, lr: vec4f, trust: f32) {
  let m = 0.9 * moments[at * 2u] + 0.1 * g;
  let v = 0.99 * moments[at * 2u + 1u] + 0.01 * g * g;
  moments[at * 2u] = m; moments[at * 2u + 1u] = v;
  let mh = m / (1.0 - pow(0.9, u.step)); let vh = v / (1.0 - pow(0.99, u.step));
  params[at] -= trust * lr * mh / (sqrt(vh) + 1e-6);
}
/**
 * How much this picture may teach a splat: nothing if it faces away. Such splats
 * are only seen as a glimmer through the ones in front, and would learn noise.
 */
fn trust(g: Geo) -> f32 {
  let n = vec3f(g.r0.z, g.r1.z, g.r2.z);
  let c = vec3f(dot(g.l0, n), dot(g.l1, n), dot(g.l2, n));
  return clamp(0.5 - 4.0 * dot(c, g.pc) / (length(c) * length(g.pc)), 0.0, 1.0);
}
fn learn(i: u32) -> f32 {
  var a: array<f32, 6>;
  for (var j = 0u; j < 6u; j++) { a[j] = f32(grads[i * ${GRADS_PER_SPLAT}u + j]) / ${GRAD_SCALE}.0; }
  let c = vec3f(f32(grads[i * ${GRADS_PER_SPLAT}u + 6u]), f32(grads[i * ${GRADS_PER_SPLAT}u + 7u]), f32(grads[i * ${GRADS_PER_SPLAT}u + 8u])) / ${GRAD_SCALE}.0;
  let g = geometry(i);
  let sure = trust(g);
  let b = backward(g, a);
  let q = g.q; let R0 = b.r0; let R1 = b.r1; let R2 = b.r2;
  var gq = 2.0 * vec4f(
    q.y * (R0.y + R1.x) + q.z * (R0.z + R2.x) - 2.0 * q.x * (R1.y + R2.z) + q.w * (R2.y - R1.z),
    q.x * (R0.y + R1.x) + q.z * (R1.z + R2.y) - 2.0 * q.y * (R0.x + R2.z) + q.w * (R0.z - R2.x),
    q.x * (R0.z + R2.x) + q.y * (R1.z + R2.y) - 2.0 * q.z * (R0.x + R1.y) + q.w * (R1.x - R0.y),
    q.x * (R2.y - R1.z) + q.y * (R0.z - R2.x) + q.z * (R1.x - R0.y));
  gq = (gq - q * dot(q, gq)) / g.qlen;
  let gPos = b.center.x * g.l0 + b.center.y * g.l1 + b.center.z * g.l2;
  let o = 1.0 / (1.0 + exp(-params[i * 4u].w));
  adam(i * 4u, vec4f(gPos, a[5] * 0.99 * o * (1.0 - o)), vec4f(vec3f(u.lrPos), u.lrOpacity), sure);
  adam(i * 4u + 1u, vec4f(b.scale, 0.0), vec4f(u.lrScale), sure);
  adam(i * 4u + 2u, gq, vec4f(u.lrRot), sure);
  adam(i * 4u + 3u, vec4f(c * lit(i, g), 0.0), vec4f(u.lrColor), sure);
  params[i * 4u + 1u] = clamp(params[i * 4u + 1u], vec4f(u.minScale), vec4f(u.maxScale));
  return sure;
}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= u.n) { return; }
  let seen = grads[i * ${GRADS_PER_SPLAT}u + 9u];
  if (seen != 0) {
    anchors[i].w += learn(i) * f32(seen) / 1024.0;
  }
  if (u.leash > 0.0) {
    // Stay near the dressed body: drift back very slowly, and never further than the leash.
    var away = 0.9998 * (params[i * 4u].xyz - anchors[i].xyz);
    away *= min(1.0, u.leash / max(length(away), 1e-6));
    params[i * 4u] = vec4f(anchors[i].xyz + away, params[i * 4u].w);
  }
  if (u.symmetry > 0.0) {
    // Splats come in left-right pairs. The one that was hardly seen follows its
    // twin; where both sides were seen, each keeps what the video showed.
    let j = i ^ 1u;
    let trust = anchors[j].w / (anchors[i].w + anchors[j].w + 1.0);
    let pull = u.symmetry * clamp((trust - 0.75) * 5.0, 0.0, 1.0);
    if (j < u.n && pull > 0.0) {
      let away = (params[j * 4u].xyz - anchors[j].xyz) * vec3f(-1.0, 1.0, 1.0);
      params[i * 4u] = mix(params[i * 4u], vec4f(anchors[i].xyz + away, params[j * 4u].w), pull);
      params[i * 4u + 1u] = mix(params[i * 4u + 1u], params[j * 4u + 1u], pull);
      var q = params[j * 4u + 2u] * vec4f(1.0, -1.0, -1.0, 1.0);
      q *= sign(dot(q, params[i * 4u + 2u]) + 1e-9);
      params[i * 4u + 2u] = mix(params[i * 4u + 2u], q, pull);
      params[i * 4u + 3u] = mix(params[i * 4u + 3u], params[j * 4u + 3u], pull);
    }
  }
}`;

/**
 * Pass 8: turn the joints of this frame a little, so that the learned surface
 * fits the picture better. A turn at a joint carries everything below it, so
 * forces are summed up the tree and motions passed down it.
 * pivots: joint position, and 1 if the joint may turn. drift: Adam moments and
 * the total turn so far, which is pulled back towards the original pose.
 */
export const articulate = /* wgsl */ `${COMMON}
@group(0) @binding(1) var<storage, read_write> bones: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> pivots: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> pulls: array<i32>;
@group(0) @binding(4) var<storage, read_write> drift: array<vec4f>;
@group(0) @binding(5) var<storage, read> parents: array<u32>;
struct Rigid { r0: vec3f, r1: vec3f, r2: vec3f, t: vec3f };
var<private> force: array<vec3f, 128>;
var<private> torque: array<vec3f, 128>;
var<private> motion: array<Rigid, 128>;
fn turn(m: Rigid, v: vec3f) -> vec3f { return vec3f(dot(m.r0, v), dot(m.r1, v), dot(m.r2, v)); }
fn adam(at: u32, g: vec3f, lr: f32) -> vec3f {
  let count = drift[at].w + 1.0;
  let m = 0.8 * drift[at].xyz + 0.2 * g;
  let v = 0.95 * drift[at + 1u].xyz + 0.05 * g * g;
  var step = -lr * (m / (1.0 - pow(0.8, count))) / (sqrt(v / (1.0 - pow(0.95, count))) + 1e-3);
  // In step with the learning rate, or the pose would slide back as the rate falls.
  step -= 2.0 * lr * drift[at + 2u].xyz;
  drift[at] = vec4f(m, count); drift[at + 1u] = vec4f(v, 0.0);
  drift[at + 2u] += vec4f(step, 0.0);
  return step;
}
@compute @workgroup_size(1) fn main() {
  if (u.lrTurn == 0.0) { return; }
  let n = u.bones; let first = u.frame * n;
  for (var j = 0u; j < n; j++) {
    for (var c = 0u; c < 3u; c++) {
      force[j][c] = f32(pulls[j * 6u + c]) / ${TWIST_SCALE}.0;
      torque[j][c] = f32(pulls[j * 6u + 3u + c]) / ${TWIST_SCALE}.0;
      pulls[j * 6u + c] = 0; pulls[j * 6u + 3u + c] = 0;
    }
  }
  for (var j = n - 1u; j > 0u; j--) { force[parents[j]] += force[j]; torque[parents[j]] += torque[j]; }
  let root = pivots[first].xyz;
  let slide = adam((u.frame * (n + 1u) + n) * 3u, force[0], u.lrMove);
  for (var j = 0u; j < n; j++) {
    let p = pivots[first + j];
    var m: Rigid;
    m.r0 = vec3f(1, 0, 0); m.r1 = vec3f(0, 1, 0); m.r2 = vec3f(0, 0, 1); m.t = vec3f(0);
    if (p.w > 0.0) {
      let w = adam((u.frame * (n + 1u) + j) * 3u, torque[j] - cross(p.xyz - root, force[j]), u.lrTurn);
      let angle = length(w);
      if (angle > 1e-7) {
        let k = w / angle; let s = sin(angle); let c = 1.0 - cos(angle);
        m.r0 = vec3f(1.0 - c * (k.y * k.y + k.z * k.z), c * k.x * k.y - s * k.z, c * k.x * k.z + s * k.y);
        m.r1 = vec3f(c * k.x * k.y + s * k.z, 1.0 - c * (k.x * k.x + k.z * k.z), c * k.y * k.z - s * k.x);
        m.r2 = vec3f(c * k.x * k.z - s * k.y, c * k.y * k.z + s * k.x, 1.0 - c * (k.x * k.x + k.y * k.y));
        m.t = p.xyz - turn(m, p.xyz);
      }
    }
    if (j == 0u) { m.t += slide; } else {
      let up = motion[parents[j]];
      m.t = turn(up, m.t) + up.t;
      let a = m.r0; let b = m.r1; let c = m.r2;
      m.r0 = up.r0.x * a + up.r0.y * b + up.r0.z * c;
      m.r1 = up.r1.x * a + up.r1.y * b + up.r1.z * c;
      m.r2 = up.r2.x * a + up.r2.y * b + up.r2.z * c;
    }
    motion[j] = m;
    pivots[first + j] = vec4f(turn(m, p.xyz) + m.t, p.w);
    let o = (first + j) * 3u;
    let b0 = bones[o]; let b1 = bones[o + 1u]; let b2 = bones[o + 2u];
    bones[o] = m.r0.x * b0 + m.r0.y * b1 + m.r0.z * b2 + vec4f(0, 0, 0, m.t.x);
    bones[o + 1u] = m.r1.x * b0 + m.r1.y * b1 + m.r1.z * b2 + vec4f(0, 0, 0, m.t.y);
    bones[o + 2u] = m.r2.x * b0 + m.r2.y * b1 + m.r2.z * b2 + vec4f(0, 0, 0, m.t.z);
  }
}`;

/** Draws the packed image buffer to a canvas, over the page. */
export const blit = /* wgsl */ `${COMMON}
@group(0) @binding(1) var<storage, read> image: array<u32>;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.0, 1.0);
}
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let at = min(vec2u(p.xy), u.size - 1u);
  return unpack4x8unorm(image[at.y * u.size.x + at.x]);
}`;
