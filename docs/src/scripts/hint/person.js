// A finished person as plain data: what the page shows, saves and reads back.
//   splats: Float32Array (16 per splat), skin: Uint32Array (2 per splat),
//   seen: 1 where the camera filmed that splat, rig: see moves.js,
//   clip: { frames, seconds }, angles: where the camera was in each frame,
//   shape, proportions: to put somebody else's poses on this body.

/** Reads the drawn figure made by scripts/hint/make_figure.mjs. */
export async function openFigure(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error('The example person could not be loaded.');
  const buffer = await response.arrayBuffer();
  const size = new DataView(buffer).getUint32(0, true);
  const { count, low, step, joints } = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, size)));
  let at = 4 + size;
  const take = (Type, n) => { const part = new Type(buffer.slice(at, at + n * Type.BYTES_PER_ELEMENT)); at += n * Type.BYTES_PER_ELEMENT; return part; };
  const rig = { still: take(Float32Array, joints * 12), joints: take(Float32Array, joints * 3), parents: take(Uint8Array, joints) };
  const place = take(Uint16Array, count * 3), turn = take(Int8Array, count * 4), look = take(Uint8Array, count * 4), skin = take(Uint32Array, count * 2);
  const splats = new Float32Array(count * 16);
  for (let i = 0; i < count; i++) {
    const wide = Math.log(look[i * 4 + 3] / 1e4);
    splats.set([
      ...[0, 1, 2].map((k) => low[k] + place[i * 3 + k] * step), 3.5, wide, wide, wide - 1.3, 0,
      ...[0, 1, 2, 3].map((k) => turn[i * 4 + k] / 127), ...[0, 1, 2].map((k) => look[i * 4 + k] / 255), 0,
    ], i * 16);
  }
  return { splats, skin, rig };
}

/** The splats with the unfilmed ones faded ('filmed') or tinted ('filled'); 'all' leaves them alone. */
export function reveal({ splats, seen }, how) {
  if (how === 'all' || !seen) return splats;
  const out = splats.slice();
  for (let i = 0; i < seen.length; i++) {
    if (seen[i]) continue;
    const o = i * 16;
    if (how === 'filmed') {
      out[o + 3] -= 3;
      for (let k = 4; k < 7; k++) out[o + k] -= 0.9;
      for (let k = 12; k < 15; k++) out[o + k] = 0.5;
    } else {
      [0.65, 0.38, 0.18].forEach((c, k) => { out[o + 12 + k] = 0.3 * out[o + 12 + k] + 0.7 * c; });
    }
  }
  return out;
}

// --- Saved people, in this browser only ---

const open = () => new Promise((resolve, reject) => {
  const ask = indexedDB.open('hint', 1);
  ask.onupgradeneeded = () => ask.result.createObjectStore('people', { keyPath: 'id' });
  ask.onsuccess = () => resolve(ask.result);
  ask.onerror = () => reject(ask.error);
});

async function store(mode, work) {
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const t = db.transaction('people', mode);
      const ask = work(t.objectStore('people'));
      t.oncomplete = () => resolve(ask.result);
      t.onabort = t.onerror = () => reject(t.error ?? ask.error);
    });
  } finally { db.close(); }
}

export const saved = {
  /** Newest first. Empty when this browser keeps nothing, as in some private windows. */
  all: () => store('readonly', (s) => s.getAll()).then((l) => l.sort((a, b) => b.id - a.id)).catch(() => []),
  put: (person) => store('readwrite', (s) => s.put(person)),
  remove: (id) => store('readwrite', (s) => s.delete(id)),
};
