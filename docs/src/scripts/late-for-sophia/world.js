// Builds the scenery: ground, buildings, church, station, trees, and the two interiors.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { P, S, BUILDINGS, CHURCH, DOORS, FENCES, BOUNDS, ROADS, MAIN_STREET, FIVE, SPIRE, STATUE, FIELD, spot } from './campus.js';
import { box, cyl, ball, pill, paint, solid, sign, canvasTexture, JP } from './shapes.js';

const flat = (pts, y, mat) => {
  const s = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)));
  const m = new THREE.Mesh(new THREE.ShapeGeometry(s), mat); m.rotation.x = -Math.PI / 2; m.position.y = y; m.receiveShadow = true;
  return m;
};
const std = (color, extra) => new THREE.MeshStandardMaterial({ color, roughness: 0.92, ...extra });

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
  timber: (g) => { g.fillStyle = '#6b4a30'; g.fillRect(0, 0, 128, 128); for (let y = 0; y < 128; y += 16) for (let x = 0; x < 128; x += 16) { g.fillStyle = `hsl(31 ${44 + Math.random() * 12}% ${62 + Math.random() * 10}%)`; ((x + y) / 16) % 2 ? g.fillRect(x, y + 4, 16, 8) : g.fillRect(x + 4, y, 8, 16); } },
};

