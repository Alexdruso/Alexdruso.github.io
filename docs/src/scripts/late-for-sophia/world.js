// Builds the scenery from the map data: terrain, streets, buildings, station, trees, and the two interiors.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { AERIAL, CITY, TREES, RAILS, RAILINGS, TERRACE, TERRAIN, WALK } from './geo.js';
import { BUILDINGS, BRIDGE, DOORS, FIVE, ROADS, STATION, STATUE, ground, node, spot } from './campus.js';
import { box, cyl, ball, pill, paint, solid, sign, canvasTexture, JP } from './shapes.js';

const touch = matchMedia('(pointer: coarse)').matches;
const std = (color, extra) => new THREE.MeshStandardMaterial({ color, roughness: 0.92, ...extra });
const aerialUV = (x, z) => [(x - AERIAL.x) / AERIAL.w, 1 - (z - AERIAL.z) / AERIAL.h];

// One bay of wall, 4 m wide and 3.6 m high, repeated over the facade
const pane = (g, x, y, w, h) => { const s = g.createLinearGradient(0, y, 0, y + h); s.addColorStop(0, '#8fb2c8'); s.addColorStop(1, '#3f5f78'); g.fillStyle = s; g.fillRect(x, y, w, h); };
const bricks = (g, x0, y0, w, h, hue) => { for (let y = y0; y < y0 + h; y += 6) for (let x = x0 - ((y / 6) % 2 ? 7 : 0); x < x0 + w; x += 14) { g.fillStyle = `hsl(${hue + Math.random() * 6} ${48 + Math.random() * 10}% ${45 + Math.random() * 9}%)`; g.fillRect(Math.max(x0, x), y, 13, 5); } };
const BAY = {
  brick: (g) => { g.fillStyle = '#8d5138'; g.fillRect(0, 0, 128, 128); bricks(g, 0, 0, 128, 128, 14); g.fillStyle = '#c3b093'; g.fillRect(0, 118, 128, 8); for (const x of [14, 72]) { g.fillStyle = '#4a3226'; g.fillRect(x, 28, 42, 66); pane(g, x + 4, 32, 15, 58); pane(g, x + 23, 32, 15, 58); } },
  beige: (g) => { g.fillStyle = '#d6c4a2'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#c2af8c'; g.fillRect(0, 118, 128, 10); pane(g, 12, 36, 46, 50); pane(g, 70, 36, 46, 50); },
  white: (g) => { g.fillStyle = '#d9d9d6'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#bfc0be'; g.fillRect(0, 120, 128, 8); g.fillRect(0, 0, 6, 128); pane(g, 18, 34, 46, 60); pane(g, 70, 34, 46, 60); },
  glass: (g) => { pane(g, 0, 0, 128, 128); g.fillStyle = '#dfe6e6'; g.fillRect(0, 112, 128, 16); for (const x of [0, 32, 64, 96]) g.fillRect(x, 0, 4, 128); },
  // Sophia Tower: white fins, deep blue glass between them
  fins: (g) => { pane(g, 0, 0, 128, 128); g.fillStyle = '#eceef0'; g.fillRect(0, 0, 128, 20); for (const x of [0, 32, 64, 96]) { g.fillStyle = '#f5f6f7'; g.fillRect(x, 0, 11, 128); g.fillStyle = '#b9c2ca'; g.fillRect(x + 11, 20, 4, 108); } },
  panel: (g) => { g.fillStyle = '#eceded'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#d3d6d8'; for (const x of [0, 64]) g.fillRect(x, 0, 2, 128); g.fillRect(0, 126, 128, 2); },
  dark: (g) => { g.fillStyle = '#2b333a'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#4b5a64'; for (const x of [4, 36, 68, 100]) g.fillRect(x, 8, 26, 120); },
  // Building 2 and friends: white tile, small square windows
  square: (g) => { g.fillStyle = '#f1f0ec'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#e0dfda'; for (let y = 0; y < 128; y += 16) g.fillRect(0, y, 128, 1); for (const x of [15, 79]) { pane(g, x, 38, 34, 50); g.fillStyle = '#26343f'; g.fillRect(x + 16, 38, 2, 50); g.fillRect(x, 38, 34, 3); } },
  louvre: (g) => { g.fillStyle = '#f1f0ec'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#2c2b33'; g.fillRect(10, 0, 46, 128); g.fillRect(74, 0, 46, 128); },
  tile: (g) => { g.fillStyle = '#cfcabd'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#bdb8aa'; for (let y = 0; y < 128; y += 8) g.fillRect(0, y, 128, 1); g.fillStyle = '#262c33'; g.fillRect(26, 34, 74, 52); pane(g, 38, 38, 50, 44); },
  comb: (g) => { pane(g, 0, 0, 128, 128); g.fillStyle = '#f3f3f0'; for (const x of [0, 32, 64, 96]) for (const y of [0, 64]) { const o = y ? 16 : 0; g.fillRect(x + o, y, 9, 64); g.fillRect(x, y, 32, 12); } },
  // Buildings 3, 4 and 9: grey concrete frame, dark strips between white panels
  frame: (g) => { g.fillStyle = '#c9ccce'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#3c4552'; g.fillRect(8, 26, 112, 74); g.fillStyle = '#e8e9e8'; g.fillRect(38, 26, 14, 74); g.fillRect(82, 26, 14, 74); pane(g, 10, 34, 27, 40); pane(g, 53, 34, 28, 40); pane(g, 97, 34, 22, 40); g.fillStyle = '#b4b8ba'; g.fillRect(0, 0, 7, 128); g.fillRect(0, 116, 128, 12); },
  // Kibe Hall and the parish house: sandy render, small dark windows in rows
  ochre: (g) => { g.fillStyle = '#c9ae84'; g.fillRect(0, 0, 128, 128); for (let i = 0; i < 500; i++) { g.fillStyle = `hsl(37 ${28 + Math.random() * 14}% ${58 + Math.random() * 14}%)`; g.fillRect(Math.random() * 128, Math.random() * 128, 4, 2); } for (const x of [10, 52, 94]) { g.fillStyle = '#e4d6b8'; g.fillRect(x - 3, 37, 30, 50); pane(g, x, 40, 24, 44); } g.fillStyle = '#b3976c'; g.fillRect(0, 122, 128, 6); },
  // St. Ignatius: rough tan stone, no windows but the slits
  church: (g) => { g.fillStyle = '#c7a985'; g.fillRect(0, 0, 128, 128); for (let i = 0; i < 1500; i++) { g.fillStyle = `hsl(${26 + Math.random() * 10} ${30 + Math.random() * 14}% ${58 + Math.random() * 16}%)`; g.fillRect(Math.random() * 128, Math.random() * 128, 3, 1.6); } },
  // the Kulturheim: painted boards and tall sash windows
  mansion: (g) => { g.fillStyle = '#e9e3d2'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#cfc7b2'; for (let y = 0; y < 128; y += 8) g.fillRect(0, y, 128, 1.5); for (const x of [18, 78]) { g.fillStyle = '#6f5a45'; g.fillRect(x - 4, 26, 40, 76); pane(g, x, 30, 32, 68); g.fillStyle = '#efe9da'; g.fillRect(x + 15, 30, 2.5, 68); g.fillRect(x, 62, 32, 2.5); } },
  office: (g) => { g.fillStyle = '#b9b7b0'; g.fillRect(0, 0, 128, 128); pane(g, 0, 40, 128, 52); g.fillStyle = '#8f8e88'; for (const x of [0, 42, 85]) g.fillRect(x, 40, 4, 52); },
  tan: (g) => { g.fillStyle = '#b79f86'; g.fillRect(0, 0, 128, 128); for (const x of [14, 74]) pane(g, x, 34, 40, 52); g.fillStyle = '#a48b72'; g.fillRect(0, 118, 128, 10); },
  balcony: (g) => { g.fillStyle = '#d8d2c6'; g.fillRect(0, 0, 128, 128); pane(g, 8, 14, 112, 58); g.fillStyle = '#efece4'; g.fillRect(0, 74, 128, 44); g.fillStyle = '#bdb6a8'; g.fillRect(60, 0, 8, 74); },
  timber: (g) => { g.fillStyle = '#6b4a30'; g.fillRect(0, 0, 128, 128); for (let y = 0; y < 128; y += 16) for (let x = 0; x < 128; x += 16) { g.fillStyle = `hsl(31 ${44 + Math.random() * 12}% ${62 + Math.random() * 10}%)`; ((x + y) / 16) % 2 ? g.fillRect(x, y + 4, 16, 8) : g.fillRect(x + 4, y, 8, 16); } },
};


function walls(pts, y0, y1, base = Math.max(0, y0)) {
  let area = 0; pts.forEach(([x, z], i) => { const [a, b] = pts[(i + 1) % pts.length]; area += x * b - a * z; });
  const ring = area > 0 ? pts.slice().reverse() : pts, pos = [], uv = [], nor = [], k = Math.max(1, Math.round((y1 - base) / 3.6)) / (y1 - base); let u = 0;
  ring.forEach(([ax, az], i) => {
    const [bx, bz] = ring[(i + 1) % ring.length], l = Math.hypot(bx - ax, bz - az); if (l < 0.05) return;
    const bays = l < 1.6 ? l / 4 : Math.max(1, Math.round(l / 4)), nx = -(bz - az) / l, nz = (bx - ax) / l, v0 = (y0 - base) * k, v1 = (y1 - base) * k;
    for (const [x, y, z, a, b] of [[ax, y0, az, 0, v0], [bx, y0, bz, bays, v0], [bx, y1, bz, bays, v1], [ax, y0, az, 0, v0], [bx, y1, bz, bays, v1], [ax, y1, az, 0, v1]]) { pos.push(x, y, z); uv.push(u + a, b); nor.push(nx, 0, nz); }
    u += Math.ceil(bays);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}
/** A flat polygon at height y, textured from the aerial photo. */
function cap(pts, y, hole) {
  const v = (p) => p.map(([x, z]) => new THREE.Vector2(x, -z)), s = new THREE.Shape(v(pts)); if (hole) s.holes.push(new THREE.Path(v(hole)));
  const g = new THREE.ShapeGeometry(s).toNonIndexed(), p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, ...aerialUV(p.getX(i), -p.getY(i)));
  g.rotateX(-Math.PI / 2); g.translate(0, y, 0); return g;
}

// ── The ground: one terrain mesh; near the campus it wears a painted street plan
const NEAR = { i0: 66, i1: 161, j0: 26, j1: 174 }; // terrain cells that get the detailed plan
function terrain(cells, uvOf) {
  const pos = [], uv = [], idx = [], id = new Map(), { x, z, step } = TERRAIN;
  const at = (i, j) => { const k = j * TERRAIN.w + i; if (!id.has(k)) { id.set(k, pos.length / 3); pos.push(x + i * step, node(i, j), z + j * step); uv.push(...uvOf(x + i * step, z + j * step)); } return id.get(k); };
  for (let j = 0; j < TERRAIN.h - 1; j++) for (let i = 0; i < TERRAIN.w - 1; i++) if (cells(i, j)) { const a = at(i, j), b = at(i + 1, j), c = at(i, j + 1), d = at(i + 1, j + 1); idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
const PLAN = { x: TERRAIN.x + NEAR.i0 * TERRAIN.step, z: TERRAIN.z + NEAR.j0 * TERRAIN.step, w: (NEAR.i1 - NEAR.i0) * TERRAIN.step, h: (NEAR.j1 - NEAR.j0) * TERRAIN.step };

/** Paint the streets, paving and lawns. Units are metres on the map. */
function paintPlan(g, photo) {
  const k = g.canvas.width / PLAN.w; g.setTransform(k, 0, 0, k, -PLAN.x * k, -PLAN.z * k); g.lineJoin = 'round';
  const path = (p, close) => { g.beginPath(); p.forEach(([x, z], i) => (i ? g.lineTo(x, z) : g.moveTo(x, z))); if (close) g.closePath(); };
  const fill = (p, c) => { path(p, true); g.fillStyle = c; g.fill(); }, line = (p, w, c, cap = 'butt', dash = []) => { path(p); g.strokeStyle = c; g.lineWidth = w; g.lineCap = cap; g.setLineDash(dash); g.stroke(); g.setLineDash([]); };
  g.fillStyle = '#a9a69d'; g.fillRect(PLAN.x, PLAN.z, PLAN.w, PLAN.h);
  if (photo) g.drawImage(photo, AERIAL.x, AERIAL.z, AERIAL.w, AERIAL.h);
  const speck = (p, colors, n, size) => { g.save(); path(p, true); g.clip(); const xs = p.map((a) => a[0]), zs = p.map((a) => a[1]), x0 = Math.min(...xs), z0 = Math.min(...zs), w = Math.max(...xs) - x0, h = Math.max(...zs) - z0; for (let i = 0; i < n; i++) { g.fillStyle = colors[i % colors.length]; g.globalAlpha = 0.35; g.beginPath(); g.arc(x0 + Math.random() * w, z0 + Math.random() * h, size * (0.4 + Math.random()), 0, 7); g.fill(); } g.globalAlpha = 1; g.restore(); };
  const bricks = (p, base, tones, bw, bh, a) => { fill(p, base); g.save(); path(p, true); g.clip(); const xs = p.map((q) => q[0]), zs = p.map((q) => q[1]), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2, R = Math.hypot(Math.max(...xs) - cx, Math.max(...zs) - cz); g.translate(cx, cz); g.rotate(a); let r = 0; for (let y = -R; y < R; y += bh, r++) for (let x = -R - (r % 2) * bw * 0.5; x < R; x += bw) { g.fillStyle = tones[(Math.random() * tones.length) | 0]; g.fillRect(x + 0.03, y + 0.03, bw - 0.06, bh - 0.06); } g.restore(); };

  // the old castle embankment: earth, grass, fallen petals, and the path along the top
  const bank = [[-121, -140], [-101, -136], [-115, -97], [-116, -38], [-81, 50], [-24, 176], [-13, 222], [-50, 222], [-96, 118], [-122, 20], [-136, -20], [-136, -60], [-130, -110]];
  g.globalAlpha = photo ? 0.72 : 1; fill(bank, '#7f8454'); g.globalAlpha = 1; speck(bank, ['#6a7a44', '#93905f', '#8d7a58', '#efc3cf'], 5200, 0.5);
  line([[-100, -136], [-114, -136], [-121, -105], [-125, -79], [-127, -57], [-128, -46], [-126, -35], [-124, -24], [-120, -14], [-109, 10], [-82, 71], [-31, 185], [-20, 210]], 4.4, '#b49a78', 'round');
  line([[-94, 60], [-80, 53], [-72, 50]], 4, '#b49a78', 'round');

  // everything walkable starts as pale city paving
  g.save(); path(WALK[0], true); g.clip(); g.globalAlpha = 1;
  const garden = [[27, 16], [34, 26], [62, 14], [70, 38], [96, 31], [112, 64], [116, 90], [64, 108], [56, 98]];
  const keep = [[-94, 60], [-82, 47], [-116, -30], [-116, -97], [-101, -136], [-100, -220], [160, -220], [160, 220], [-8, 220], [-22, 186]]; // not the embankment
  bricks(keep, '#b7b2a8', ['#cbc6bb', '#c5c0b5', '#d0cbc1', '#bfb9ad'], 1.2, 0.6, 0.41);
  bricks([[-40, -121], [-24, -122], [16, -100], [18, -76], [24, -60], [19, -45], [25, -43], [22, -34], [33, -6], [14, 12], [-6, 4], [-22, -39], [-34, -60]], '#a99f92', ['#d6cdbf', '#cdc3b4', '#c9b9a6', '#ddd5c9'], 0.9, 0.9, 0.41);
  // main street and the terrace in front of Building 1: rose-coloured blocks
  const rose = [[-79, 42], [-72, 55], [-40, 46], [-9, 32], [16, 20], [22, 16], [14, 3], [-2, 2]];
  bricks(rose, '#9d8273', ['#c89f8d', '#bd9382', '#d0ab99', '#b98d7c', '#c7a591'], 0.8, 0.4, 0.41);
  g.restore();
  // carriageways inside and around the campus
  const tar = '#5d5f63';
  line([[96, -17], [89, -18], [30, 5], [19, 9]], 7.4, tar); line([[19, 14], [62, 113], [75, 143], [95, 187]], 7.2, tar); line([[93, 183], [112, 176], [150, 160]], 6.2, tar); line([[-17, 180], [-10, 176], [50, 150], [70, 142]], 6.4, tar);
  for (const s of [-3.4, 3.4]) line([[19 + s, 14 - s * 0.43], [62 + s, 113 - s * 0.43], [75 + s, 143 - s * 0.43], [95 + s, 187 - s * 0.43]], 0.12, '#d9d6cc');
  line([[-14, -67], [-31, -112]], 5.4, '#a48f83');
  ROADS.forEach((r) => line(r.p, r.w + 0.5, '#c9c6bf')); // kerbs
  line([[-72, -198], [-78, -181], [-86, -165]], 15, tar); line([[-68, -206], [-80, -240]], 9, tar); line([[-76, -200], [-86, -212], [-108, -224]], 8, tar);
  ROADS.forEach((r) => line(r.p, r.w, tar));
  fill([[-100, -176], [-62, -160], [-58, -140], [-68, -141], [-92, -146], [-104, -154]], tar);
  for (const r of ROADS.slice(0, 2)) { const side = (o) => r.p.map(([x, z], i) => { const a = r.p[Math.max(0, i - 1)], b = r.p[Math.min(r.p.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [x - ((b[1] - a[1]) / l) * o, z + ((b[0] - a[0]) / l) * o]; }); for (const o of [-1.9, 2.1]) line(side(o), 0.15, '#eceae2', 'butt', [5, 5]); line(side(5.7), 0.15, '#eceae2'); }
  line([[-57, -149], [-24, -134.5], [30, -112], [82, -89], [106, -76.5]], 1.9, '#5f7d3f', 'round'); // the hedge down the middle
  speck([[-84, -178], [100, -100], [100, -60], [-84, -140]], ['#54565a', '#66686c'], 900, 0.7);
  // crossings
  const zebra = (ax, az, bx, bz, w) => { const l = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / l, uz = (bz - az) / l; for (let s = 0.4; s < l - 0.3; s += 1) line([[ax + ux * s - uz * w, az + uz * s + ux * w], [ax + ux * s + uz * w, az + uz * s - ux * w]], 0.5, '#f1efe8'); };
  zebra(-66.5, -170, -72.6, -141, 2.8); zebra(-88.5, -181.6, -72.5, -179, 2.6); zebra(-101, -141, -88.5, -137.5, 2.4); zebra(107.5, -59, 120.5, -80, 2.4); zebra(-79, 50.5, -70, 46.5, 2.4);
  line([[-85.6, -170.6], [-82.6, -158.6]], 0.45, '#f1efe8'); line([[-60.4, -147.4], [-57.4, -135.8]], 0.45, '#f1efe8');
  // the yellow line for the blind from the station gates to the North Gate
  line([[-96, -199.4], [-86.6, -197], [-88.2, -184], [-70, -178.4], [-66, -172]], 0.34, '#e0b437'); line([[-73.5, -139], [-75, -136.4], [-31, -118.4], [56, -84], [98, -61]], 0.34, '#e0b437');
  // green
  const lawn = (p, c = '#86a35a') => { fill(p, c); speck(p, ['#7a9a4e', '#95b067', '#6f8f48'], 700, 0.35); };
  lawn(garden, '#6f8a4a'); speck(garden, ['#5d7a3e', '#8a7a55', '#7e9a58'], 900, 0.7); line([[29, 19], [38, 30], [40, 40], [47, 57], [66, 54], [84, 60], [92, 82]], 2.2, '#b8a585', 'round');
  lawn([[-101, -77], [-68, -77], [-68, -66], [-62, -56], [-88, -47], [-97, -62]]); for (const [x, z] of [[-13, -41], [0, -44], [4.6, -40.4]]) { g.fillStyle = '#c9c2b4'; g.beginPath(); g.arc(x, z, 2.1, 0, 7); g.fill(); g.fillStyle = '#7d9753'; g.beginPath(); g.arc(x, z, 1.8, 0, 7); g.fill(); } lawn([[-62, 29], [-1, 3.4], [0, 6], [-61, 31.8]]);
  // Active Commons: timber deck round a lawn
  bricks([[-20.5, 105.6], [21, 92], [33, 118], [41, 120], [1, 137.2]], '#a9875c', ['#d2ab76', '#c9a16c', '#d9b482'], 4, 0.3, -0.41); lawn([[-9, 108], [17, 98], [26, 116], [2, 126]], '#7fae4c');
  bricks([[41.5, 82.3], [54.7, 112.5], [34.4, 118], [21.5, 91.2]], '#8d8078', ['#a8988c', '#b3a497'], 0.6, 0.6, 0.41);
  // soft contact shadow round every building
  g.save(); g.lineJoin = 'round'; for (const [w, a] of [[3.2, 0.07], [2, 0.09], [1, 0.12]]) for (const b of BUILDINGS) if (!b.air) { path(b.p, true); g.strokeStyle = `rgba(40,34,40,${a})`; g.lineWidth = w; g.stroke(); } g.restore();
}

function groundMeshes(world) {
  const near = (i, j) => i >= NEAR.i0 && i < NEAR.i1 && j >= NEAR.j0 && j < NEAR.j1;
  const blank = canvasTexture(4, 4, (g) => { g.fillStyle = '#a9a69d'; g.fillRect(0, 0, 4, 4); });
  const far = new THREE.MeshStandardMaterial({ map: blank, roughness: 1 }), k = touch ? 5 : 8;
  const plan = canvasTexture(Math.round(PLAN.w * k), Math.round(PLAN.h * k), (g) => paintPlan(g)); plan.anisotropy = 8;
  const grain = canvasTexture(256, 256, (g) => { const d = g.createImageData(256, 256); for (let i = 0; i < d.data.length; i += 4) { const v = 128 + (Math.random() - 0.5) * 90; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; } g.putImageData(d, 0, 0); }); grain.wrapS = grain.wrapT = THREE.RepeatWrapping; grain.colorSpace = THREE.NoColorSpace;
  const mat = new THREE.MeshStandardMaterial({ map: plan, roughness: 0.95 });
  mat.onBeforeCompile = (s) => { s.uniforms.grain = { value: grain }; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D grain;').replace('#include <map_fragment>', `#include <map_fragment>\nvec2 gp = vMapUv * vec2(${PLAN.w.toFixed(1)}, ${PLAN.h.toFixed(1)}); diffuseColor.rgb *= 0.72 + 0.28 * (texture2D(grain, gp * 0.31).g + texture2D(grain, gp * 0.043).g);`); };
  const a = new THREE.Mesh(terrain((i, j) => !near(i, j), aerialUV), far), b = new THREE.Mesh(terrain(near, (x, z) => [(x - PLAN.x) / PLAN.w, 1 - (z - PLAN.z) / PLAN.h]), mat);
  a.receiveShadow = b.receiveShadow = true; world.add(a, b);
  const roofs = new THREE.MeshStandardMaterial({ map: blank, roughness: 0.95 });
  // horizon: the rest of Tokyo is a plain
  const plain = new THREE.Mesh(new THREE.RingGeometry(300, 1500, 40), std('#a7a9a4')); plain.rotation.x = -Math.PI / 2; plain.position.y = -16; world.add(plain);
  const img = new Image();
  img.onload = () => {
    const t = new THREE.Texture(img); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.needsUpdate = true; far.map = roofs.map = t;
    const c = plan.image.getContext('2d'); paintPlan(c, img); plan.needsUpdate = true;
  };
  img.src = AERIAL.url;
  return roofs;
}

/** Building 1's front: arches below, ochre panels between the windows, a raised centre. */
function redBrickFront() {
  const W = 1536, H = 512, m = canvasTexture(W, H, (g) => {
    g.fillStyle = '#8d5138'; g.fillRect(0, 0, W, H); bricks(g, 0, 0, W, H, 14);
    const n = 12, s = W / n;
    [40, 150, 260].forEach((y) => { g.fillStyle = '#b9a688'; g.fillRect(0, y + 82, W, 9); for (let i = 0; i < n; i++) { const end = i < 2 || i >= n - 2; if (end) bricks(g, i * s, y - 4, s, 84, 32); g.fillStyle = '#42291f'; g.fillRect(i * s + 19, y, s - 38, 66); pane(g, i * s + 24, y + 4, s / 2 - 26, 58); pane(g, i * s + s / 2 + 2, y + 4, s / 2 - 26, 58); } });
    for (let i = 0; i < n; i++) { const c = i * s + s / 2; bricks(g, i * s, 384, 18, 66, 36); for (const [r, col] of [[29, '#c9b594'], [23, '#42291f'], [19, '#6f90a4']]) { g.fillStyle = col; g.beginPath(); g.arc(c, 392, r, Math.PI, 0); g.fill(); g.fillRect(c - r, 392, r * 2, 52); } g.fillStyle = '#42291f'; g.fillRect(c - 2, 373, 4, 72); g.fillRect(c - 19, 392, 38, 4); }
    g.fillStyle = '#c4b69c'; g.fillRect(0, 446, W, H - 446); g.fillStyle = '#a99b82'; for (let y = 446; y < H; y += 16) for (let x = (y / 16) % 2 ? 0 : 22; x < W; x += 44) { g.fillRect(x, y, 2, 16); g.fillRect(x, y, 44, 2); }
  });
  return new THREE.Mesh(new THREE.PlaneGeometry(33.5, 16.4), new THREE.MeshStandardMaterial({ map: m, roughness: 0.9 }));
}


const normal = ([ax, az], [bx, bz], out) => { const l = Math.hypot(bx - ax, bz - az); let n = [-(bz - az) / l, (bx - ax) / l]; if (n[0] * out[0] + n[1] * out[1] < 0) n = [-n[0], -n[1]]; return n; };
/** A group standing on the ground whose local +z points along n. */
const facing = (world, [x, z], n, y = 0) => { const o = new THREE.Group(); o.position.set(x, y, z); o.rotation.y = Math.atan2(n[0], n[1]); world.add(o); return o; };

function landmarks(world) {
  const letters = (text, w, h, x, y, z, ry, color = '#2a2f36', style = 'plate') => {
    const k = 1024 / Math.max(w, h), map = canvasTexture(Math.round(w * k), Math.round(h * k), (g, W, H) => { g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = color; if (style === 'vertical') { g.font = `700 ${W * 0.92}px ${JP}`; [...text].forEach((c, i) => g.fillText(c, W / 2, (H * (i + 0.5)) / text.length)); } else { if (style === 'plate') { g.fillStyle = '#f4f5f6'; g.fillRect(0, 0, W, H); } g.fillStyle = color; g.font = `700 ${H * 0.8}px Georgia,"Times New Roman",serif`; g.fillText(text, W / 2, H * 0.54, W); } });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map, transparent: true, alphaTest: 0.35, roughness: 0.6 })); m.position.set(x, y, z); m.rotation.y = ry; world.add(m);
  };
  const onWall = (text, a, b, out, y, w, h, color, style, t = 0.5) => { const n = normal(a, b, out); letters(text, w, h, a[0] + (b[0] - a[0]) * t + n[0] * 0.3, y, a[1] + (b[1] - a[1]) * t + n[1] * 0.3, Math.atan2(n[0], n[1]), color, style); };
  const bits = [];

  // Sophia Tower: its two names, where they are on the real one
  onWall('SOPHIA UNIVERSITY', [25, -84], [25.5, -60], [-1, 0], 37.6, 21, 2.4);
  onWall('SOPHIA TOWER', [25, -84], [74, -63.2], [0, -1], 37.6, 17, 2.1, undefined, undefined, 0.72);
  onWall('SOPHIA TOWER', [19.6, -34.6], [30.5, -8.8], [-1, 0], 19.6, 13, 1.6);
  // Building 7 and its vertical name, facing Yotsuya
  onWall('上智大学', [-30.4, -60.2], [-0.7, -73.2], [0, -1], 41, 3.1, 14, '#22262b', 'vertical', 0.12); onWall('上智大学', [-25.6, -49], [-30.4, -60.2], [-1, 0], 41, 3.1, 14, '#22262b', 'vertical', 0.75);
  onWall('12', [-47.3, -112.7], [-40.1, -114.2], [0, -1], 18.6, 2.6, 2.2, '#2a2f36', 'bare');
  onWall('10', [68.6, 146.6], [72.3, 145], [0, -1], 3.6, 1.7, 1.5, '#2a2f36', 'bare');

  // St. Ignatius: a tan oval hall with slit windows, a dark shallow roof, a glazed porch
  { const o = new THREE.Group(), A = 23.6, B = 17.4, p = []; o.position.set(-68.4, 0, -105.6); o.rotation.y = -Math.atan2(0.955, 0.295); world.add(o);
    for (const [y, k, h] of [[14.7, 1.03, 0.5], [15.7, 0.84, 1.7]]) { const r = new THREE.CylinderGeometry(k * 0.95, k, h, 48); r.scale(A, 1, B); p.push(paint(r, '#4a4c4e', 0, y, 0)); }
    { const r = new THREE.SphereGeometry(1, 32, 8, 0, 7, 0, Math.PI / 2); r.scale(A * 0.76, 1.6, B * 0.74); p.push(paint(r, '#c9ccca', 0, 16.4, 0)); }
    for (let i = 0; i < 12; i++) { const a = (i / 12) * 2 * Math.PI + 0.2, x = Math.cos(a) * A * 1.002, z = Math.sin(a) * B * 1.002, n = Math.atan2(Math.cos(a) / A, Math.sin(a) / B); p.push(box(1.15, 10.5, 0.3, '#38424a', x, 7, z, 0, n), box(0.12, 10.5, 0.4, '#c9ccce', x, 7, z, 0, n)); }
    o.add(solid(p));
    bits.push(cyl(2.7, 2.7, 5.6, '#2f3a42', -84.6, 2.8, -123.6), cyl(3, 3, 0.4, '#4c5358', -84.6, 5.8, -123.6)); }
  // the round Maria Chapel and the needle spire
  bits.push(paint(new THREE.SphereGeometry(8.6, 28, 8, 0, 7, 0, Math.PI / 2).scale(1, 0.28, 1), '#d5d6d2', -61.2, 7, -40.8));
  bits.push(paint(new THREE.ConeGeometry(1.5, 36, 4), '#aeb9c2', -97, 18, -70.2, 0, 0.5), paint(new THREE.ConeGeometry(0.7, 20, 4), '#d6dde2', -96, 10, -69.8, 0, 0.5), box(0.14, 3.2, 0.14, '#e6eaec', -97, 37.4, -70.2), box(1.7, 0.14, 0.14, '#e6eaec', -97, 38, -70.2, 0, 0.5));

  // Building 1: the long red front between its two wings, terrace steps, lantern and founder's bust
  { const a = [-40.6, 46.7], b = [-9.6, 33.4], n = normal(a, b, [0, -1]), o = facing(world, [(a[0] + b[0]) / 2 + n[0] * 0.06, (a[1] + b[1]) / 2 + n[1] * 0.06], n), f = redBrickFront(), p = [];
    f.position.y = 8.3; o.add(f);
    p.push(box(18, 1.7, 0.9, '#a4583c', 0, 17.7, -0.5), box(18.6, 0.3, 1.1, '#c3b093', 0, 18.7, -0.5), box(33.6, 0.35, 0.5, '#c3b093', 0, 16.8, 0.1), cyl(0.5, 0.75, 1.1, '#3b4a48', 0, 18.5, 0.4), cyl(0.05, 0.55, 0.7, '#3b4a48', 0, 19.4, 0.4), cyl(0.7, 0.1, 0.9, '#3b4a48', 0, 17.5, 0.4));
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) p.push(box(13.6 + (s < 0 ? 0 : -1.2), 0.42, 2.9 - i * 0.7, i % 2 ? '#cbbd9f' : '#d9ccb0', s * 9 + (s < 0 ? 0.2 : -0.2), 0.21 + i * 0.42, (2.9 - i * 0.7) / 2));
    p.push(box(3, 0.8, 1.2, '#e4dccb', 0, 0.4, 1), box(0.8, 2.3, 0.8, '#d9cfba', 0, 1.15, 1), pill(0.27, 0.14, '#6b6a5e', 0, 2.5, 1), ball(0.21, '#6b6a5e', 0, 2.95, 1)); o.add(solid(p)); }

  // Buildings 3, 4 and 9: grey frames with big seismic X-braces towards the street and the courtyard
  const braces = (a, b, out, from = 0.4, floors = 2) => { const n = normal(a, b, out), l = Math.hypot(b[0] - a[0], b[1] - a[1]), o = facing(world, [(a[0] + b[0]) / 2 + n[0] * 0.4, (a[1] + b[1]) / 2 + n[1] * 0.4], n), k = Math.max(1, Math.round(l / 8)), w = l / k, p = [], beam = (x0, y0, x1, y1) => p.push(box(Math.hypot(x1 - x0, y1 - y0), 0.42, 0.4, '#b9bab6', (x0 + x1) / 2, (y0 + y1) / 2, 0, 0, 0, Math.atan2(y1 - y0, x1 - x0)));
    for (let i = 0; i < k; i++) for (let f = 0; f < floors; f++) { const x = -l / 2 + i * w, y = from + f * 7.2; beam(x, y, x + w, y + 7.2); beam(x, y + 7.2, x + w, y); beam(x, y, x + w, y); beam(x, y + 7.2, x + w, y + 7.2); p.push(box(0.5, 7.2, 0.45, '#c9cac6', x, y + 3.6, 0), box(0.5, 7.2, 0.45, '#c9cac6', x + w, y + 3.6, 0)); } o.add(solid(p)); };
  braces([28.1, 55.6], [41.5, 82.3], [1, 0], 4.4); braces([41.5, 82.3], [54.7, 112.5], [1, 0], 5); braces([54.7, 112.5], [63.3, 137.3], [1, 0], 4.4); braces([-18.1, 104.4], [20.8, 91], [0, 1], 4.4); braces([0.4, 137.8], [41, 120.2], [0, -1], 4.4);

  // Library porch: tall square pillars before dark glass
  { const d = DOORS.L, o = facing(world, d.at, d.n), p = [box(24, 8.6, 0.3, '#1f272d', 0, 4.1, 0.05), box(27, 1.2, 1.2, '#f1f0ec', 0, 9, 0.4)]; for (const k of [-12.4, -5.6, 5.6, 12.4]) p.push(box(1.7, 9.4, 1.2, '#f6f5f1', k, 3.9, 0.4)); o.add(solid(p)); }

  // the Kulturheim, the old wooden villa in the Jesuits' garden: grey hipped roof and a porch
  { const v = BUILDINGS.find((b) => b.k === 'kultur').p, c = v.reduce((s, q) => [s[0] + q[0] / v.length, s[1] + q[1] / v.length], [0, 0]), e = v.map(([x, z]) => [c[0] + (x - c[0]) * 1.08, c[1] + (z - c[1]) * 1.08]), pos = [];
    e.forEach((a, i) => { const b = e[(i + 1) % e.length], r = 0.12, A = [c[0] + (a[0] - c[0]) * r, c[1] + (a[1] - c[1]) * r], B = [c[0] + (b[0] - c[0]) * r, c[1] + (b[1] - c[1]) * r]; pos.push(a[0], 6.5, a[1], A[0], 10.8, A[1], b[0], 6.5, b[1], b[0], 6.5, b[1], A[0], 10.8, A[1], B[0], 10.8, B[1], A[0], 10.8, A[1], c[0], 11, c[1], B[0], 10.8, B[1]); });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); const m = new THREE.Mesh(g, std('#6d7073', { side: THREE.DoubleSide, flatShading: true })); m.castShadow = true; world.add(m);
    bits.push(box(0.9, 3.4, 0.9, '#9b6b55', c[0] + 2, 11.6, c[1] - 1)); const o = facing(world, [44.2, 44], [-0.94, 0.335]); o.add(solid([box(4.6, 0.3, 2.6, '#6d7073', 0, 3.3, 1.2), box(0.25, 3.2, 0.25, '#efe9da', -2, 1.6, 2.2), box(0.25, 3.2, 0.25, '#efe9da', 2, 1.6, 2.2), box(1.8, 2.5, 0.2, '#5b4032', 0, 1.25, 0.1)])); const s = sign(1.9, 0.55, '#efe9da', [['クルトゥルハイム', 0.42, 0.52, '#40352b']]); s.position.set(0, 3.4, 2.52); o.add(s); }

  // North Gate: the tall concrete colonnade between Building 12 and Sophia Tower
  { const p = [[-30.5, -86.6], [-8.3, -95.6], [6, -90], [10.4, -80]]; p.slice(1).forEach((b, i) => { const a = p[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]), m = box(l + 2, 1.3, 4.6, '#c9c4b9', (a[0] + b[0]) / 2, 7.9, (a[1] + b[1]) / 2, 0, -Math.atan2(b[1] - a[1], b[0] - a[0])); bits.push(m); });
    const n = normal(p[0], p[1], [0, -1]), s = sign(10, 0.95, '#c9c4b9', [['上智大学  SOPHIA UNIVERSITY', 0.62, 0.54, '#33302c']]); s.position.set(-22.4 + n[0] * 2.36, 7.9, -89.9 + n[1] * 2.36); s.rotation.y = Math.atan2(...n); world.add(s); }
  // gate posts with name plates
  for (const [x, z, n, text] of [[-39.4, -114.6, [-0.4, -0.92], '北門  NORTH GATE'], [-25.4, -118.4, [-0.4, -0.92]], [-66.6, 52.6, [-0.92, 0.4], '正門  MAIN GATE'], [-72.4, 38.4, [-0.92, 0.4], '上智大学'], [-15.6, 171.4, [-0.92, 0.4], '南門  SOUTH GATE'], [97.4, -26, [0.92, -0.4], '東門  EAST GATE']]) { const y = ground(x, z); bits.push(box(1.1, 2.6, 1.1, '#a05a44', x, y + 1.1, z, 0, 0.41), box(1.35, 0.22, 1.35, '#e5d9c3', x, y + 2.5, z, 0, 0.41)); if (text) { const s = sign(2.6, 0.62, '#5d1f2c', [[text, 0.44, 0.54]]); s.position.set(x + n[0] * 0.75, y + 1.7, z + n[1] * 0.75); s.rotation.y = Math.atan2(...n); world.add(s); } }

  // The white statue raising a cross at the corner of Building 10
  { const [x, z] = STATUE, y = ground(x, z), c = '#f4f3ee'; bits.push(box(1.3, 0.9, 1.3, '#2b2c30', x, y + 0.45, z), cyl(0.3, 0.52, 1.9, c, x, y + 1.85, z), ball(0.36, c, x, y + 2.75, z), ball(0.23, c, x, y + 3.28, z), pill(0.1, 0.8, c, x - 0.38, y + 3.2, z - 0.1, 0, 0, 0.35), box(0.08, 0.9, 0.08, c, x - 0.6, y + 4, z - 0.1), box(0.45, 0.08, 0.08, c, x - 0.6, y + 4.15, z - 0.1), pill(0.1, 0.6, c, x + 0.34, y + 2.4, z, 0, 0, 0.3)); }

  // Active Commons: pergola, planter and the coloured pebble cushions
  { const o = facing(world, [6, 114], [0.395, 0.919]), p = [box(2.4, 0.8, 11, '#8a6f68', -1, 0.4, -1, 0, 0.5), box(1.8, 0.25, 10.4, '#5f7f45', -1, 0.85, -1, 0, 0.5)]; for (let x = -16; x <= 12; x += 4) p.push(box(0.14, 2.7, 0.14, '#23262a', x, 1.35, -8.6), box(0.14, 2.7, 0.14, '#23262a', x, 1.35, -6), box(0.12, 0.12, 3.4, '#23262a', x, 2.7, -7.3)); for (let k = 0; k < 6; k++) p.push(box(28.6, 0.06, 0.3, k % 2 ? '#7a2f33' : '#23262a', -2, 2.8, -8.6 + k * 0.52)); ['#e2574c', '#f0a23b', '#7cc6a4', '#5b8fd6', '#e9e3d2', '#e88fa8'].forEach((c, i) => p.push(ball(0.62, c, -9 + i * 2.6, 0.12, 5 + Math.sin(i * 2) * 1.6).scale(1, 1, 1))); o.add(solid(p)); }

  world.add(solid(bits));
  // the café under the timber lattice of Building 15
  { const n = normal([101.7, -56.6], [93.6, -43.3], [-1, -0.5]), s = sign(5, 1, '#1f5a41', [['COFFEE  (you are late)', 0.5, 0.54]]); s.position.set(97.6 + n[0] * 0.4, 4.5, -50 + n[1] * 0.4); s.rotation.y = Math.atan2(...n); world.add(s); }
  // the North Gate cherry has a name on the map: Nagai Senbonzakura
  { const o = facing(world, [-45.6, -119.8], [-0.4, -0.92], ground(-45.6, -119.8)); o.add(solid([box(0.08, 0.9, 0.08, '#6b5141', 0, 0.45, -0.05)])); const s = sign(1.5, 0.45, '#f4f0e2', [['永井千本桜', 0.6, 0.54, '#7a3f50']]); s.position.set(0, 1.1, 0); o.add(s); }
  { const o = facing(world, [-32.3, -96.6], [0.927, -0.375]), s = sign(3.6, 1.1, '#f6f6f2', [['7-ONIGIRI', 0.36, 0.36, '#1d6b3a'], ['B1F  ↓  open 8:00', 0.26, 0.76, '#c0392b']]); s.position.set(0, 3.4, 0.4); o.add(s); }
}

/** Follow a polyline: [x, z, heading] at distance s, or null past its ends. */
export function along(path, s) {
  if (s < 0) return null;
  for (let i = 1; i < path.length; i++) { const [ax, az] = path[i - 1], [bx, bz] = path[i], l = Math.hypot(bx - ax, bz - az); if (s <= l) return [ax + ((bx - ax) * s) / l, az + ((bz - az) * s) / l, Math.atan2(bx - ax, bz - az)]; s -= l; }
  return null;
}

/** Yotsuya: the Kojimachi entrance up on the street, the JR line down in the moat,
 *  the Marunouchi line on its viaduct above it, and the Sanadabori sports ground. */
function yotsuya(world) {
  const st = facing(world, STATION.at, STATION.n, -0.98); // local +z faces the plaza
  const add = (m, x, y, z, ry = 0) => { m.position.set(x, y, z); m.rotation.y = ry; st.add(m); return m; };
  const stone = '#aaa9a3', dark = '#3a3d40', b = [];
  for (const s of [-1, 1]) { b.push(box(3.6, 7.6, 17, stone, s * 11.4, 3.8, -8.5), box(0.7, 4.4, 0.9, dark, s * 9.4, 2.2, -0.1), box(3, 2.1, 1.2, '#5f8a45', s * 11.4, 1.05, 0.9), box(3.2, 0.5, 1.4, '#8d8a82', s * 11.4, 0.25, 0.9)); for (let i = 0; i < 6; i++) b.push(ball(0.28, i % 2 ? '#e0a33b' : '#c9552f', s * 11.4 - 1.2 + i * 0.48, 1.5 + (i % 3) * 0.35, 1.45)); }
  b.push(box(26.4, 3.3, 0.9, stone, 0, 5.95, 0), box(26.8, 0.35, 1.3, '#7d7d79', 0, 7.7, 0), box(19.2, 0.2, 17, '#c08a56', 0, 4.4, -8.5), box(19.2, 0.06, 17, '#c9ad86', 0, 0.02, -8.5), box(19.2, 3.2, 0.5, stone, 0, 6, -17));
  for (let x = -12; x <= 12; x += 2) b.push(box(0.07, 3.3, 0.95, '#8a8a85', x, 5.95, 0));
  for (let z = -2; z > -16; z -= 3) b.push(box(19, 0.28, 0.4, '#a87443', 0, 4.25, z));
  // the pale green barrel roof with its strip of café windows
  const vault = new THREE.CylinderGeometry(8.5, 8.5, 26.2, 28, 1, false, 0, Math.PI); vault.rotateZ(Math.PI / 2); vault.scale(1, 0.66, 1); b.push(paint(vault, '#b9cdbd', 0, 7.7, -8.5));
  for (let x = -12; x <= 12; x += 3) { const rib = new THREE.CylinderGeometry(8.56, 8.56, 0.1, 28, 1, false, 0, Math.PI); rib.rotateZ(Math.PI / 2); rib.scale(1, 0.66, 1); b.push(paint(rib, '#9fb8a6', x, 7.7, -8.5)); }
  b.push(box(15.6, 2.1, 3.4, '#a9beae', 0, 9, -1.7), box(15, 1.6, 3.4, '#20262b', 0, 9, -1.6), box(0.4, 1.7, 3.5, '#a9beae', 0, 9, -1.6));
  // ticket gates, ticket machines, a kiosk and the yellow tactile strip
  for (let x = -5; x <= 5; x += 2) b.push(box(0.34, 1.05, 2, '#4a5054', x, 0.52, -10.6), box(0.36, 0.12, 2.02, '#4fae5b', x, 1.08, -10.6), box(0.3, 0.05, 0.4, '#58b7e8', x, 1.16, -9.8));
  b.push(box(0.4, 0.05, 25, '#e3b72f', 0, 0.06, 1), box(4, 0.05, 0.4, '#e3b72f', 0, 0.06, 13));
  for (let i = 0; i < 4; i++) b.push(box(0.5, 1.7, 1.1, i % 2 ? '#dfe5e8' : '#7fa8c9', 9.3, 0.95, -3 - i * 1.4), box(0.1, 0.5, 0.7, '#1f3340', 9.02, 1.3, -3 - i * 1.4));
  b.push(box(0.8, 1, 5, '#e9e2d2', -9.2, 0.5, -5), box(0.7, 1.9, 5, '#cfe5da', -9.4, 2.2, -5), box(18.6, 1.1, 0.12, '#9aa1a5', 0, 0.55, -17.3));
  for (let i = 0; i < 7; i++) b.push(ball(0.13, i % 2 ? '#fff' : '#d98a4b', -8.95, 1.12, -3 - i * 0.65));
  st.add(solid(b));
  add(sign(7.5, 1.7, stone, [['四ッ谷駅', 0.56, 0.4, '#25282b'], ['YOTSUYA STATION', 0.2, 0.84, '#25282b']]), 1.5, 5.95, 0.5);
  for (const x of [-3.8, 3.8]) add(sign(6.4, 0.42, '#8f1f2b', [['COFFEE YOU HAVE NO TIME FOR', 0.72, 0.55]]), x, 9.62, 0.13);
  add(sign(6, 0.8, '#2f8f4e', [['改札口  Tickets  /  back to bed', 0.44, 0.54]]), 0, 3.7, -9.4);
  add(sign(6, 0.8, '#f3c623', [['麹町口  Kojimachi Exit  /  Sophia Univ.', 0.4, 0.54, '#222']]), 0, 3.75, -3, Math.PI);
  add(sign(3.4, 1.9, '#fbfbf8', [['路線図', 0.2, 0.2, '#222'], ['home  ●━━●  Yotsuya', 0.13, 0.5, '#e8762c'], ['(40 min + 5 min + 5 min + 5 min)', 0.09, 0.78, '#555']]), 9.35, 3, -5.2, -Math.PI / 2);
  add(sign(4, 0.6, '#1d6b3a', [['ONIGIRI  おにぎり', 0.62, 0.54]]), -9, 3.45, -5, Math.PI / 2);
  // the bridge that carries Shinjuku-dori over the tracks
  const deck = new THREE.Mesh(cap(BRIDGE, -0.92), std('#616368')); deck.receiveShadow = true; world.add(deck, new THREE.Mesh(walls(BRIDGE, -3.2, -0.92, -3.2), std('#8d8b84', { side: THREE.DoubleSide })));
  const f = [], bar = (ax, az, bx, bz, y, w, h, c, o = 0) => { const l = Math.hypot(bx - ax, bz - az), n = [-(bz - az) / l, (bx - ax) / l]; f.push(box(w, h, l, c, (ax + bx) / 2 + n[0] * o, y, (az + bz) / 2 + n[1] * o, 0, Math.atan2(bx - ax, bz - az))); };
  bar(-118, -143.5, -160, -151, -0.35, 0.5, 1.1, '#b5aa96'); bar(-160, -151, -205, -158, -0.35, 0.5, 1.1, '#b5aa96'); bar(-106, -183.4, -205, -201, -0.35, 0.5, 1.1, '#b5aa96');
  // road markings that lie on the bridge: the third crossing and the lanes
  for (let k = 0.5; k < 31; k++) { const x = -105.4 - (4.6 * k) / 31.8, z = -177.5 + (31.5 * k) / 31.8; f.push(box(5.2, 0.05, 0.5, '#f1efe8', x, ground(x, z) + 0.015, z, 0, -0.145)); }
  for (const r of ROADS.slice(0, 2)) for (const o of [-1.9, 2.1]) for (let q = 0; q < 900; q += 10) { const at = along(r.p, q); if (!at) break; const x = at[0] - Math.cos(at[2]) * o, z = at[1] + Math.sin(at[2]) * o; if (x < -113 && x > -205) f.push(box(0.15, 0.05, 5, '#eceae2', x, -0.9, z, 0, at[2])); }
  // JR: ballast, platforms with green roofs, catenary masts
  for (const path of RAILS.jr) path.slice(1).forEach((q, i) => { bar(...path[i], ...q, -12.62, 3.4, 0.3, '#8a7f74'); for (const o of [-0.55, 0.55]) bar(...path[i], ...q, -12.4, 0.09, 0.14, '#6d5f55', o); });
  for (const p of [[[-157, -88], [-143, -142]], [[-143, -88], [-131, -138]]]) { bar(...p[0], ...p[1], -12.1, 5.4, 1.1, '#b8b3a8'); bar(...p[0], ...p[1], -8.4, 6.6, 0.3, '#6c8a78'); bar(...p[0], ...p[1], -11.5, 0.3, 0.05, '#e3b72f', 2.3); for (let k = 0.08; k < 1; k += 0.14) { const x = p[0][0] + (p[1][0] - p[0][0]) * k, z = p[0][1] + (p[1][1] - p[0][1]) * k; f.push(cyl(0.14, 0.14, 3.2, '#6f7a74', x, -10, z)); } }
  const name = sign(3.6, 1.3, '#fbfbf8', [['四ツ谷', 0.42, 0.3, '#222'], ['Yotsuya', 0.2, 0.62, '#222']], '#e8762c'); name.position.set(-134.6, -9.6, -108); name.rotation.y = 1.35; world.add(name);
  // the Marunouchi viaduct and its two long platforms
  { const v = [[-187, -78], [-184, -40], [-181, 0], [-180.5, 60], [-180, 115]]; v.slice(1).forEach((q, i) => bar(...v[i], ...q, -7.4, 9.4, 0.9, '#8d8c86')); for (let z = -70; z < 112; z += 12) f.push(box(7, 5, 1.4, '#9c9b94', -182.5, -10.2, z));
    for (const p of [[[-175.5, -78], [-172, -20], [-173, 47]], [[-193, -78], [-188.5, -20], [-188.5, 63]]]) p.slice(1).forEach((q, i) => { bar(...p[i], ...q, -6.2, 5.6, 1, '#a7a69f'); bar(...p[i], ...q, -1.3, 7.4, 0.35, '#4f6d8e'); bar(...p[i], ...q, -4.9, 0.12, 1.2, '#7fa6a0', p[0][0] > -180 ? -2.7 : 2.7); }); for (let z = -72; z < 46; z += 8) f.push(box(0.25, 4.2, 0.25, '#34434f', -171.4, -3.6, z)); }
  { const s = sign(17, 2, '#fbfbf8', [['丸ノ内線  四ツ谷  Yotsuya', 0.5, 0.4, '#222']], '#d7263d'); s.position.set(-168.9, -2.7, 6); s.rotation.y = Math.PI / 2; world.add(s); }
  // Sanadabori: goals and green nets on the sand
  const net = [], fence = (p, h, y) => p.slice(1).forEach(([bx, bz], i) => { const [ax, az] = p[i], l = Math.hypot(bx - ax, bz - az), n = Math.round(l / 7), g = new THREE.PlaneGeometry(l, h); g.rotateY(-Math.atan2(bz - az, bx - ax)); g.translate((ax + bx) / 2, y + h / 2, (az + bz) / 2); net.push(g); for (let k = 0; k <= n; k++) f.push(cyl(0.06, 0.06, h, '#4d7a63', ax + ((bx - ax) * k) / n, y + h / 2, az + ((bz - az) * k) / n)); });
  fence([[-126, 34], [-108, 80], [-94, 106], [-62, 182], [-52, 212]], 6, -12.8); fence([[-162, 60], [-152, 102], [-108, 80]], 4, -12.8);
  for (const [x, z] of [[-128, 112], [-96, 186]]) for (const k of [-1, 1]) f.push(cyl(0.06, 0.06, 2.4, '#fff', x + k * 3.4, -11.6, z), box(k > 0 ? 6.8 : 0.01, 0.12, 0.12, '#fff', x, -10.4, z));
  world.add(solid(f), new THREE.Mesh(mergeGeometries(net), new THREE.MeshStandardMaterial({ color: '#1f8f6c', transparent: true, opacity: 0.3, side: THREE.DoubleSide, depthWrite: false })));

  // trains: single carriages that follow the real curves
  const cars = [], rake = (path, n, y, v, gap, stripe, body, seat) => { const geo = solid([box(2.8, 2.9, 18.8, body, 0, 0, 0), box(2.86, 0.4, 18.8, stripe, 0, seat, 0), box(2.86, 0.85, 17, '#2d3a44', 0, 0.45, 0), box(2.2, 0.3, 14, '#8f9496', 0, 1.55, 0)]); for (let i = 0; i < n; i++) { const m = i ? new THREE.Mesh(geo.geometry, geo.material) : geo; world.add(m); cars.push({ m, path, y, v, gap, lag: i * 19.5 }); } };
  rake(RAILS.jr[0].slice().reverse(), 8, -10.7, 17, 620, '#f2cf1d', '#d8dadb', -0.6); rake(RAILS.jr[1], 8, -10.7, 21, 700, '#e8762c', '#d8dadb', -0.6);
  rake(RAILS.metro[0], 6, -5.3, 13, 460, '#f6f4ef', '#d7263d', -0.55); rake(RAILS.metro[1], 6, -5.3, 13, 520, '#f6f4ef', '#d7263d', -0.55);
  return (t) => { for (const c of cars) { const at = along(c.path, ((t * c.v + 150) % c.gap) - c.lag); c.m.visible = !!at; if (at) { c.m.position.set(at[0], c.y, at[1]); c.m.rotation.y = at[2]; } } };
}

export function buildWorld(scene) {
  const world = new THREE.Group(); scene.add(world);
  const roofMat = groundMeshes(world);

  // buildings, one mesh per wall material; the roofs come from the aerial photo
  const by = {}, roofs = [], tinted = {}, soffit = [];
  for (const b of BUILDINGS) {
    const y0 = b.lift ?? -6; (by[b.m] ??= []).push(walls(b.p, y0, b.h, b.lift ?? 0)); if (b.hole) by[b.m].push(walls(b.hole.slice().reverse(), y0, b.h, 0));
    if (b.roof) (tinted[b.roof] ??= []).push(cap(b.p, b.h, b.hole)); else if (!b.k || b.k === 'gym') roofs.push(cap(b.p, b.h, b.hole));
    if (b.air && b.lift < 6) soffit.push(cap(b.p, b.lift));
  }
  const pickBay = (h, n) => (h > 42 ? ['glass', 'office', 'white', 'office'] : h > 16 ? ['beige', 'office', 'white', 'tan', 'balcony', 'tile'] : ['tan', 'white', 'beige', 'balcony'])[n % (h > 42 ? 4 : h > 16 ? 6 : 4)];
  CITY.forEach((c, n) => { const p = []; for (let i = 2; i < c.length; i += 2) p.push([c[i], c[i + 1]]); (by[pickBay(c[0] - c[1], n * 7 + p.length)] ??= []).push(walls(p, c[1] - 4, c[0], c[1])); roofs.push(cap(p, c[0])); });
  for (const m in by) {
    const map = canvasTexture(128, 128, BAY[m] ?? BAY.ochre); map.wrapS = map.wrapT = THREE.RepeatWrapping;
    const mesh = new THREE.Mesh(mergeGeometries(by[m]), new THREE.MeshStandardMaterial({ map, roughness: m === 'glass' || m === 'fins' ? 0.45 : 0.88 }));
    mesh.castShadow = mesh.receiveShadow = true; world.add(mesh);
  }
  const top = new THREE.Mesh(mergeGeometries(roofs), roofMat); top.castShadow = true; world.add(top);
  for (const c in tinted) world.add(new THREE.Mesh(mergeGeometries(tinted[c]), std(c)));
  world.add(new THREE.Mesh(mergeGeometries(soffit), std('#d9d5cb', { side: THREE.BackSide })));

  landmarks(world);

  // railings where the walkable area ends in the open: white pipe along streets, wood on the embankment
  const bits = [];
  for (const [ax, az, bx, bz] of RAILINGS) {
    const l = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(l / 2.5)), h = Math.atan2(bx - ax, bz - az);
    for (let k = 0; k < n; k++) { const x0 = ax + ((bx - ax) * k) / n, z0 = az + ((bz - az) * k) / n, x1 = ax + ((bx - ax) * (k + 1)) / n, z1 = az + ((bz - az) * (k + 1)) / n, y0 = ground(x0, z0), y1 = ground(x1, z1), wood = y0 > 1.4 || y1 > 1.4, c = wood ? '#7b5f45' : '#e4e3dc', p = Math.atan2(y0 - y1, l / n);
      bits.push(box(0.09, 0.95, 0.09, c, x0, y0 + 0.45, z0, 0, h)); for (const y of [0.45, 0.88]) bits.push(box(0.06, 0.07, l / n / Math.cos(p), c, (x0 + x1) / 2, (y0 + y1) / 2 + y, (z0 + z1) / 2, p, h)); }
  }
  // street lamps: the old-fashioned lanterns of Yotsuya and plain ones on campus
  for (const [x, z] of [[-70, -133.6], [-46, -121], [-18, -110.6], [10, -99], [38, -88], [66, -77], [90, -67], [-79, -186], [-64, -178], [-103, -112], [-103.5, -72], [-101, -20], [-85, 14], [-60, 70], [-38, 118], [-20, 156]]) { const y = ground(x, z); bits.push(cyl(0.07, 0.11, 5.4, '#33413d', x, y + 2.7, z), cyl(0.3, 0.17, 0.6, '#fff6da', x, y + 5.7, z), paint(new THREE.ConeGeometry(0.38, 0.35, 8), '#33413d', x, y + 6.2, z)); }
  for (const [x, z] of [[28, 47], [39, 74], [51, 101], [64, 131], [79, 166], [-50, 36], [-22, 24.6], [8, 10.4], [-6, -96], [6, -52]]) { const y = ground(x, z); bits.push(cyl(0.06, 0.09, 4.6, '#6f7674', x, y + 2.3, z), cyl(0.42, 0.3, 0.12, '#f4f1e6', x, y + 4.6, z)); }
  // traffic lights at the Yotsuya crossing
  for (const [x, z, h] of [[-63.4, -171.2, 0.2], [-76.6, -139.4, Math.PI + 0.2]]) { const y = ground(x, z); bits.push(cyl(0.08, 0.1, 5.6, '#8b8f90', x, y + 2.8, z), box(1.3, 0.45, 0.25, '#4a5054', x, y + 5.4, z, 0, h), box(0.34, 0.75, 0.25, '#4a5054', x, y + 2.7, z, 0, h)); }
  world.add(solid(bits));
  const lamp = (color, list) => { const m = new THREE.MeshBasicMaterial({ color }), o = new THREE.Group(); for (const [x, y, z] of list) { const s = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), m); s.position.set(x, y, z); o.add(s); } world.add(o); return o; };
  const red = lamp('#ff4336', [[-63.4, 2.35, -171], [-63.4, 2.35, -171.4], [-76.6, 2.55, -139.2], [-76.6, 2.55, -139.6]]), green = lamp('#3ef0b0', [[-63.4, 2, -171], [-63.4, 2, -171.4], [-76.6, 2.2, -139.2], [-76.6, 2.2, -139.6]]);

  const trains = yotsuya(world);

  // doors: a dark entrance, a canopy and the red number disc from the campus map
  const doors = {};
  for (const [id, d] of Object.entries(DOORS)) {
    const y = ground(d.at[0] + d.n[0], d.at[1] + d.n[1]), o = facing(world, [d.at[0] + d.n[0] * 0.12, d.at[1] + d.n[1] * 0.12], d.n, y);
    o.add(solid([box(4.6, 3.3, 0.2, '#d9d4c8', 0, 1.65, 0), box(3.8, 2.9, 0.3, '#2b3a42', 0, 1.45, 0), box(0.08, 2.9, 0.34, '#d9d4c8', 0, 1.45, 0), box(5.4, 0.25, 2, '#6d6a64', 0, 3.4, 0.9)], false));
    const low = ['7', '9'].includes(id), disc = new THREE.Mesh(new THREE.CircleGeometry(low ? 0.8 : 1.25, 32), new THREE.MeshStandardMaterial({ map: canvasTexture(128, 128, (g) => { g.fillStyle = '#a3203a'; g.fillRect(0, 0, 128, 128); g.strokeStyle = '#fff'; g.lineWidth = 7; g.beginPath(); g.arc(64, 64, 57, 0, 7); g.stroke(); g.fillStyle = '#fff'; g.font = '700 66px Helvetica,Arial,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(id, 64, 69); }), side: THREE.DoubleSide }));
    disc.position.set(0, low ? 3.9 : 5.1, low ? 2 : 0.6); o.add(disc);
    doors[id] = { x: d.at[0] + d.n[0] * 0.9, z: d.at[1] + d.n[1] * 0.9, floors: d.floors };
  }
  // the door that is not on the map
  { const [x, z] = spot(FIVE), d = new THREE.Group(); d.position.set(x, ground(x, z), z);
    d.add(solid([box(1.7, 2.7, 0.25, '#5b4032', 0, 1.35, 0), box(1.3, 2.35, 0.3, '#a3203a', 0, 1.2, 0), ball(0.07, '#e2b64c', 0.48, 1.15, 0.2), ball(0.07, '#e2b64c', 0.48, 1.15, -0.2)]));
    const n = sign(0.7, 0.7, '#a3203a', [['5', 0.8, 0.55]]); n.position.set(0, 1.9, 0.17); d.add(n); const n2 = n.clone(); n2.position.z = -0.17; n2.rotation.y = Math.PI; d.add(n2);
    d.rotation.y = -1.1; world.add(d); }

  forest(world);

  // petals drifting around the camera
  const N = 260, pp = new Float32Array(N * 3); for (let i = 0; i < N * 3; i++) pp[i] = Math.random() * 40;
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pp, 3));
  const petals = new THREE.Points(pg, new THREE.PointsMaterial({ color: '#ffc9d8', size: 0.13 })); petals.frustumCulled = false; world.add(petals);

  return {
    world, doors,
    update(dt, t, cam, walk) {
      trains(t); red.visible = !walk; green.visible = walk;
      for (let i = 0; i < N; i++) { const k = i * 3; pp[k] += Math.sin(t + i) * dt * 0.7 + dt * 0.8; pp[k + 1] -= dt * (0.7 + (i % 5) * 0.12); for (const [o, c0, s] of [[0, cam.x - 20, 40], [1, cam.y - 4, 14], [2, cam.z - 20, 40]]) pp[k + o] = c0 + ((((pp[k + o] - c0) % s) + s) % s); }
      pg.attributes.position.needsUpdate = true;
    },
  };
}

/** Trees where the aerial photo has trees. Cherries line the embankment and Sophia-dori. */
function forest(world) {
  const rnd = (i, k) => { const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return s - Math.floor(s); };
  const cherry = ([x, z]) => { const p = [[-114, -138], [-117, -97], [-118, -38], [-91, 36], [-30, 174], [-16, 215]]; return p.slice(1).some(([bx, bz], i) => { const [ax, az] = p[i], dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz))); return Math.hypot(x - ax - dx * t, z - az - dz * t) < 15; }) || (x < -20 && z < -98 && x > -60); };
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), c = new THREE.Color(), v = new THREE.Vector3(), s = new THREE.Vector3(), leaf = new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true }), bark = std('#5d4a3c');
  const close = TREES.filter(([x, z]) => x > -140 && x < 150 && z > -215 && z < 215), rest = TREES.filter((a) => !close.includes(a));
  const cells = {}; for (const a of close) (cells[`${Math.floor(a[0] / 50)},${Math.floor(a[1] / 50)}`] ??= []).push(a); // so that whole blocks behind the camera can be skipped
  for (const [list, blobs, detail] of [...Object.values(cells).map((l) => [l, touch ? 4 : 5, 1]), [rest, 3, 0]]) {
    const inst = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, detail), leaf, list.length * blobs), trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.12, 0.22, 1, 7, 1, true), bark, list.length);
    list.forEach((at, i) => {
      const [x, z] = at, y = ground(x, z), pink = (x === -47 && z === -118) || (cherry(at) && rnd(i, 9) < 0.82), garden = x > 28 && x < 118 && z > 15 && z < 108, big = (garden ? 1.45 : pink ? 1.1 : 1.15) * (0.8 + rnd(i, 1) * 0.45), h = (pink ? 2.9 : 3.8) * big;
      trunk.setMatrixAt(i, m.compose(v.set(x, y + h / 2, z), q, s.set(big, h, big)));
      for (let k = 0; k < blobs; k++) { const a = k * 1.57 + rnd(i, 2) * 6, o = k ? 1.75 * big : 0, r = (k ? 1.55 + rnd(i, k + 3) * 0.6 : 2) * big; inst.setMatrixAt(i * blobs + k, m.compose(v.set(x + Math.cos(a) * o, y + h + (k ? rnd(i, k) * 1.4 : 1.7) * big, z + Math.sin(a) * o), q, s.set(r, r * (pink ? 0.72 : 0.86), r))); inst.setColorAt(i * blobs + k, pink ? c.setHSL(0.94 + rnd(i, k + 5) * 0.02, 0.8, 0.8 + rnd(i, k + 8) * 0.07) : c.setHSL(0.24 + rnd(i, k + 5) * 0.05, 0.34, 0.33 + rnd(i, k + 8) * 0.09)); }
    });
    inst.castShadow = trunk.castShadow = detail > 0; world.add(inst, trunk);
  }
  // the two tall dawn redwoods in front of St. Ignatius, and the dark cedar beside them
  const p = []; for (const [x, z, h, r, col] of [[-79.6, -130.6, 17, 1.9, '#6f9a45'], [-89.4, -127.4, 15.5, 1.8, '#79a24c'], [-94.5, -118, 12, 3, '#3f5f3c']]) { const y = ground(x, z); p.push(cyl(0.16, 0.3, 3, '#6b5141', x, y + 1.5, z)); for (let k = 0; k < 6; k++) p.push(paint(new THREE.ConeGeometry(r * (1 - k * 0.14), h * 0.28, 9), col, x, y + 2.8 + (k * h * 0.78) / 6 + h * 0.06, z, 0, k)); }
  // clipped bushes along the church wall
  for (let i = 0; i < 16; i++) { const x = -60 + i * 3.1, z = -126.6 + i * 1.22 + Math.sin(i) * 0.4; if (x < -48 || x > -20) p.push(ball(0.8 + (i % 3) * 0.12, i % 2 ? '#5f7f3f' : '#6d8d49', x, ground(x, z) + 0.5, z)); }
  world.add(solid(p));
}

