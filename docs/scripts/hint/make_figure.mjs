// Draws the person that /hint/ shows on arrival: the average body of the body
// model, with clothes painted on. Nobody was filmed for it.
//
//   node docs/scripts/hint/make_figure.mjs      (from the repo root; needs body.bin)
import fs from 'node:fs';
import { Body, JOINTS } from '../../src/scripts/hint/body.js';
import { seed } from '../../src/scripts/hint/avatar.js';
import { rig } from '../../src/scripts/hint/moves.js';

const dir = new URL('../../static/hint-models/', import.meta.url);
const raw = fs.readFileSync(new URL('body.bin', dir));
const body = new Body(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length), JSON.parse(fs.readFileSync(new URL('body.json', dir))));
const count = 24000;
const rest = body.rest(new Float32Array(45));
const bones = rig(body, { proportions: new Float32Array(74) });
const under = (j, top) => { for (; j !== 255; j = body.parents[j]) if (j === top) return true; return false; };
const HEAD = 113, HANDS = [41, 77], SHOULDERS = [39, 75], ELBOWS = [40, 76];

// The face, hands and stripes need finer dots than a leg.
const { params, skin, normals } = seed(body, rest, count, (f) => {
  const v = body.faces[f * 3], j = body.joints[v * 4];
  if (under(j, HEAD)) return rest[v * 3 + 2] > 0.06 ? 9 : 3;
  if (HANDS.some((h) => under(j, h))) return 2.5;
  return rest[v * 3 + 1] > 0.92 ? 2.2 : 1;
});

const CLOTH = [0.93, 0.92, 0.88], STRIPE = [0.12, 0.34, 0.56], JEANS = [0.17, 0.22, 0.32], SKIN = [0.80, 0.60, 0.48], HAIR = [0.17, 0.115, 0.09], SHOE = [0.42, 0.26, 0.17], SOLE = [0.93, 0.92, 0.88];
/** Colour, and how far the cloth or hair stands off the body. */
function dress(x, y, z, j) {
  const a = Math.abs(x);
  if (y < 0.03) return [SOLE, 0.008];
  if (y < 0.1) return [SHOE, 0.01];
  if (HANDS.some((h) => under(j, h))) return [SKIN, 0];
  if (under(j, HEAD)) {
    // The hairline falls from the forehead to behind the ears and down to the neck.
    const line = z > 0.09 ? 1.683 - 0.25 * a : z > 0.045 ? 1.655 : z > 0.01 ? 1.625 : 1.545;
    if (y > line && !(a > 0.072 && y < 1.645)) return [HAIR, 0.013];
    if (z > 0.09) {
      const eye = Math.hypot(a - 0.031, (y - 1.629) * 1.6);
      if (eye < 0.0075) return [[0.13, 0.1, 0.09], 0];
      if (eye < 0.0145) return [[0.88, 0.86, 0.83], 0];
      if (Math.abs(y - 1.6535 + 6 * (a - 0.03) ** 2) < 0.0028 && a > 0.016 && a < 0.046) return [[0.3, 0.21, 0.17], 0];
      if (Math.abs(y - 1.553 - 0.1 * a) < 0.0055 && a < 0.024) return [[0.66, 0.38, 0.34], 0];
    }
    return [SKIN, 0];
  }
  if (ELBOWS.some((e) => under(j, e))) return [SKIN, 0];
  const s = SHOULDERS.findIndex((h) => under(j, h));
  if (s >= 0) {
    const at = (k) => [0, 1, 2].map((c) => bones.joints[k * 3 + c] * (c ? -1 : 1));
    const p = at(SHOULDERS[s]), q = at(ELBOWS[s]), d = q.map((v, c) => v - p[c]);
    const along = ((x - p[0]) * d[0] + (y - p[1]) * d[1] + (z - p[2]) * d[2]) / (d[0] ** 2 + d[1] ** 2 + d[2] ** 2);
    if (along > 0.62) return [SKIN, 0];
    return [Math.sin(along * 24) > 0.35 ? STRIPE : CLOTH, 0.011];
  }
  // A round neckline, lower in front.
  if (y > 1.4 && Math.hypot(a, (y - 1.485) * 0.9) < (z > 0.02 ? 0.088 : 0.078)) return [SKIN, 0];
  if (y > 0.93) return [Math.sin(y * 130) > 0.35 ? STRIPE : CLOTH, 0.012];
  return [JEANS, 0.012];
}

const place = [], turn = new Int8Array(count * 4), look = new Uint8Array(count * 4);
let salt = 7;
const random = () => (salt = (salt * 16807) % 2147483647) / 2147483647;
for (let i = 0; i < count; i++) {
  const [x, y, z] = params.subarray(i * 16);
  const [nx, ny, nz] = normals.subarray(i * 3);
  const [color, off] = dress(x, y, z, skin[i * 2] & 255);
  place.push(x + nx * off, y + ny * off, z + nz * off);
  for (let k = 0; k < 4; k++) turn[i * 4 + k] = Math.round(params[i * 16 + 8 + k] * 127);
  // Soft light from above and in front, painted in.
  const light = (0.74 + 0.16 * ny + 0.13 * nz + 0.06 * Math.max(0, nx)) * (0.97 + 0.06 * random());
  for (let k = 0; k < 3; k++) look[i * 4 + k] = Math.round(255 * Math.min(1, color[k] * light * 1.12));
  look[i * 4 + 3] = Math.round(Math.exp(params[i * 16 + 4]) * 1e4);
}
const low = [0, 1, 2].map((k) => Math.min(...place.filter((_, i) => i % 3 === k)));
const step = (Math.max(...[0, 1, 2].map((k) => Math.max(...place.filter((_, i) => i % 3 === k)) - low[k]))) / 65535;
const header = Buffer.from(JSON.stringify({ count, joints: JOINTS, low, step }));
const size = Buffer.alloc(4);
size.writeUInt32LE(header.length);
const bytes = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength);
const file = Buffer.concat([
  size, header, bytes(bones.still), bytes(bones.joints), bytes(bones.parents),
  bytes(Uint16Array.from(place, (v, i) => Math.round((v - low[i % 3]) / step))), bytes(turn), bytes(look), bytes(skin),
]);
fs.writeFileSync(new URL('figure.bin', dir), file);
console.log(`figure.bin: ${file.length} bytes`);