function walls(pts, y0, y1) {
  let area = 0; pts.forEach(([x, z], i) => { const [a, b] = pts[(i + 1) % pts.length]; area += x * b - a * z; });
  const ring = area > 0 ? pts.slice().reverse() : pts, pos = [], uv = [], nor = []; let u = 0;
  ring.forEach(([ax, az], i) => {
    const [bx, bz] = ring[(i + 1) % ring.length], l = Math.hypot(bx - ax, bz - az), bays = Math.max(1, Math.round(l / 4)), nx = -(bz - az) / l, nz = (bx - ax) / l;
    const v0 = 0, v1 = Math.max(1, Math.round((y1 - y0) / 3.6));
    for (const [x, y, z, a, b] of [[ax, y0, az, 0, v0], [bx, y0, bz, bays, v0], [bx, y1, bz, bays, v1], [ax, y0, az, 0, v0], [bx, y1, bz, bays, v1], [ax, y1, az, 0, v1]]) { pos.push(x, y, z); uv.push(u + a, b); nor.push(nx, 0, nz); }
    u += bays;
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}

/** Building 1's front: arches below, ochre panels between the windows, a raised centre. */
function redBrickFront() {
  const W = 2048, H = 512, m = canvasTexture(W, H, (g) => {
    g.fillStyle = '#8d5138'; g.fillRect(0, 0, W, H); bricks(g, 0, 0, W, H, 14);
    const n = 24, s = W / n;
    [40, 150, 260].forEach((y) => { g.fillStyle = '#b9a688'; g.fillRect(0, y + 82, W, 9); for (let i = 0; i < n; i++) { const end = i < 4 || i >= n - 4; if (end) bricks(g, i * s, y - 4, s, 84, 32); g.fillStyle = '#42291f'; g.fillRect(i * s + 15, y, s - 30, 66); pane(g, i * s + 19, y + 4, s / 2 - 21, 58); pane(g, i * s + s / 2 + 2, y + 4, s / 2 - 21, 58); } });
    for (let i = 0; i < n; i++) { const c = i * s + s / 2; bricks(g, i * s, 384, 18, 66, 36); for (const [r, col] of [[29, '#c9b594'], [23, '#42291f'], [19, '#6f90a4']]) { g.fillStyle = col; g.beginPath(); g.arc(c, 392, r, Math.PI, 0); g.fill(); g.fillRect(c - r, 392, r * 2, 52); } g.fillStyle = '#42291f'; g.fillRect(c - 2, 373, 4, 72); g.fillRect(c - 19, 392, 38, 4); }
    g.fillStyle = '#c4b69c'; g.fillRect(0, 446, W, H - 446); g.fillStyle = '#a99b82'; for (let y = 446; y < H; y += 16) for (let x = (y / 16) % 2 ? 0 : 22; x < W; x += 44) { g.fillRect(x, y, 2, 16); g.fillRect(x, y, 44, 2); }
  });
  return new THREE.Mesh(new THREE.PlaneGeometry(226 * S, 16), new THREE.MeshStandardMaterial({ map: m, roughness: 0.9 }));
}

function landmarks(world, outline) {
  const letters = (text, w, h, x, y, z, ry, color = '#2a2f36', vertical) => {
    const k = 1024 / Math.max(w, h), map = canvasTexture(Math.round(w * k), Math.round(h * k), (g, W, H) => { g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle'; if (vertical) { g.font = `700 ${W * 0.92}px ${JP}`; [...text].forEach((c, i) => g.fillText(c, W / 2, (H * (i + 0.5)) / text.length)); } else { g.fillStyle = '#f4f5f6'; g.fillRect(0, 0, W, H); g.fillStyle = color; g.font = `700 ${H * 0.8}px Georgia,"Times New Roman",serif`; g.fillText(text, W / 2, H * 0.54, W); } });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map, transparent: true, alphaTest: 0.35, roughness: 0.6 })); m.position.set(x, y, z); m.rotation.y = ry; world.add(m);
  };
  // put lettering on the outside of a wall that runs from a to b (map units), nudged outwards
  const onWall = (text, a, b, y, w, h, color) => { const [ax, az] = P(...a), [bx, bz] = P(...b), l = Math.hypot(bx - ax, bz - az), nx = -(bz - az) / l, nz = (bx - ax) / l; letters(text, Math.min(w, l * 0.96), h, (ax + bx) / 2 + nx * 0.35, y, (az + bz) / 2 + nz * 0.35, Math.atan2(nx, nz), color); };

  // Sophia Tower
  onWall('SOPHIA UNIVERSITY', [405, 274], [450, 340], 36.6, 22, 2.5);
  onWall('SOPHIA TOWER', [527, 147], [438, 239], 36.6, 20, 2.4);
  onWall('SOPHIA TOWER', [520, 392], [580, 392], 18.9, 13, 1.7);
  // Building 7 and its vertical name, facing Yotsuya
  { const [x, z] = P(365, 398); letters('上智大学', 3, 13.5, x - 0.2, 40, z, -Math.PI / 2, '#22262b', true); letters('上智大学', 3, 13.5, P(374, 0)[0], 40, P(0, 387)[1] - 0.2, Math.PI, '#22262b', true); }

  // St. Ignatius: a tan oval hall with slit windows, a dark shallow roof, a glazed porch
  const tan = canvasTexture(256, 256, (g) => { g.fillStyle = '#c7a985'; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 2600; i++) { g.fillStyle = `hsl(${26 + Math.random() * 10} ${30 + Math.random() * 14}% ${58 + Math.random() * 16}%)`; g.fillRect(Math.random() * 256, Math.random() * 256, 5, 3); } }); tan.wrapS = tan.wrapT = THREE.RepeatWrapping;
  const hall = new THREE.Mesh(walls(outline(CHURCH), 0, 14.5), new THREE.MeshStandardMaterial({ map: tan, roughness: 0.95 })); hall.castShadow = hall.receiveShadow = true; world.add(hall);
  const [hx, hz] = P(203, 562), bits = [], ring = (a, k = 1) => [hx + Math.cos(a) * 62 * S * k, hz + Math.sin(a) * 46 * S * k];
  for (const [y, k, h] of [[14.7, 1.03, 0.5], [15.6, 0.86, 1.5]]) { const r = new THREE.CylinderGeometry(k * 0.95, k, h, 40); r.scale(62 * S, 1, 46 * S); bits.push(paint(r, '#3a3c3e', hx, y, hz)); }
  for (let i = 0; i < 12; i++) { const a = (i / 12) * 2 * Math.PI + 0.2, [x, z] = ring(a, 1.002), n = Math.atan2(Math.cos(a) / 62, Math.sin(a) / 46); bits.push(box(1.15, 10.5, 0.3, '#38424a', x, 7, z, 0, n), box(0.12, 10.5, 0.4, '#c9ccce', x, 7, z, 0, n)); }
  { const a = 2.55, [x, z] = ring(a, 1.02); bits.push(cyl(2.9, 2.9, 5.6, '#2f3a42', x, 2.8, z), cyl(3.2, 3.2, 0.4, '#4c5358', x, 5.8, z)); }
  // the needle spire
  { const [x, z] = P(...SPIRE); bits.push(paint(new THREE.ConeGeometry(1.5, 34, 4), '#aeb9c2', x, 19.5, z, 0, 0.5), paint(new THREE.ConeGeometry(0.7, 20, 4), '#d6dde2', x + 1, 12, z + 0.4, 0, 0.5), box(0.14, 3.2, 0.14, '#e6eaec', x, 37.6, z), box(1.7, 0.14, 0.14, '#e6eaec', x, 38.2, z, 0, -0.9)); }

  // Building 1, its terrace steps, raised parapet, lantern and founder's bust
  { const front = redBrickFront(), [x] = P(658, 0), zc = P(0, 620)[1]; front.position.set(x - 0.06, 8, zc); front.rotation.y = -Math.PI / 2; world.add(front);
    bits.push(box(0.9, 1.7, 40, '#a4583c', x + 0.5, 16.85, zc), box(1.1, 0.3, 41, '#c3b093', x + 0.5, 17.8, zc), box(0.5, 0.35, 68, '#c3b093', x - 0.1, 15.9, zc), cyl(0.5, 0.75, 1.1, '#3b4a48', x - 0.4, 17.7, zc), cyl(0.05, 0.55, 0.7, '#3b4a48', x - 0.4, 18.6, zc), cyl(0.7, 0.1, 0.9, '#3b4a48', x - 0.4, 16.7, zc));
    const z0 = P(0, 520)[1], z1 = P(0, 668)[1], mid = (z0 + z1) / 2, len = (z1 - z0) / 2 - 2.4;
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) bits.push(box(2.4 - i * 0.8, 0.42, len, i % 2 ? '#cbbd9f' : '#d9ccb0', x - (2.4 - i * 0.8) / 2, 0.21 + i * 0.42, mid + s * (len / 2 + 2.4)));
    bits.push(box(1.3, 0.8, 3.4, '#e4dccb', x - 0.9, 0.4, mid), box(0.8, 2.3, 0.8, '#d9cfba', x - 1, 1.15, mid), pill(0.27, 0.14, '#6b6a5e', x - 1, 2.5, mid), ball(0.21, '#6b6a5e', x - 1, 2.95, mid)); }

  // Buildings 3 and 4: grey frames with big seismic X-braces, on both street sides
  const beam = (x0, y0, x1, y1, z) => { const l = Math.hypot(x1 - x0, y1 - y0); bits.push(box(l, 0.42, 0.4, '#b9bab6', (x0 + x1) / 2, (y0 + y1) / 2, z, 0, 0, Math.atan2(y1 - y0, x1 - x0))); };
  const braces = (a, b, y, out, from = 4.4, floors = 2) => { const [x0, z] = P(a, y), x1 = P(b, 0)[0], n = Math.max(1, Math.round((x1 - x0) / 8)), w = (x1 - x0) / n; for (let i = 0; i < n; i++) for (let f = 0; f < floors; f++) { const l = x0 + i * w, y0 = from + f * 7.2; beam(l, y0, l + w, y0 + 7.2, z + out); beam(l, y0 + 7.2, l + w, y0, z + out); beam(l, y0, l + w, y0, z + out); beam(l, y0 + 7.2, l + w, y0 + 7.2, z + out); bits.push(box(0.5, 7.2, 0.45, '#c9cac6', l, y0 + 3.6, z + out), box(0.5, 7.2, 0.45, '#c9cac6', l + w, y0 + 3.6, z + out)); } };
  braces(840, 865, 464, -0.3); braces(792, 816, 464, -0.3); braces(966, 1048, 464, -0.3);

  // Library porch: tall square pillars before dark glass
  { const z = P(0, 425)[1]; bits.push(box(24, 8.6, 0.3, '#1f272d', P(1110, 0)[0], 4.3, z + 0.05), box(27, 1.2, 1.2, '#f1f0ec', P(1110, 0)[0], 9.2, z + 0.4)); for (const k of [-12.4, -5.6, 5.6, 12.4]) bits.push(box(1.7, 8.8, 1.2, '#f6f5f1', P(1110, 0)[0] + k, 4.4, z + 0.4)); }

  // The white statue raising a cross at the corner of Building 10
  { const [x, z] = P(...STATUE), c = '#f4f3ee'; bits.push(box(1.5, 0.9, 1.5, '#2b2c30', x, 0.45, z), cyl(0.3, 0.52, 1.9, c, x, 1.85, z), ball(0.36, c, x, 2.75, z), ball(0.23, c, x, 3.28, z), pill(0.1, 0.8, c, x - 0.38, 3.2, z - 0.1, 0, 0, 0.35), box(0.08, 0.9, 0.08, c, x - 0.6, 4, z - 0.1), box(0.45, 0.08, 0.08, c, x - 0.6, 4.15, z - 0.1), pill(0.1, 0.6, c, x + 0.34, 2.4, z, 0, 0, 0.3)); }
  world.add(solid(bits));
  // big building numbers in the campus style, and the café under the timber lattice
  letters('10', 2, 1.8, P(1091.5, 0)[0], 8, P(0, 500)[1], -Math.PI / 2);
  { const [x, z] = P(578, 154), s = sign(4.6, 1, '#1f5a41', [['COFFEE  (you are late)', 0.5, 0.54]]); s.position.set(x - 0.4, 4.6, z + 0.9); s.rotation.y = -0.35; world.add(s); }
}

/** Yotsuya station's Kojimachi entrance, the JR line behind it, and the Marunouchi
 *  subway line, which here runs above ground beside the Sanadabori sports field. */
function yotsuya(world, outline) {
  const st = new THREE.Group(), [sx, sz] = P(-130, 612); st.position.set(sx, 0, sz); st.rotation.y = Math.PI / 2; world.add(st); // local +z faces the plaza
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

  // JR platforms and an orange-striped train behind the gates
  const jr = [], px = P(-228, 0)[0]; for (const o of [0, -13]) { jr.push(box(5, 1.1, 210, '#b8b3a8', px + o, 0.55, sz), box(0.3, 0.03, 210, '#e3b72f', px + o + 2, 1.13, sz), box(6, 0.25, 150, '#5d7a68', px + o, 5, sz)); for (let z = -70; z <= 70; z += 14) jr.push(cyl(0.14, 0.14, 4, '#6f7a74', px + o, 3, sz + z)); }
  world.add(solid(jr));
  const name = sign(3.6, 1.3, '#fbfbf8', [['四ツ谷', 0.42, 0.3, '#222'], ['Yotsuya', 0.2, 0.62, '#222']], '#e8762c'); name.position.set(px + 1, 3, sz); name.rotation.y = Math.PI / 2; world.add(name);
  const rake = (n, stripe, body) => { const p = []; for (let i = 0; i < n; i++) p.push(box(2.8, 2.9, 18.6, body, 0, 0, i * 19.4), box(2.86, 0.35, 18.6, stripe, 0, -0.55, i * 19.4), box(2.86, 0.8, 17, '#2d3a44', 0, 0.45, i * 19.4)); const m = solid(p); world.add(m); return m; };
  const chuo = rake(6, '#e8762c', '#d8dadb'); chuo.position.set(px - 6.5, 2.3, 0);

  // Sanadabori: a sandy pitch behind green nets, with the metro platform above it
  world.add(flat(outline(FIELD), 0.02, std('#d9bf95')));
  const f = [], bar = (x0, y0, x1, y1, c, w = 0.12, h = 0.04, y = 0.06) => { const [ax, az] = P(x0, y0), [bx, bz] = P(x1, y1), l = Math.hypot(bx - ax, bz - az); f.push(box(w, h, l, c, (ax + bx) / 2, y, (az + bz) / 2, 0, Math.atan2(bx - ax, bz - az))); };
  for (const l of [[380, 820, 900, 820], [380, 940, 900, 940], [380, 820, 380, 940], [900, 820, 900, 940], [640, 820, 640, 940]]) bar(...l, '#fff');
  for (const x of [380, 900]) { bar(x, 868, x, 892, '#fff', 0.12, 0.12, 2.4); for (const y of [868, 892]) { const [gx, gz] = P(x, y); f.push(cyl(0.06, 0.06, 2.4, '#fff', gx, 1.2, gz)); } }
  const net = [], edge = [[60, 716], [160, 716], [352, 797], [960, 797]];
  edge.slice(1).forEach((q, i) => { const [ax, az] = P(...edge[i]), [bx, bz] = P(...q), l = Math.hypot(bx - ax, bz - az), n = Math.round(l / 7); const g = new THREE.PlaneGeometry(l, 3.4); g.rotateY(-Math.atan2(bz - az, bx - ax)); g.translate((ax + bx) / 2, 1.7, (az + bz) / 2); net.push(g); for (let k = 0; k <= n; k++) f.push(cyl(0.05, 0.05, 3.6, '#4d7a63', ax + ((bx - ax) * k) / n, 1.8, az + ((bz - az) * k) / n)); });
  world.add(new THREE.Mesh(mergeGeometries(net), new THREE.MeshStandardMaterial({ color: '#1f8f6c', transparent: true, opacity: 0.3, side: THREE.DoubleSide, depthWrite: false })));
  const [mx] = P(420, 0), mz = P(0, 990)[1];
  f.push(box(420, 0.9, 9, '#8d8c86', mx, 4.4, mz), box(420, 1.1, 0.25, '#a7a69f', mx, 5.3, mz - 4.4), box(130, 0.4, 8, '#3f5f86', mx, 9, mz), box(130, 0.5, 0.3, '#2f6fb0', mx, 8.7, mz - 4));
  for (let k = -200; k <= 200; k += 20) f.push(box(1.6, 4, 6, '#9c9b94', mx + k, 2, mz)); for (let k = -64; k <= 64; k += 8) f.push(box(0.25, 3.4, 0.25, '#34434f', mx + k, 7, mz - 4));
  world.add(solid(f));
  const plat = sign(17, 2, '#fbfbf8', [['丸ノ内線  四ツ谷  Yotsuya', 0.5, 0.4, '#222']], '#d7263d'); plat.position.set(mx, 6.9, mz - 4.3); plat.rotation.y = Math.PI; world.add(plat);
  const m = [], metro = new THREE.Group(); for (let i = 0; i < 6; i++) m.push(box(17.4, 2.9, 2.7, '#d7263d', i * 18, 0, 0), box(17.4, 0.5, 2.76, '#f6f4ef', i * 18, -0.55, 0), box(16, 0.85, 2.76, '#26323b', i * 18, 0.5, 0)); metro.add(solid(m)); metro.position.set(0, 6.4, mz + 1); world.add(metro);
  return { chuo, metro };
}

export function buildWorld(scene) {
  const world = new THREE.Group(); scene.add(world);
  const outline = (p) => p.map((a) => P(...a));

  // ground
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1100), std('#b9b5ac')); ground.rotation.x = -Math.PI / 2; ground.position.set(20, -0.03, 20); ground.receiveShadow = true; world.add(ground);
  world.add(flat(outline(BOUNDS), 0, std('#d8d0c2')));
  const paving = canvasTexture(256, 256, (g) => { g.fillStyle = '#a3968a'; g.fillRect(0, 0, 256, 256); for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { g.fillStyle = `hsl(${10 + Math.random() * 12} ${24 + Math.random() * 14}% ${64 + Math.random() * 8}%)`; g.fillRect(x * 32 + 1, y * 32 + 1, 30, 30); } });
  paving.wrapS = paving.wrapT = THREE.RepeatWrapping; paving.repeat.set(0.16, 0.16);
  const pave = new THREE.MeshStandardMaterial({ map: paving, roughness: 0.9 });
  world.add(flat(outline(MAIN_STREET), 0.02, pave), flat(outline([[627, 215], [655, 215], [655, 740], [627, 740]]), 0.015, pave), flat(outline([[1068, 460], [1092, 460], [1092, 740], [1068, 740]]), 0.015, pave));
  const grass = std('#8fae6b');
  for (const r of [[820, 235, 980, 415], [592, 540, 618, 700], [1100, 552, 1235, 580], [440, 465, 510, 490], [600, 470, 624, 492], [235, 620, 280, 700]]) world.add(flat(outline([[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]]]), 0.03, grass));

  // roads, with a dashed centre line and the station crossing
  const tar = std('#55575c'), white = new THREE.MeshStandardMaterial({ color: '#eee', roughness: 0.8 }), dashes = [];
  const strip = (x, z, h, w, d) => { const g = new THREE.PlaneGeometry(w, d).toNonIndexed(); g.rotateX(-Math.PI / 2); g.rotateY(h); g.translate(x, 0.07, z); dashes.push(g); };
  ROADS.forEach((r, n) => {
    const p = outline(r.p), w = (r.w * S) / 2;
    const side = (k) => p.map(([x, z], i) => { const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [x - ((b[1] - a[1]) / l) * w * k, z + ((b[0] - a[0]) / l) * w * k]; });
    world.add(flat([...side(1), ...side(-1).reverse()], 0.05 + n * 0.005, tar));
    p.slice(1).forEach(([bx, bz], i) => { const [ax, az] = p[i], l = Math.hypot(bx - ax, bz - az), h = Math.atan2(bx - ax, bz - az); for (let s = 3; s < l - 2; s += 6) strip(ax + ((bx - ax) * s) / l, az + ((bz - az) * s) / l, h, 0.15, 2.6); });
  });
  const [cx, cz] = P(98, 608), ch = Math.atan2(145, 120);
  for (let k = -4; k <= 4; k++) strip(cx + Math.cos(ch) * k * 0.85, cz - Math.sin(ch) * k * 0.85, ch, 0.42, 4);
  world.add(new THREE.Mesh(mergeGeometries(dashes), white));

  // buildings, one mesh per wall material
  const by = {}, roofs = std('#a7a49c'), roofGeo = [];
  const roof = (pts, y) => { const s = new THREE.ShapeGeometry(new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)))).toNonIndexed(); s.rotateX(-Math.PI / 2); s.translate(0, y, 0); roofGeo.push(s); };
  for (const b of BUILDINGS) {
    const pts = outline(b.p); (by[b.m] ??= []).push(walls(pts, b.lift ?? 0, b.h)); roof(pts, b.h);
    if (b.core) { (by[b.coreM ?? b.m] ??= []).push(walls(outline(b.core), 0, b.lift)); const u = new THREE.Mesh(roofGeo.at(-1).clone(), std('#cfcac0', { side: THREE.BackSide })); u.position.y = b.lift - b.h; world.add(u); }
  }
  // the city beyond the roads
  const seg = [[-190, 470, 60, 70, 34], [-70, 440, 80, 60, 26], [60, 380, 70, 60, 44], [170, 290, 70, 60, 30], [280, 190, 80, 60, 52], [390, 90, 70, 60, 38], [490, -10, 70, 50, 46], [720, 80, 110, 60, 28], [860, 90, 100, 70, 42], [1000, 110, 100, 70, 30], [1140, 100, 90, 70, 50], [1280, 60, 110, 60, 36], [1530, 220, 80, 120, 40], [1530, 380, 80, 120, 28], [1520, 560, 120, 150, 48], [1330, 600, 110, 200, 34]];
  seg.forEach(([x, y, w, d, h], i) => { const m = ['beige', 'white', 'glass'][i % 3], pts = outline([[x - w / 2, y - d / 2], [x + w / 2, y - d / 2], [x + w / 2, y + d / 2], [x - w / 2, y + d / 2]]); by[m].push(walls(pts, 0, h)); roof(pts, h); });
  for (const m in by) {
    const map = canvasTexture(128, 128, BAY[m]); map.wrapS = map.wrapT = THREE.RepeatWrapping;
    const mesh = new THREE.Mesh(mergeGeometries(by[m]), new THREE.MeshStandardMaterial({ map, roughness: m === 'glass' || m === 'fins' ? 0.45 : 0.88 }));
    mesh.castShadow = mesh.receiveShadow = true; world.add(mesh);
  }
  world.add(new THREE.Mesh(mergeGeometries(roofGeo), roofs));

  landmarks(world, outline);

  // fences and gate posts
  const bits = [];
  for (const [a, b] of FENCES) { const [ax, az] = P(...a), [bx, bz] = P(...b), l = Math.hypot(bx - ax, bz - az), h = Math.atan2(bx - ax, bz - az); bits.push(box(0.35, 0.7, l, '#9b6a56', (ax + bx) / 2, 0.35, (az + bz) / 2, 0, h), box(0.12, 1.1, l, '#4a5a4c', (ax + bx) / 2, 1.2, (az + bz) / 2, 0, h)); }
  for (const a of [[622, 738], [658, 738], [1066, 738], [1094, 738]]) { const [x, z] = P(...a); bits.push(box(1.1, 3.2, 1.1, '#a05a44', x, 1.6, z), box(1.4, 0.25, 1.4, '#e5d9c3', x, 3.3, z)); }
  // lamp posts and benches on main street
  for (let x = 470; x < 1200; x += 90) { const [a, b] = P(x, 427); bits.push(cyl(0.06, 0.09, 4.6, '#3f4a48', a, 2.3, b), ball(0.24, '#fff6da', a, 4.7, b)); }
  world.add(solid(bits));

  // gate names. The North Gate is a tall concrete portal
  { const [x, z0] = P(290, 374), z1 = P(290, 446)[1]; world.add(solid([box(2.2, 8.4, 1.1, '#bdb8ad', x, 4.2, z0), box(2.2, 8.4, 1.1, '#bdb8ad', x, 4.2, z1), box(2.6, 1.3, z1 - z0 + 1.6, '#c9c4b9', x, 9, (z0 + z1) / 2)])); }
  const put = (m, [px, py], y, ry, back = true) => { const [x, z] = P(px, py); m.position.set(x, y, z); m.rotation.y = ry; world.add(m); if (back) { const b = m.clone(); b.rotation.y += Math.PI; b.position.x -= Math.sin(ry) * 0.06; b.position.z -= Math.cos(ry) * 0.06; world.add(b); } };
  put(sign(9, 1.15, '#5d1f2c', [['上智大学  SOPHIA UNIVERSITY', 0.5, 0.54]]), [285.4, 410], 9, -Math.PI / 2);
  put(sign(8.6, 1.3, '#5d1f2c', [['MAIN GATE  正門', 0.5, 0.52]]), [640, 738], 4.4, 0);
  put(sign(6.6, 1.2, '#5d1f2c', [['SOUTH GATE  南門', 0.5, 0.52]]), [1080, 738], 4.2, 0);
  put(sign(4, 1.2, '#f6f6f2', [['7-ONIGIRI', 0.36, 0.36, '#1d6b3a'], ['B1F  ↓  open 8:00', 0.26, 0.76, '#c0392b']]), [262, 445], 3.4, Math.PI);

  const trains = yotsuya(world, outline);

  // doors: a dark entrance, a canopy and the red number disc from the campus map
  const doors = {}, parts = [];
  for (const [id, d] of Object.entries(DOORS)) {
    const [x, z] = P(...d.at), h = Math.atan2(d.n[0], d.n[1]);
    const o = new THREE.Group(); o.position.set(x + d.n[0] * 0.12, 0, z + d.n[1] * 0.12); o.rotation.y = h;
    o.add(solid([box(4.6, 3.3, 0.2, '#d9d4c8', 0, 1.65, 0), box(3.8, 2.9, 0.3, '#2b3a42', 0, 1.45, 0), box(0.08, 2.9, 0.34, '#d9d4c8', 0, 1.45, 0), box(5.4, 0.25, 2, '#6d6a64', 0, 3.4, 0.9)], false));
    const disc = new THREE.Mesh(new THREE.CircleGeometry(1.25, 32), new THREE.MeshStandardMaterial({ map: canvasTexture(128, 128, (g) => { g.fillStyle = '#a3203a'; g.fillRect(0, 0, 128, 128); g.strokeStyle = '#fff'; g.lineWidth = 7; g.beginPath(); g.arc(64, 64, 57, 0, 7); g.stroke(); g.fillStyle = '#fff'; g.font = '700 66px Helvetica,Arial,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(id, 64, 69); }), side: THREE.DoubleSide }));
    disc.position.set(0, 5.1, 0.35); o.add(disc); world.add(o);
    doors[id] = { x: x + d.n[0] * 0.9, z: z + d.n[1] * 0.9, floors: d.floors };
  }
  // the door that is not on the map
  { const [x, z] = spot(FIVE), d = new THREE.Group(); d.position.set(x, 0, z);
    d.add(solid([box(1.7, 2.7, 0.25, '#5b4032', 0, 1.35, 0), box(1.3, 2.35, 0.3, '#a3203a', 0, 1.2, 0), ball(0.07, '#e2b64c', 0.48, 1.15, 0.2), ball(0.07, '#e2b64c', 0.48, 1.15, -0.2)]));
    const n = sign(0.7, 0.7, '#a3203a', [['5', 0.8, 0.55]]); n.position.set(0, 1.9, 0.17); d.add(n); const n2 = n.clone(); n2.position.z = -0.17; n2.rotation.y = Math.PI; d.add(n2);
    d.rotation.y = 0.35; world.add(d); }

  // trees: cherry along the streets, green inside
  const spots = [];
  const row = (a, b, n, pink) => { for (let i = 0; i <= n; i++) { const [x, z] = P(a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n); spots.push([x, z, pink]); } };
  row([395, 772], [1230, 772], 24, 1); row([70, 505], [350, 238], 9, 1);  row([830, 250], [960, 250], 4, 0); row([830, 400], [975, 400], 5, 1); row([830, 320], [950, 330], 3, 0);
  row([450, 480], [500, 480], 2, 1); row([1110, 566], [1225, 566], 4, 0); row([236, 640], [246, 690], 2, 0); row([600, 560], [600, 700], 4, 0); row([-100, 545], [0, 548], 4, 1); row([-60, 692], [50, 692], 4, 1);
  const crown = new THREE.IcosahedronGeometry(1, 1), leaf = new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true }), inst = new THREE.InstancedMesh(crown, leaf, spots.length * 4), trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.13, 0.22, 3.4, 7), std('#5d4638'), spots.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), c = new THREE.Color();
  spots.forEach(([x, z, pink], i) => {
    trunk.setMatrixAt(i, m4.makeTranslation(x, 1.7, z));
    for (let k = 0; k < 4; k++) { const r = 1.25 + Math.random() * 0.8, a = k * 1.7 + i; inst.setMatrixAt(i * 4 + k, m4.compose(new THREE.Vector3(x + Math.cos(a) * (k ? 1.1 : 0), 4 + (k ? Math.random() : 1.5), z + Math.sin(a) * (k ? 1.1 : 0)), q, new THREE.Vector3(r, r * 0.82, r))); inst.setColorAt(i * 4 + k, pink ? c.setHSL(0.94 + Math.random() * 0.02, 0.85, 0.74 + Math.random() * 0.06) : c.setHSL(0.26 + Math.random() * 0.04, 0.34, 0.4 + Math.random() * 0.08)); }
  });
  inst.castShadow = trunk.castShadow = true; world.add(inst, trunk);

  // petals drifting around the camera
  const N = 260, pp = new Float32Array(N * 3); for (let i = 0; i < N * 3; i++) pp[i] = Math.random() * 40;
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pp, 3));
  const petals = new THREE.Points(pg, new THREE.PointsMaterial({ color: '#ffc9d8', size: 0.13 })); petals.frustumCulled = false; world.add(petals);

  return {
    world, doors,
    update(dt, t, cam) {
      trains.chuo.position.z = P(0, 1500)[1] - ((t * 24) % 900); trains.metro.position.x = P(-600, 0)[0] + ((t * 17) % 760);
      for (let i = 0; i < N; i++) { const k = i * 3; pp[k] += Math.sin(t + i) * dt * 0.7 + dt * 0.8; pp[k + 1] -= dt * (0.7 + (i % 5) * 0.12); for (const [o, c0, s] of [[0, cam.x - 20, 40], [1, 0, 14], [2, cam.z - 20, 40]]) pp[k + o] = c0 + ((((pp[k + o] - c0) % s) + s) % s); }
      pg.attributes.position.needsUpdate = true;
    },
  };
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