// ── Interiors ───────────────────────────────────────────────────────────────
// Both live far away from the campus so they never overlap it.
export const LOBBY = { x: 0, z: 2000 }, HALL = { x: 0, z: 3000 };
const shell = (g, w, l, wall, floor) => g.add(solid([box(w, 0.1, l, floor, 0, -0.05, 0), box(w, 0.1, l, '#f2f0ea', 0, 3.25, 0), box(0.2, 3.3, l, wall, -w / 2 - 0.1, 1.6, 0), box(0.2, 3.3, l, wall, w / 2 + 0.1, 1.6, 0), box(w, 3.3, 0.2, wall, 0, 1.6, -l / 2 - 0.1), box(w, 3.3, 0.2, wall, 0, 1.6, l / 2 + 0.1)], false));
const wallSegs = ({ x, z }, w, l) => [[x - w / 2, z - l / 2, x + w / 2, z - l / 2], [x + w / 2, z - l / 2, x + w / 2, z + l / 2], [x + w / 2, z + l / 2, x - w / 2, z + l / 2], [x - w / 2, z + l / 2, x - w / 2, z - l / 2]];

export function buildLobby(scene) {
  const g = new THREE.Group(); g.position.set(LOBBY.x, 0, LOBBY.z); g.visible = false; scene.add(g);
  shell(g, 12, 16, '#e9e3d6', '#b9ab98');
  g.add(solid([box(3, 2.6, 0.2, '#8d9498', 3, 1.3, 7.95), box(0.06, 2.6, 0.24, '#4d5357', 3, 1.3, 7.93), box(3.2, 2.7, 0.2, '#3b3f42', -3, 1.35, 7.95), ...[0, 1, 2, 3, 4, 5].map((i) => box(3, 0.2, 0.4, '#cbbfa9', -3, 0.1 + i * 0.2, 5.9 + i * 0.36)), box(3, 1, 0.5, '#7a5a44', -4.4, 0.5, -3)], false));
  const s1 = sign(2.8, 0.7, '#a3203a', [['STAIRS  階段', 0.5, 0.36], ['fast, terrible', 0.26, 0.78]]), s2 = sign(2.8, 0.7, '#33466b', [['ELEVATOR  エレベーター', 0.4, 0.36], ['maybe', 0.26, 0.78]]);
  s1.position.set(-3, 2.95, 7.8); s2.position.set(3, 2.95, 7.8); s1.rotation.y = s2.rotation.y = Math.PI; g.add(s1, s2);
  return { group: g, segs: wallSegs(LOBBY, 12, 16), stairs: { x: -3, z: LOBBY.z + 6.1 }, lift: { x: 3, z: LOBBY.z + 7 } };
}

