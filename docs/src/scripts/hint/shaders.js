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
/** Accumulated values per splat: d/d mean (2), covariance (3), opacity, colour (3). */
export const GRADS_PER_SPLAT = 9;

const COMMON = /* wgsl */ `
struct U {
  focal: vec2f, center: vec2f,
  size: vec2u, tiles: vec2u,
  n: u32, frame: u32, bones: u32, targetOffset: u32,
  zNear: f32, zFar: f32, bg: f32, step: f32,
  lrPos: f32, lrScale: f32, lrRot: f32, lrColor: f32,
  lrOpacity: f32, capacity: u32, minScale: f32, maxScale: f32,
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

/** Pass 1: skin and project every splat, and count how many land in each tile. */
export const project = /* wgsl */ `${COMMON}
@group(0) @binding(1) var<storage, read> params: array<vec4f>;
@group(0) @binding(2) var<storage, read> skin: array<vec2u>;
@group(0) @binding(3) var<storage, read> bones: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> splats: array<Splat2D>;
@group(0) @binding(5) var<storage, read_write> counts: array<atomic<u32>>;
${GEOMETRY}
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
      out.c = vec4f(params[i * 4u + 3u].xyz, g.pc.z);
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
 * `subgroups` sums a splat's gradient over neighbouring pixels in registers
 * before touching memory; without it the sum goes through workgroup atomics.
 */
