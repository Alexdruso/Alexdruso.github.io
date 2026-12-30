// The Momentum Human Rig in plain JavaScript: pose parameters -> skeleton ->
// skinning matrices, and shape parameters -> rest surface to put splats on.
// Tables come from scripts/hint/convert_body_model.py. Lengths in the tables
// are centimetres, y up; everything this file returns is in metres.

export const JOINTS = 127;
export const POSE = 204;
/** Pose parameters from here on are body proportions, so one person has one value for all frames. */
export const PROPORTIONS = 130;

const TYPES = { u1: Uint8Array, u2: Uint16Array, f4: Float32Array, f2: Uint16Array };

function halfToFloat(h) {
  const e = (h >> 10) & 31, m = h & 1023;
  return (h & 0x8000 ? -1 : 1) * (e ? 2 ** (e - 15) * (1 + m / 1024) : 2 ** -14 * (m / 1024));
}

/** The product of quaternions a and b (x, y, z, w). */
function multiply(ax, ay, az, aw, bx, by, bz, bw) {
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
}

/** Composes two joint states [tx ty tz, qx qy qz qw, scale] read from arrays at offsets. */
function compose(a, i, b, j, out, k) {
  const x = a[i + 3], y = a[i + 4], z = a[i + 5], w = a[i + 6], s = a[i + 7];
  const vx = b[j], vy = b[j + 1], vz = b[j + 2];
  const cx = y * vz - z * vy, cy = z * vx - x * vz, cz = x * vy - y * vx;
  const tx = a[i] + s * (vx + 2 * (cx * w + y * cz - z * cy));
  const ty = a[i + 1] + s * (vy + 2 * (cy * w + z * cx - x * cz));
  const tz = a[i + 2] + s * (vz + 2 * (cz * w + x * cy - y * cx));
  const q = multiply(x, y, z, w, b[j + 3], b[j + 4], b[j + 5], b[j + 6]);
  const n = 1 / Math.hypot(...q);
  out[k + 7] = s * b[j + 7];
  out[k] = tx; out[k + 1] = ty; out[k + 2] = tz;
  for (let c = 0; c < 4; c++) out[k + 3 + c] = q[c] * n;
}

export class Body {
  constructor(buffer, { tables }) {
    for (const [name, { type, at, length }] of Object.entries(tables)) this[name] = new TYPES[type](buffer, at, length);
    this.shapes = Float32Array.from(this.shapes, halfToFloat);
    this.vertices = this.base.length / 3;
    // Parents come before children in this order.
    const depth = (j) => (this.parents[j] === 255 ? 0 : 1 + depth(this.parents[j]));
    this.order = Array.from({ length: JOINTS }, (_, j) => j).sort((a, b) => depth(a) - depth(b));
  }

  /** Global joint states (127 x 8) of one pose, in the rig's own units and axes. */
  skeleton(pose) {
    const p = new Float64Array(JOINTS * 7);
    for (let i = 0; i < this.mapRow.length; i++) p[this.mapRow[i]] += this.mapValue[i] * pose[this.mapCol[i]];
    const local = new Float64Array(8);
    const out = new Float64Array(JOINTS * 8);
    for (const j of this.order) {
      const o = j * 7, r = this.prerotation;
      const [cr, cp, cy] = [3, 4, 5].map((k) => Math.cos(p[o + k] / 2));
      const [sr, sp, sy] = [3, 4, 5].map((k) => Math.sin(p[o + k] / 2));
      const q = multiply(r[j * 4], r[j * 4 + 1], r[j * 4 + 2], r[j * 4 + 3],
        sr * cp * cy - cr * sp * sy, cr * sp * cy + sr * cp * sy, cr * cp * sy - sr * sp * cy, cr * cp * cy + sr * sp * sy);
      for (let k = 0; k < 3; k++) local[k] = p[o + k] + this.offsets[j * 3 + k];
      for (let k = 0; k < 4; k++) local[3 + k] = q[k];
      local[7] = 2 ** p[o + 6];
      const parent = this.parents[j];
      if (parent === 255) out.set(local, j * 8);
      else compose(out, parent * 8, local, 0, out, j * 8);
    }
    return out;
  }

  /**
   * Skinning matrices (127 x 3 rows of 4) from rest space to the camera: x right, y down, z away.
   * @param {ArrayLike<number>} move where the body is, in camera space
   */
  matrices(state, move) {
    const out = new Float32Array(JOINTS * 12);
    const s = new Float64Array(8);
    for (let j = 0; j < JOINTS; j++) {
      compose(state, j * 8, this.bind, j * 8, s, 0);
      const [tx, ty, tz, x, y, z, w, k] = s;
      const f = -k;
      out.set([
        k * (1 - 2 * (y * y + z * z)), k * 2 * (x * y - z * w), k * 2 * (x * z + y * w), tx / 100 + move[0],
        f * 2 * (x * y + z * w), f * (1 - 2 * (x * x + z * z)), f * 2 * (y * z - x * w), -ty / 100 + move[1],
        f * 2 * (x * z - y * w), f * 2 * (y * z + x * w), f * (1 - 2 * (x * x + y * y)), -tz / 100 + move[2],
      ], j * 12);
    }
    return out;
  }

  /** Joint positions in camera space, 127 x 3. */
  joints3d(state, move) {
    const out = new Float32Array(JOINTS * 3);
    for (let j = 0; j < JOINTS; j++) {
      out.set([state[j * 8] / 100 + move[0], -state[j * 8 + 1] / 100 + move[1], -state[j * 8 + 2] / 100 + move[2]], j * 3);
    }
    return out;
  }

  /** The surface before posing, metres, for one person's shape. */
  rest(shape) {
    const out = Float32Array.from(this.base);
    for (let s = 0; s < shape.length; s++) {
      const at = s * out.length;
      for (let i = 0; i < out.length; i++) out[i] += shape[s] * this.shapes[at + i];
    }
    return out.map((v) => v / 100);
  }

  /** Posed vertices in camera space, all of them or a list; the GPU does its own skinning. */
  pose(rest, matrices, only) {
    const out = new Float32Array(rest.length);
    const n = only ? only.length : this.vertices;
    for (let at = 0; at < n; at++) {
      const v = only ? only[at] : at;
      const x = rest[v * 3], y = rest[v * 3 + 1], z = rest[v * 3 + 2];
      for (let k = 0; k < 4; k++) {
        const w = this.weights[v * 4 + k] / 255;
        if (!w) continue;
        const m = this.joints[v * 4 + k] * 12;
        for (let r = 0; r < 3; r++) {
          out[v * 3 + r] += w * (matrices[m + r * 4] * x + matrices[m + r * 4 + 1] * y + matrices[m + r * 4 + 2] * z + matrices[m + r * 4 + 3]);
        }
      }
    }
    return out;
  }

  /** Shoulders to feet (16 x 3), the points the pose network also gives in the picture. */
  landmarks(rest, state, matrices, move) {
    const joints = this.joints3d(state, move);
    const vertices = this.pose(rest, matrices, this.landmarkVertices);
    const n = this.landmarkVertices.length;
    const out = new Float32Array(48);
    for (let p = 0; p < 16; p++) {
      for (let r = 0; r < 3; r++) {
        let sum = 0;
        for (let j = 0; j < JOINTS; j++) sum += this.landmarkJoints[p * JOINTS + j] * joints[j * 3 + r];
        for (let k = 0; k < n; k++) sum += this.landmarkWeights[p * n + k] * vertices[this.landmarkVertices[k] * 3 + r];
        out[p * 3 + r] = sum;
      }
    }
    return out;
  }
}