const ROOMS = 20, LEN = 66, WID = 5;
/** A corridor with twenty numbered doors; you arrive in the middle. */
export function buildHall(scene, id, floor, target) {
  const g = new THREE.Group(); g.position.set(HALL.x, 0, HALL.z); scene.add(g);
  shell(g, WID, LEN, '#ece6da', '#c4b7a2');
  const parts = [], doors = [];
  for (let i = 0; i < ROOMS; i++) {
    const right = i % 2, z = -LEN / 2 + 4 + Math.floor(i / 2) * 6.4, x = right ? WID / 2 : -WID / 2, n = floor * 100 + i + 1, name = `${id}-${n}`;
    parts.push(box(0.1, 2.3, 1.3, '#8a5b3d', x, 1.15, z), box(0.14, 0.5, 0.18, '#cfe0e6', x, 1.6, z + 0.35), box(0.2, 0.05, 0.14, '#ddd', x, 1.05, z - 0.45));
    const s = sign(1.15, 0.42, '#fbfaf5', [[name, 0.74, 0.55, '#5d1f2c']]); s.position.set(x + (right ? -0.09 : 0.09), 2.65, z); s.rotation.y = right ? -Math.PI / 2 : Math.PI / 2; g.add(s);
    doors.push({ x: HALL.x + (right ? 2.1 : -2.1), z: HALL.z + z, name, right: name === target, shut: false });
  }
  for (let z = -LEN / 2 + 5; z < LEN / 2; z += 8) parts.push(box(1.4, 0.05, 0.4, '#fffdf2', 0, 3.17, z));
  g.add(solid(parts, false));
  for (const [z, ry] of [[4, Math.PI], [-4, 0]]) { // readable while walking away from the middle
    const lo = `${floor * 100 + 1}-${floor * 100 + 10}`, hi = `${floor * 100 + 11}-${floor * 100 + 20}`;
    const s = sign(2.6, 0.55, '#a3203a', [[z > 0 ? `${hi}  this way` : `${lo}  this way`, 0.55, 0.55]]); s.position.set(0, 2.78, z); s.rotation.y = ry; g.add(s);
  }
  return { group: g, doors, segs: wallSegs(HALL, WID, LEN) };
}