export const raster = ({ train, subgroups }) => /* wgsl */ `${train && subgroups ? 'enable subgroups;' : ''}${COMMON}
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
${subgroups ? '' : `var<workgroup> acc: array<atomic<i32>, ${64 * GRADS_PER_SPLAT}>;`}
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
${subgroups ? /* wgsl */ `
  for (var k = depth; k > 0u; k--) {
    let i = entries[base + k - 1u] & 0xffffu;
    var g0 = vec4f(0); var g1 = vec4f(0); var g2 = 0.0;
    if (k <= stop) {
      let b = splats[i].b;
      let d = at - splats[i].a.xy;
      let v = vec2f(b.x * d.x + b.y * d.y, b.y * d.x + b.z * d.y);
      let q = dot(d, v);
      if (q <= 9.0) {
        let e = exp(-0.5 * q); let a = b.w * e;
        let c = vec4f(splats[i].c.rgb, 1.0);
        through /= 1.0 - a;
        let ga = dot(g, c - behind) * through;
        behind = a * c + (1.0 - a) * behind;
        g0 = vec4f(ga * a * v, 0.5 * ga * a * v.x * v);
        g1 = vec4f(0.5 * ga * a * v.y * v.y, ga * e, g.rg * through * a);
        g2 = g.b * through * a;
      }
    }
    let s0 = subgroupAdd(g0); let s1 = subgroupAdd(g1); let s2 = subgroupAdd(g2);
    if (subgroupElect()) {
      let o = i * ${GRADS_PER_SPLAT}u;
      if (any(s0 != vec4f(0)) || any(s1 != vec4f(0)) || s2 != 0.0) {
        for (var j = 0u; j < 4u; j++) {
          atomicAdd(&grads[o + j], fixed(s0[j]));
          atomicAdd(&grads[o + 4u + j], fixed(s1[j]));
        }
        atomicAdd(&grads[o + 8u], fixed(s2));
      }
    }
  }` : /* wgsl */ `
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
  }`}` : ''}
}`;

/** Pass 6: chain the 2D gradients back to the 3D parameters and take an Adam step. */
export const update = /* wgsl */ `${COMMON}
@group(0) @binding(1) var<storage, read_write> params: array<vec4f>;
@group(0) @binding(2) var<storage, read> skin: array<vec2u>;
@group(0) @binding(3) var<storage, read> bones: array<vec4f>;
@group(0) @binding(4) var<storage, read> grads: array<i32>;
@group(0) @binding(5) var<storage, read_write> moments: array<vec4f>;
${GEOMETRY}
fn adam(at: u32, g: vec4f, lr: vec4f) {
  let m = 0.9 * moments[at * 2u] + 0.1 * g;
  let v = 0.99 * moments[at * 2u + 1u] + 0.01 * g * g;
  moments[at * 2u] = m; moments[at * 2u + 1u] = v;
  let mh = m / (1.0 - pow(0.9, u.step)); let vh = v / (1.0 - pow(0.99, u.step));
  params[at] -= lr * mh / (sqrt(vh) + 1e-6);
}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= u.n) { return; }
  var a: array<f32, ${GRADS_PER_SPLAT}>;
  var seen = false;
  for (var j = 0u; j < ${GRADS_PER_SPLAT}u; j++) {
    let x = grads[i * ${GRADS_PER_SPLAT}u + j];
    seen = seen || x != 0;
    a[j] = f32(x) / ${GRAD_SCALE}.0;
  }
  if (!seen) { return; }
  let g = geometry(i);
  // d/dM of the loss, from d/dcovariance (symmetric): 2 G M.
  let d0 = 2.0 * (a[2] * g.m0 + a[3] * g.m1);
  let d1 = 2.0 * (a[3] * g.m0 + a[4] * g.m1);
  let gScale = d0 * g.m0 + d1 * g.m1;
  // d/dR = W^T dM S.
  let e0 = d0 * g.s; let e1 = d1 * g.s;
  let R0 = g.w0.x * e0 + g.w1.x * e1; let R1 = g.w0.y * e0 + g.w1.y * e1; let R2 = g.w0.z * e0 + g.w1.z * e1;
  let q = g.q;
  var gq = 2.0 * vec4f(
    q.y * (R0.y + R1.x) + q.z * (R0.z + R2.x) - 2.0 * q.x * (R1.y + R2.z) + q.w * (R2.y - R1.z),
    q.x * (R0.y + R1.x) + q.z * (R1.z + R2.y) - 2.0 * q.y * (R0.x + R2.z) + q.w * (R0.z - R2.x),
    q.x * (R0.z + R2.x) + q.y * (R1.z + R2.y) - 2.0 * q.z * (R0.x + R1.y) + q.w * (R1.x - R0.y),
    q.x * (R2.y - R1.z) + q.y * (R0.z - R2.x) + q.z * (R1.x - R0.y));
  gq = (gq - q * dot(q, gq)) / g.qlen;
  // Position: through the projected centre, and through the Jacobian's own dependence on it.
  let iz = 1.0 / g.pc.z; let f = u.focal * iz;
  let t0 = vec3f(dot(e0, g.r0), dot(e0, g.r1), dot(e0, g.r2)); // dM (R S)^T
  let t1 = vec3f(dot(e1, g.r0), dot(e1, g.r1), dot(e1, g.r2));
  let j00 = dot(t0, g.l0); let j02 = dot(t0, g.l2); let j11 = dot(t1, g.l1); let j12 = dot(t1, g.l2);
  let xz = g.pc.xy * iz;
  let gp = vec3f(
    f.x * a[0] - f.x * iz * j02,
    f.y * a[1] - f.y * iz * j12,
    -f.x * xz.x * a[0] - f.y * xz.y * a[1]
      + iz * (-f.x * j00 + 2.0 * f.x * xz.x * j02 - f.y * j11 + 2.0 * f.y * xz.y * j12));
  let gPos = gp.x * g.l0 + gp.y * g.l1 + gp.z * g.l2;
  let o = 1.0 / (1.0 + exp(-params[i * 4u].w));

  adam(i * 4u, vec4f(gPos, a[5] * 0.99 * o * (1.0 - o)), vec4f(vec3f(u.lrPos), u.lrOpacity));
  adam(i * 4u + 1u, vec4f(gScale, 0.0), vec4f(u.lrScale));
  adam(i * 4u + 2u, gq, vec4f(u.lrRot));
  adam(i * 4u + 3u, vec4f(a[6], a[7], a[8], 0.0), vec4f(u.lrColor));
  let s = params[i * 4u + 1u];
  params[i * 4u + 1u] = clamp(s, vec4f(u.minScale), vec4f(u.maxScale));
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
