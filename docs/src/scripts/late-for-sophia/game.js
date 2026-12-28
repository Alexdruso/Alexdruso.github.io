import * as THREE from 'three';
import { PERSONAL } from './personal.js';
import { LINES, OBSTACLES, FLYERS, CLASSES, WRONG, LIFT, STAIRS, PLACES, END } from './jokes.js';
import { SEGMENTS, SOLID, ROADS, START, HEADING, TRAIN, FIVE, TAIYAKI, CERTIFICATE, FOOD, SPOTS, DOORS, Field, ground, spot, inside, pushOut } from './campus.js';
import { TREES } from './geo.js';
import { along, buildWorld, buildLobby, buildHall, LOBBY, HALL } from './world.js';
import { person } from './people.js';
import { box, cyl, ball, solid, sign } from './shapes.js';
import { wake, sfx, music, sound, setSound } from './audio.js';

const $ = (id) => document.getElementById(id), show = (id, on = true) => { $(id).hidden = !on; };
const pick = (a) => a[(Math.random() * a.length) | 0], rnd = (a, b) => a + Math.random() * (b - a), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const bag = {}; // draw lines without repeating until the bag is empty
const draw = (key, list) => { if (!bag[key]?.length) bag[key] = list.slice().sort(() => Math.random() - 0.5); return bag[key].pop(); };
const touch = matchMedia('(pointer: coarse)').matches; document.body.classList.toggle('touch', touch);

const RUN = 7.7, SPRINT = 11, GRAVITY = 19, JUMP = 6.9, SLIDE = 0.7;
const SAVE = 'late-for-sophia';
const save = (() => { const d = { runs: 0, wins: 0, best: null, taiyaki: [], read: false }; try { return { ...d, ...JSON.parse(localStorage.getItem(SAVE)) }; } catch { return d; } })();
const store = () => { try { localStorage.setItem(SAVE, JSON.stringify(save)); } catch { /* private mode */ } };

// ── Scene ───────────────────────────────────────────────────────────────────
const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.08;
let ratio = Math.min(devicePixelRatio || 1, touch ? 1.5 : 1.75);
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1, 0.1, 900);
scene.background = new THREE.Color('#a9d3ea'); scene.fog = new THREE.Fog('#cfe3ea', 170, 620);
scene.add(new THREE.HemisphereLight('#dcefff', '#d8cdbf', 1.7));
const sun = new THREE.DirectionalLight('#fff0d8', 2.7); sun.castShadow = true; sun.shadow.mapSize.set(touch ? 1024 : 2048, touch ? 1024 : 2048);
Object.assign(sun.shadow.camera, { left: -38, right: 38, top: 38, bottom: -38, near: 1, far: 230 }); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.05; scene.add(sun, sun.target);
const world = buildWorld(scene), lobby = buildLobby(scene);
const resize = () => { renderer.setPixelRatio(ratio); renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); };
addEventListener('resize', resize); resize();

const look = PERSONAL.look, hero = person('hero', { top: look.jacket, bottom: look.bottom, hair: look.hair, skin: look.skin, long: look.longHair, bag: look.bag, shoes: look.shoes, toast: true });
scene.add(hero.group);

// Collectibles
const items = [];
const taiyaki = () => solid([ball(0.3, '#c77b30').scale(1.25, 0.85, 0.5), box(0.26, 0.42, 0.12, '#c77b30', -0.45, 0, 0, 0, 0, 0.78), ball(0.035, '#3b2412', 0.2, 0.08, 0.14), ball(0.035, '#3b2412', 0.2, 0.08, -0.14), box(0.04, 0.3, 0.32, '#a35f22', 0.02, 0, 0)]);
const onigiri = () => solid([cyl(0.36, 0.36, 0.2, '#fbfaf4', 0, 0, 0, Math.PI / 2, 0, 0).scale(1, 0.95, 1), box(0.3, 0.26, 0.24, '#1d2a22', 0, -0.2, 0)]);
const certificate = () => { const g = sign(0.75, 1, '#fffdf2', [['遅延証明書', 0.14, 0.2, '#a3203a'], ['DELAY', 0.12, 0.45, '#333'], ['CERTIFICATE', 0.1, 0.6, '#333'], ['5 min', 0.12, 0.82, '#333']]); const b = g.clone(); b.rotation.y = Math.PI; const o = new THREE.Group(); o.add(g, b); return o; };
function drop(kind, at, n) {
  const mesh = { taiyaki, onigiri, certificate }[kind](), [x, z] = spot(at);
  mesh.position.set(x, 1, z); scene.add(mesh); items.push({ kind, x, z, y: ground(x, z), n, mesh });
}

// People: kind, from, to (map units), speed
const CAST = [
  ['guard', [-28, -106], null], ['guard', [-63, 42], null], ['father', [-72, -132], [-30, -117], 1.1], ['father', [8, -20], [16, 6], 1.2], ['father', [36, 24], [52, 60], 0.9],
  ['prof', [-12, -58], [18, 12], 1.5], ['prof', [66, 116], [94, 184], 1.4], ['obaachan', [-78, -134], [-20, -113], 1.7], ['obaachan', [-122, -100], [-122, -18], 1.6],
  ['tourist', [-70, -176], [-72, -148], 1], ['tourist', [-60, -130], [-48, -125], 0.7], ['tourist', [-84, 16], [-76, 36], 0.8],
  ['shinkan', [-22, -84], [-16, -76], 0.6], ['shinkan', [-8, -48], [2, -42], 0.6], ['shinkan', [6, -12], [14, 2], 0.7], ['shinkan', [30, 42], [35, 53], 0.7], ['shinkan', [-24, 20], [-38, 27], 0.7], ['shinkan', [72, 128], [77, 140], 0.6],
  ['eagle', [8, -30], [18, 8], 0.9], ['exchange', [-24, -92], [16, 8], 2.6], ['exchange', [66, 142], [2, 172], 1.4], ['exchange', [-84, -190], [-74, -178], 1.1],
  ['student', [-26, -98], [15, -4], 1.7], ['student', [92, 178], [22, 20], 1.5], ['student', [18, 14], [62, 110], 1.8], ['student', [84, -16], [-60, 42], 1.6], ['student', [-62, 40], [12, 8], 1.7],
  ['student', [54, -84], [-28, -118], 1.3], ['student', [98, 182], [138, 165], 1.2], ['student', [116, 194], [121, 176], 0.9], ['student', [-104, -20], [-22, 162], 1.7], ['student', [-18, 164], [-104, -36], 1.5], ['student', [-68, -168], [-74, -140], 1.4], ['student', [-73, -142], [-68, -170], 1.5], ['shukatsu', [-86, -192], [-70, -176], 1.7], ['shukatsu', [-66, -174], [-94, -199], 1.5],
  ['student', [48, 151], [-8, 176], 1.6], ['student', [2, 112], [24, 108], 0.8], ['student', [46, 104], [30, 98], 0.8], ['student', [-126, -56], [-114, 0], 1.2],
];
const people = [];
function cast(kind, a, b, v = 1.3) {
  const m = person(kind), [x, z] = spot(a), [bx, bz] = b ? spot(b) : [x, z], len = Math.hypot(bx - x, bz - z);
  scene.add(m.group);
  const o = { kind, m, ax: x, az: z, bx, bz, len, v, s: Math.random() * len, dir: 1, x, z, h: 0, down: 0, cool: 0, speed: 0 };
  people.push(o); return o;
}
for (const c of CAST) cast(...c);

// Cars keep left
const cars = [];
function vehicle(kind) {
  const c = { taxi: '#1f2a52', kei: pick(['#f3e9c6', '#bcd6c9', '#e8e8e4', '#d99a9a']), van: '#f4f4f0' }[kind], [w, h, l] = { taxi: [1.75, 0.8, 4.4], kei: [1.5, 1, 3.3], van: [1.9, 1.3, 4.9] }[kind], p = [];
  p.push(box(w, h, l, c, 0, 0.35 + h / 2, 0), box(w - 0.12, 0.7, l * 0.6, '#263640', 0, 0.35 + h + 0.32, -0.15), box(w - 0.08, 0.1, l * 0.6, c, 0, 0.35 + h + 0.7, -0.15), box(w - 0.3, 0.16, 0.06, '#fff8d6', 0, 0.8, l / 2), box(w - 0.3, 0.14, 0.06, '#b3202c', 0, 0.85, -l / 2));
  for (const x of [-w / 2, w / 2]) for (const z of [-l * 0.31, l * 0.31]) p.push(cyl(0.33, 0.33, 0.2, '#17181a', x, 0.33, z, 0, 0, Math.PI / 2));
  if (kind === 'taxi') p.push(box(0.5, 0.2, 0.22, '#ffd75e', 0, 2.0, -0.15));
  if (kind === 'van') p.push(box(0.05, 0.4, 2.2, '#2e7d4f', w / 2, 1.1, -0.6), box(0.05, 0.4, 2.2, '#2e7d4f', -w / 2, 1.1, -0.6));
  const m = solid(p); scene.add(m); return { m, w, l };
}
for (const r of ROADS) {
  const path = r.p, cum = [0]; path.slice(1).forEach((b, k) => cum.push(cum[k] + Math.hypot(b[0] - path[k][0], b[1] - path[k][1])));
  let halt = 0; if (r.stop) { let best = Infinity; for (let q = 0; q < cum.at(-1); q += 0.5) { const [x, z] = along(path, q), d = Math.hypot(x - r.stop[0], z - r.stop[1]); if (d < best) { best = d; halt = q; } } }
  for (const lane of r.lanes) { const n = r.v > 9 ? 6 : 3; for (let i = 0; i < n; i++) cars.push({ ...vehicle(pick(['taxi', 'taxi', 'kei', 'kei', 'van'])), path, lane, halt, cum, len: cum.at(-1), s: (cum.at(-1) * (i + Math.random() * 0.5)) / n, v: r.v * (lane > 0 ? 0.88 : 1), now: 0, off: -lane, x: 0, z: 0, h: 0, cool: 0 }); }
}

// Things in the way, re-laid every run
let obstacles = [], hall = null;
const OB = {
  cone: () => [solid([cyl(0.03, 0.17, 0.6, '#ee6c2b', 0, 0.33, 0), box(0.42, 0.05, 0.42, '#ee6c2b', 0, 0.03, 0), cyl(0.085, 0.12, 0.14, '#fff', 0, 0.36, 0), cyl(0.03, 0.17, 0.6, '#ee6c2b', 1.6, 0.33, 0), box(0.42, 0.05, 0.42, '#ee6c2b', 1.6, 0.03, 0), box(1.7, 0.07, 0.07, '#f2c230', 0.8, 0.55, 0)]), 1.9, 0.35, 0, 0.62, 0.8],
  bike: () => [solid([cyl(0.33, 0.33, 0.05, '#222', -0.5, 0.33, 0, Math.PI / 2), cyl(0.33, 0.33, 0.05, '#222', 0.5, 0.33, 0, Math.PI / 2), box(0.75, 0.06, 0.06, '#4b8b8b', 0, 0.55, 0), box(0.5, 0.06, 0.06, '#4b8b8b', -0.2, 0.42, 0, 0, 0, 0.6), box(0.3, 0.22, 0.3, '#9a8b72', 0.62, 0.72, 0)]), 1.7, 0.45, 0, 0.75, 0],
  sign: () => { const m = solid([box(0.8, 1.1, 0.06, '#f4f0e2', 0, 0.55, 0.18, -0.28), box(0.8, 1.1, 0.06, '#f4f0e2', 0, 0.55, -0.18, 0.28), box(0.6, 0.16, 0.02, '#a3203a', 0, 0.8, 0.15, -0.28), box(0.6, 0.16, 0.02, '#a3203a', 0, 0.8, -0.15, 0.28)]); return [m, 0.85, 0.7, 0, 1.15, 0]; },
  banner: () => { const m = solid([cyl(0.05, 0.05, 2.5, '#777', -2, 1.25, 0), cyl(0.05, 0.05, 2.5, '#777', 2, 1.25, 0)]); for (const r of [0, Math.PI]) { const s = sign(4, 0.95, '#a3203a', [['新歓  WELCOME PARTY', 0.42, 0.36], ['(mandatory fun)', 0.24, 0.78]]); s.position.set(0, 1.55, r ? -0.03 : 0.03); s.rotation.y = r; m.add(s); } return [m, 4.1, 0.25, 1.05, 2.1, 0]; },
  wet: () => [solid([box(0.42, 0.75, 0.04, '#f4cf2c', 0, 0.36, 0.12, -0.3), box(0.42, 0.75, 0.04, '#f4cf2c', 0, 0.36, -0.12, 0.3)]), 0.5, 0.5, 0, 0.72, 0],
  legs: () => [solid([pill2(-0.08), pill2(0.12), box(0.3, 0.12, 0.14, '#fff', 0.62, 0.12, 0), ball(0.17, '#2b1d18', -1.2, 0.5, 0), box(0.5, 0.55, 0.36, '#7d8f69', -1.05, 0.28, 0)]), 2.2, 0.5, 0, 0.6, 0],
  boxes: () => [solid([box(0.6, 0.45, 0.5, '#c39a66', 0, 0.225, 0), box(0.5, 0.35, 0.45, '#cfa774', 0.04, 0.62, 0, 0, 0.3)]), 0.65, 0.55, 0, 0.8, 0],
};
const pill2 = (z) => cyl(0.08, 0.08, 1.3, '#33466b', -0.1, 0.12, z, 0, 0, Math.PI / 2);
function obstacle(kind, x, z, h, parent = scene) {
  const [m, w, d, y0, y1, mid] = OB[kind](); m.position.set(x, ground(x, z), z); m.rotation.y = h; parent.add(m);
  const o = { kind, m, w, d, y0, y1, h, x: x + Math.cos(h) * mid, z: z - Math.sin(h) * mid, dead: false, parent };
  obstacles.push(o); return o;
}
function layCampus() {
  // [from, to] stretches in map units; one thing every few metres, never blocking the full width
  for (const [a, b, gap, wide] of [[[-29, -106], [-14, -66], 13, 1.8], [[-10, -56], [15, 4], 13, 3], [[19, 14], [62, 113], 15, 2.6], [[63, 116], [93, 183], 15, 2.4], [[84, -16], [22, 8], 17, 2.6], [[12, 13], [-68, 46], 15, 2.8], [[-68, -133], [-34, -120], 13, 1.4], [[-22, -115], [96, -62], 19, 1.4], [[-105, -90], [-108, -34], 19, 2.2], [[-106, -28], [-20, 168], 24, 2.2], [[-10, 176], [52, 150], 17, 2.4], [[98, 182], [118, 174], 12, 1.8]]) {
    const [ax, az] = a, [bx, bz] = b, l = Math.hypot(bx - ax, bz - az), dir = Math.atan2(bx - ax, bz - az);
    for (let s = rnd(4, 14); s < l; s += gap * rnd(0.75, 1.3)) {
      const side = rnd(-wide, wide), x = ax + ((bx - ax) * s) / l + Math.cos(dir) * side, z = az + ((bz - az) * s) / l - Math.sin(dir) * side;
      if (Object.values(world.doors).some((d) => Math.hypot(d.x - x, d.z - z) < 4.5) || SOLID.some((p) => inside(p, x, z)) || Math.hypot(x - START[0], z - START[1]) < 12) continue;
      obstacle(pick(['cone', 'cone', 'bike', 'bike', 'sign', 'banner']), x, z, dir + rnd(-0.2, 0.2));
    }
  }
}

// ── State ───────────────────────────────────────────────────────────────────
const p = { x: 0, z: 0, y: 0, vy: 0, h: 0, speed: 0, slide: 0, stun: 0, safe: 0, coyote: 0, buffer: 0, sprint: 0, genki: 30 };
const g = { mode: 'menu', where: 'campus', calm: false, left: 0, limit: 1, time: 0, id: '3', floor: 3, room: '', field: null, wait: 0, text: 0, flags: {}, warned: 0, hits: 0, near: 0, ride: null, light: 0 };
const cam = { y: 0, yaw: 0, pitch: 0.24, hold: 0, dist: 5, shake: 0 };
const keys = {}, stick = { x: 0, y: 0, id: null, ox: 0, oy: 0 };
let segs = SEGMENTS;

// ── Words on screen ─────────────────────────────────────────────────────────
const bubbles = [];
function bubble(who, text) {
  if (!text) return;
  const old = bubbles.find((b) => b.who === who); if (old) { old.el.remove(); bubbles.splice(bubbles.indexOf(old), 1); }
  if (bubbles.length > 3) bubbles.shift().el.remove();
  const el = document.createElement('div'); el.className = 'bubble'; el.textContent = text; $('bubbles').append(el);
  bubbles.push({ who, el, t: 2.7 });
}
let sayT = 0; const say = (t, len = 3) => { $('say').textContent = t; show('say'); sayT = len; };
let phoneT = 0;
function phone(text, from = PERSONAL.him) { $('from').textContent = from; $('msg').textContent = text; $('phone').classList.add('in'); phoneT = 4.6; sfx.ping(); }
function flyer() {
  const [a, b] = draw('flyer', FLYERS), el = document.createElement('div'), h = document.createElement('b'), s = document.createElement('span');
  h.textContent = a; s.textContent = b; el.className = 'flyer'; el.append(h, s);
  el.style.cssText = `left:${rnd(12, 48)}%;top:${rnd(16, 38)}%;--r:${rnd(-16, 16)}deg;background:${pick(['#fff27a', '#ffb3c6', '#b8f2d8', '#bfe0ff'])}`;
  $('flyers').append(el); setTimeout(() => el.remove(), 3400);
}

// ── A run ───────────────────────────────────────────────────────────────────
function leaveHall() { if (hall) { scene.remove(hall.group); hall.group.traverse((o) => { o.geometry?.dispose(); o.material?.map?.dispose(); }); hall = null; } }
function clearRun() { for (const o of obstacles) o.parent.remove(o.m); obstacles = []; for (const i of items) scene.remove(i.mesh); items.length = 0; $('flyers').textContent = ''; for (const b of bubbles) b.el.remove(); bubbles.length = 0; leaveHall(); }
function start(calm = false, force) {
  clearRun(); wake();
  const ids = Object.keys(DOORS).filter((k) => k !== g.id && (save.runs > 0 || !['11', 'L', '13'].includes(k)));
  g.id = force ?? pick(ids); const [lo, hi] = DOORS[g.id].floors; g.floor = Math.floor(rnd(lo, hi + 1)); g.room = `${g.id}-${g.floor * 100 + 1 + Math.floor(Math.random() * 20)}`;
  const d = world.doors[g.id], [x, z] = spot(START);
  g.field = new Field(d.x, d.z); g.limit = g.left = Math.round(g.field.at(x, z) / RUN * 1.32 + 17 + (save.wins ? 0 : 10));
  Object.assign(g, { mode: 'run', where: 'campus', calm, time: 0, wait: 0, light: 0, text: 7, flags: {}, warned: 0, hits: 0, near: 0, ride: null, cancelled: Math.random() < 0.12 });
  Object.assign(p, { x, z, y: 0, vy: 0, h: HEADING, speed: 0, slide: 0, stun: 0, safe: 0, sprint: 0, genki: 30 }); segs = SEGMENTS;
  Object.assign(cam, { yaw: HEADING, pitch: 0.2, hold: 0, shake: 0 }); lobby.group.visible = false; world.world.visible = true;
  layCampus();
  TAIYAKI.forEach((a, n) => { if (!save.taiyaki.includes(n)) drop('taiyaki', a, n); });
  FOOD.slice().sort(() => Math.random() - 0.5).slice(0, 6).forEach((a) => drop('onigiri', a)); if (!calm) drop('certificate', pick(CERTIFICATE));
  for (const o of people) { o.down = 0; o.cool = 0; }
  save.runs++; store();
  for (const id of ['title', 'end', 'pause', 'letter']) show(id, false); show('hud'); document.body.classList.add('playing');
  $('room').textContent = g.room; $('num').textContent = g.id; $('subject').textContent = CLASSES[g.id]; $('building').textContent = g.id === 'L' ? 'Library' : `Building ${g.id}`; $('found').textContent = `${save.taiyaki.length}/5`;
  $('clockbox').classList.toggle('calm', calm); say(calm ? 'No clock. Go and look for taiyaki.' : `${PERSONAL.her ? PERSONAL.her + '! ' : ''}The train was on time. First period is at 9:00. ${g.id === 'L' ? 'The Library' : 'Building ' + g.id}, floor ${g.floor}. RUN.`, 4);
  music(true);
}
function finish(kind) {
  if (g.mode !== 'run') return;
  g.mode = 'end'; music(false); $('phone').classList.remove('in'); show('say', false); $('flyers').textContent = '';
  const won = !['late', 'bulgaria'].includes(kind), left = Math.max(0, g.left);
  if (won && kind !== 'five' && !g.calm) { save.wins++; if (save.best === null || left > save.best) save.best = left; } store();
  if (won) sfx.gift(); else sfx.chime(); if (kind === 'close') sfx.chime();
  const [t, s] = pick(END[kind]); $('verdict').textContent = t; $('why').textContent = s.replace('ROOM', g.room);
  $('stats').textContent = '';
  const rows = [['room', g.room], g.calm ? ['clock', 'off'] : [won ? 'time left' : 'late by', won ? `${left.toFixed(1)} s` : 'exactly enough'], ['people knocked over', g.hits], ['close calls', g.near], ['taiyaki', `${save.taiyaki.length} of 5`]];
  if (save.best !== null) rows.push(['best', `${save.best.toFixed(1)} s to spare`]);
  for (const [a, b] of rows) { const dt = document.createElement('dt'), dd = document.createElement('dd'); dt.textContent = a; dd.textContent = b; $('stats').append(dt, dd); }
  $('end').dataset.kind = won ? 'won' : 'lost'; g.wait = 0.9; setTimeout(() => { if (g.mode === 'end') { show('end'); show('hud', false); document.body.classList.remove('playing'); } }, won ? 1100 : 700);
  refresh();
}
function openLetter() { $('letterbody').textContent = ''; for (const t of PERSONAL.letter.split(/\n\s*\n/)) { const e = document.createElement('p'); e.textContent = t; $('letterbody').append(e); } $('signed').textContent = PERSONAL.signed; $('dear').textContent = PERSONAL.her ? `Dear ${PERSONAL.her},` : 'Dear Sophian,'; show('letter'); save.read = true; store(); if (g.mode === 'run') g.mode = 'letter'; music(false); refresh(); $('letterclose').focus(); }
function closeLetter() { show('letter', false); if (g.mode === 'letter') { g.mode = 'run'; music(true); } }
function pause(on) { if (on && g.mode === 'run') { g.mode = 'pause'; show('pause'); music(false); } else if (!on && g.mode === 'pause') { g.mode = 'run'; show('pause', false); music(true); last = performance.now(); } }
function toMenu() { clearRun(); g.mode = 'menu'; g.where = 'campus'; segs = SEGMENTS; world.world.visible = true; lobby.group.visible = false; for (const id of ['end', 'pause', 'hud', 'say']) show(id, false); show('title'); document.body.classList.remove('playing'); music(false); refresh(); }
function refresh() {
  const n = save.taiyaki.length; for (const e of document.querySelectorAll('.reopen')) e.hidden = n < 5;
  $('menufound').textContent = n ? `Taiyaki found: ${n} of 5` : 'Five taiyaki are hidden on campus. Find them all.'; for (const e of document.querySelectorAll('.soundbtn')) e.textContent = `sound ${sound.on ? 'on' : 'off'}`;
}

// ── Moving between floors ───────────────────────────────────────────────────
function enterBuilding() {
  sfx.door(); g.where = 'lobby'; segs = lobby.segs; Object.assign(p, { x: LOBBY.x, z: LOBBY.z - 3, h: 0, speed: 3 }); cam.yaw = 0; cam.pitch = 0.2;
  world.world.visible = false; lobby.group.visible = true; for (const b of bubbles) b.t = 0; say(`Room ${g.room}: floor ${g.floor}. Stairs or elevator?`, 3.5);
}
function ride(how) {
  const lift = how === 'lift', floors = Math.max(1, g.floor - 1);
  g.ride = { t: lift ? rnd(1.2, 7) + floors * 0.3 : 0.7 + floors * 0.8, total: 0, lift }; g.ride.total = g.ride.t;
  $('ridetext').textContent = pick(lift ? LIFT : STAIRS); show('ride'); if (!lift) p.genki *= 0.6;
}
function enterHall() {
  g.ride = null; show('ride', false); sfx.door(); lobby.group.visible = false; hall = buildHall(scene, g.id, g.floor, g.room);
  g.where = 'hall'; segs = hall.segs; Object.assign(p, { x: HALL.x, z: HALL.z, h: 0, speed: 0 }); cam.yaw = 0;
  for (const s of [1, -1]) for (let z = 9; z < 29; z += rnd(6, 9)) { const k = pick(['wet', 'legs', 'boxes', 'wet']); obstacle(k, HALL.x + (k === 'legs' ? s * -0.9 : rnd(-1.1, 1.1)), HALL.z + z * s, k === 'legs' && s > 0 ? Math.PI : 0); }
  say(`Find ${g.room}. Even numbers on one side, dignity on the other.`, 3);
}
function tryDoors() {
  if (p.stun > 0) return;
  for (const d of hall.doors) {
    if (d.shut || Math.abs(d.z - p.z) > 0.8 || Math.abs(d.x - p.x) > 0.62) continue;
    // she has to be turning towards the door, not just brushing past it
    if (Math.sin(p.h) * Math.sign(d.x - HALL.x) < 0.45) continue;
    if (d.right) return finish(g.cancelled && !g.calm ? 'cancelled' : g.calm || g.left > 12 ? 'early' : g.left > 3.5 ? 'ok' : 'close');
    d.shut = true; sfx.door(); say(`${d.name}: ${draw('wrong', WRONG)}`, 3.2); p.stun = 1.3; p.speed = 0; p.safe = 1.6; return;
  }
}

// ── Simulation ──────────────────────────────────────────────────────────────
const SOFT = { banner: 0.9 };
function stumble(t, text) { if (p.safe > 0) return false; p.stun = t; p.safe = t + 1; p.sprint = 0; p.slide = 0; p.genki = Math.max(0, p.genki - 22); cam.shake = 0.3; sfx.hit(); if (text) say(text, 2.8); return true; }
function gain(n) { if (p.sprint > 0) return; p.genki += n; if (p.genki >= 100) { p.genki = 100; p.sprint = 5; say('GENKI! Five seconds of superhuman punctuality.', 2); sfx.food(); } }

function input() {
  let x = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + stick.x, y = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) + stick.y;
  const l = Math.hypot(x, y); return l > 1 ? [x / l, y / l] : [x, y];
}
let stepT = 0;
function movePlayer(dt) {
  let [ix, iy] = g.bot ? g.bot() : input();
  const mag = Math.hypot(ix, iy), fixed = g.ride || p.stun > 0;
  p.stun = Math.max(0, p.stun - dt); p.safe = Math.max(0, p.safe - dt); p.buffer -= dt; p.coyote -= dt; cam.hold -= dt;
  if (p.sprint > 0) { p.sprint -= dt; p.genki = Math.max(0, (p.sprint / 5) * 100); }
  const top = fixed ? 0.8 : (p.sprint > 0 ? SPRINT : RUN) * (g.where === 'hall' ? 0.86 : 1);
  if (mag > 0.15 && !g.ride) {
    const want = cam.yaw - Math.atan2(ix, iy), diff = wrap(want - p.h);
    p.h += clamp(diff, -13 * dt, 13 * dt);
    if (cam.hold <= 0) { const c = wrap(want - cam.yaw); if (Math.abs(c) < 2.5) cam.yaw += clamp(c, -1, 1) * 2.1 * dt; }
  }
  const goal = p.slide > 0 ? Math.max(8.6, p.speed) : top * Math.min(1, mag * 1.1);
  p.speed += clamp(goal - p.speed, -42 * dt, 30 * dt);
  if (g.ride) p.speed = 0;
  // jump and slide
  if (p.y <= 0) p.coyote = 0.1;
  if (p.buffer > 0 && p.coyote > 0 && !fixed) { p.vy = JUMP; p.y = 0.01; p.slide = 0; p.buffer = p.coyote = 0; sfx.jump(); }
  if (p.y > 0) { p.vy -= GRAVITY * dt; p.y += p.vy * dt; if (p.y <= 0) { p.y = p.vy = 0; sfx.step(); } }
  p.slide = Math.max(0, p.slide - dt);
  p.x += Math.sin(p.h) * p.speed * dt; p.z += Math.cos(p.h) * p.speed * dt;
  pushOut(p, 0.42, segs); pushOut(p, 0.42, segs);
  if (p.y === 0 && p.speed > 2 && !p.slide) { stepT -= dt * p.speed; if (stepT < 0) { stepT = 2.3; sfx.step(); } }
}
const doJump = () => { p.buffer = 0.15; }, doSlide = () => { if (g.mode === 'run' && p.y < 0.4 && p.slide <= 0 && p.stun <= 0 && p.speed > 3) { p.slide = SLIDE; sfx.slide(); } };

function hitObstacles() {
  const y0 = p.y, y1 = p.y + (p.slide > 0 ? 0.85 : 1.65);
  for (const o of obstacles) {
    if (o.dead) continue;
    const dx = p.x - o.x, dz = p.z - o.z; if (dx * dx + dz * dz > 9) continue;
    const c = Math.cos(o.h), s = Math.sin(o.h), u = dx * c - dz * s, v = dx * s + dz * c;
    if (Math.abs(u) > o.w / 2 + 0.28 || Math.abs(v) > o.d / 2 + 0.28) continue;
    if (y0 >= o.y1 || y1 <= o.y0) { if (!o.near) { o.near = true; g.near++; gain(14); sfx.near(); } continue; }
    if (stumble(SOFT[o.kind] ?? 0.75, draw(o.kind, OBSTACLES[o.kind]))) { o.dead = true; o.fall = 0; }
  }
}
function movePeople(dt) {
  const fast = p.speed > 4.5;
  for (const o of people) {
    o.cool -= dt;
    if (o.down > 0) o.down -= dt;
    else if (o.len > 1) {
      // they pause politely when someone stands right in front of them
      const ahead = Math.hypot(p.x - o.x, p.z - o.z) < 1.1 && p.speed < 2; o.speed = ahead ? 0 : o.v; o.s += o.speed * o.dir * dt;
      if (o.s > o.len) { o.s = o.len; o.dir = -1; } if (o.s < 0) { o.s = 0; o.dir = 1; }
      o.x = o.ax + ((o.bx - o.ax) * o.s) / o.len; o.z = o.az + ((o.bz - o.az) * o.s) / o.len;
      const h = Math.atan2((o.bx - o.ax) * o.dir, (o.bz - o.az) * o.dir); o.h += clamp(wrap(h - o.h), -6 * dt, 6 * dt);
    } else o.h = Math.atan2(p.x - o.x, p.z - o.z);
    if (g.where !== 'campus' || g.mode !== 'run') continue;
    const d = Math.hypot(p.x - o.x, p.z - o.z);
    if (d < 0.68 && o.down <= 0 && p.y < 1.3 && p.safe <= 0) {
      if (p.speed < 3) { p.x += ((p.x - o.x) / (d || 1)) * (0.68 - d); p.z += ((p.z - o.z) / (d || 1)) * (0.68 - d); continue; }
      stumble(0.7); o.down = 2.6; o.cool = 4; g.hits++; bubble(o, draw(o.kind + 'hit', LINES[o.kind].hit));
      if (o.kind === 'shinkan') { flyer(); flyer(); } if (o.kind === 'prof' && !g.calm) { g.left -= 4; say('You knocked over the professor. Minus 4 seconds. Minus some dignity.', 3); }
    } else if (d < (o.kind === 'shinkan' ? 2.3 : 1.75) && o.cool <= 0 && o.down <= 0) {
      o.cool = 7; bubble(o, draw(o.kind + 'near', LINES[o.kind].near)); if (fast) { g.near++; gain(16); sfx.near(); } if (o.kind === 'shinkan' && Math.random() < 0.6) flyer();
    }
  }
}
// The Yotsuya crossing: 26 seconds for the people, 14 for the cars. Runs begin on green.
const crossing = () => g.light % 40 < 26;
function moveCars(dt) {
  g.light += dt;
  for (const c of cars) {
    c.cool -= dt;
    // brake for whoever is in front
    let stop = false; const f = (x, z) => { const dx = x - c.x, dz = z - c.z, a = dx * Math.sin(c.h) + dz * Math.cos(c.h), b = dx * Math.cos(c.h) - dz * Math.sin(c.h); return a > 0 && a < c.l / 2 + 4.5 && Math.abs(b) < 1.5; };
    if (g.where === 'campus' && f(p.x, p.z) && p.speed < 2) stop = true;
    if (cars.some((o) => o !== c && o.path === c.path && o.lane === c.lane && f(o.x, o.z))) stop = true;
    if (c.halt && crossing() && c.halt - c.s > c.l / 2 && c.halt - c.s < c.l / 2 + 7) stop = true;
    c.now += clamp((stop ? 0 : c.v) - c.now, -16 * dt, 5 * dt); c.s = (c.s + c.now * dt) % c.len;
    let i = 1; while (i < c.cum.length - 1 && c.s > c.cum[i]) i++;
    const [ax, az] = c.path[i - 1], [bx, bz] = c.path[i], t = (c.s - c.cum[i - 1]) / (c.cum[i] - c.cum[i - 1]), h = Math.atan2(bx - ax, bz - az);
    c.h += wrap(h - c.h) * Math.min(1, dt * 5); c.x = ax + (bx - ax) * t + Math.cos(h) * c.off; c.z = az + (bz - az) * t - Math.sin(h) * c.off;
    if (g.where !== 'campus' || g.mode !== 'run') continue;
    const dx = p.x - c.x, dz = p.z - c.z, a = dx * Math.sin(c.h) + dz * Math.cos(c.h), b = dx * Math.cos(c.h) - dz * Math.sin(c.h), A = c.l / 2 + 0.35, B = c.w / 2 + 0.35;
    if (Math.abs(a) < A && Math.abs(b) < B && p.y < 1.4) {
      const sgn = Math.sign(b) || 1; p.x += Math.cos(c.h) * sgn * (B - Math.abs(b)); p.z -= Math.sin(c.h) * sgn * (B - Math.abs(b));
      if (c.now > 1.5 && stumble(1.3, draw('taxi', LINES.taxi))) { sfx.horn(); c.now = 0; }
    } else if (c.cool <= 0 && c.now > 4 && Math.abs(a) < A + 0.6 && Math.abs(b) < B + 0.7) { c.cool = 4; g.near++; gain(25); sfx.horn(); }
  }
}
function collect() {
  for (let i = items.length - 1; i >= 0; i--) {
    const o = items[i]; if (Math.hypot(o.x - p.x, o.z - p.z) > 1.25 || p.y > 1.9) continue;
    scene.remove(o.mesh); items.splice(i, 1);
    if (o.kind === 'onigiri') { gain(40); sfx.food(); say(pick(['Onigiri! Tuna mayo. Obviously.', 'Onigiri! You opened the wrapper wrong. It still counts.', 'Onigiri! Breakfast of latecomers.']), 1.8); }
    if (o.kind === 'certificate') { g.left += 8; sfx.gift(); say('A delay certificate! The train was late. You were later. +8 seconds.', 3.4); }
    if (o.kind === 'taiyaki') { save.taiyaki.push(o.n); const n = save.taiyaki.length; store(); sfx.gift(); $('found').textContent = `${n}/5`; phone(PERSONAL.taiyaki[n - 1]); refresh(); if (n === 5) g.open = 1.6; }
  }
}
function step(dt) {
  g.time += dt; if (!g.calm) g.left -= dt;
  movePlayer(dt); movePeople(dt); moveCars(dt);
  if (g.mode !== 'run') return;
  if (!g.ride) hitObstacles();
  if (g.where === 'campus') {
    collect();
    const d = world.doors[g.id]; if (Math.hypot(p.x - d.x, p.z - d.z) < 1.7) enterBuilding();
    const [fx, fz] = FIVE_AT, [tx, tz] = TRAIN_AT;
    if (Math.hypot(p.x - fx, p.z - fz) < 1.3) return finish('five');
    if (Math.hypot(p.x - tx, p.z - tz) < 4) return finish('bulgaria');
    for (const k in SPOTS) if (!g.flags[k] && k !== 'station' && Math.hypot(p.x - SPOT_AT[k][0], p.z - SPOT_AT[k][1]) < 8) { g.flags[k] = 1; if (sayT <= 0) say(PLACES[k], 2.8); }
    if (!g.flags.station && g.time > 4.5) { g.flags.station = 1; say(PLACES.station, 3); }
  } else if (g.where === 'lobby') {
    if (g.ride) { g.ride.t -= dt; $('floor').textContent = `${Math.min(g.floor, 1 + Math.floor((1 - g.ride.t / g.ride.total) * g.floor))}F`; if (g.ride.t <= 0) enterHall(); }
    else if (Math.abs(p.x - lobby.stairs.x) < 1.5 && p.z > lobby.stairs.z - 0.6) ride('stairs');
    else if (Math.abs(p.x - lobby.lift.x) < 1.5 && p.z > lobby.lift.z - 0.6) ride('lift');
  } else tryDoors();
  if (g.mode !== 'run') return;
  g.text -= dt; if (g.text <= 0) { g.text = rnd(13, 20); phone(draw('texts', PERSONAL.texts)); }
  if (g.open > 0 && (g.open -= dt) <= 0) openLetter();
  if (!g.calm) { const s = Math.ceil(g.left); if (s <= 10 && s !== g.warned && s > 0) { g.warned = s; sfx.tick(); if (s === 10) { music(true, true); say('TEN SECONDS. Sensei is opening the attendance sheet.', 2.4); } } if (g.left <= 0) { g.left = 0; finish('late'); } }
}
const FIVE_AT = spot(FIVE), TRAIN_AT = spot(TRAIN), SPOT_AT = Object.fromEntries(Object.entries(SPOTS).map(([k, a]) => [k, spot(a)]));

// ── Drawing ─────────────────────────────────────────────────────────────────
const v = new THREE.Vector3();
function hud(dt) {
  sayT -= dt; if (sayT <= 0) show('say', false); if (phoneT > 0 && (phoneT -= dt) <= 0) $('phone').classList.remove('in');
  const m = 540 - (g.left / g.limit) * 12, cl = Math.min(540, Math.max(520, m));
  $('clock').textContent = g.calm ? 'no rush' : `${Math.floor(cl / 60)}:${String(Math.floor(cl % 60)).padStart(2, '0')}`; $('secs').textContent = g.calm ? '' : `${Math.ceil(g.left)} s`;
  $('timebar').style.width = `${clamp(g.left / g.limit, 0, 1) * 100}%`; $('clockbox').classList.toggle('hot', !g.calm && g.left < 10);
  $('genki').style.width = `${p.genki}%`; $('genkibox').classList.toggle('full', p.sprint > 0);
  show('nav', g.where === 'campus');
  if (g.where === 'campus') { const [x, z] = g.field.towards(p.x, p.z, 9), a = Math.atan2(x - p.x, z - p.z); $('arrow').style.transform = `rotate(${cam.yaw - a}rad)`; $('metres').textContent = `${Math.round(g.field.at(p.x, p.z))} m`; }
}
function updateBubbles(dt) {
  for (let i = bubbles.length - 1; i >= 0; i--) {
    const b = bubbles[i]; b.t -= dt; v.set(b.who.x, ground(b.who.x, b.who.z) + (b.who.down > 0 ? 1.1 : 2.15), b.who.z).project(camera);
    if (b.t <= 0) { b.el.remove(); bubbles.splice(i, 1); continue; }
    b.el.style.opacity = v.z < 1 && b.t > 0 ? Math.min(1, b.t * 3) : 0;
    b.el.style.transform = `translate(-50%,-100%) translate(${clamp((v.x * 0.5 + 0.5) * innerWidth, 95, innerWidth - 95)}px,${clamp((-v.y * 0.5 + 0.5) * innerHeight, 120, innerHeight - 60)}px)`;
  }
}
const TRUNKS = TREES.filter(([x, z]) => x > -140 && x < 150 && z > -215 && z < 215);
const blocked = (x, z) => (g.where === 'campus' ? TRUNKS.some(([a, b]) => Math.abs(a - x) < 0.6 && Math.abs(b - z) < 0.6) || SOLID.some((s) => inside(s, x, z)) : g.where === 'lobby' ? Math.abs(x - LOBBY.x) > 5.7 || Math.abs(z - LOBBY.z) > 7.6 : Math.abs(x - HALL.x) > 2.25 || Math.abs(z - HALL.z) > 32.6);
function aim(dt) {
  if (g.mode === 'menu') {
    // the view across Yotsuya crossing: Sophia Tower, Buildings 7 and 2, St. Ignatius
    const t = performance.now() / 1000, wide = innerWidth > innerHeight, cx = -61, cz = -163, y = ground(cx, cz), yaw = (wide ? 1.12 : 0.74) + Math.sin(t * 0.15) * 0.02, a = wide ? yaw - 0.5 : yaw + 0.2;
    Object.assign(p, { x: cx + Math.sin(a) * 4.6, z: cz + Math.cos(a) * 4.6, h: a + Math.PI + 0.25 }); cam.yaw = yaw;
    camera.position.set(cx, y + 1.35, cz); camera.lookAt(cx + Math.sin(yaw) * 10, y + (wide ? 4.3 : 5), cz + Math.cos(yaw) * 10); camera.fov = wide ? 52 : 70; camera.updateProjectionMatrix(); return;
  }
  const indoor = g.where !== 'campus', dist = indoor ? 3.6 : p.sprint > 0 ? 5.9 : 5; cam.dist += (dist - cam.dist) * Math.min(1, dt * 4);
  cam.y += (ground(p.x, p.z) - cam.y) * Math.min(1, dt * 12); if (Math.abs(ground(p.x, p.z) - cam.y) > 6) cam.y = ground(p.x, p.z);
  const cy = Math.cos(cam.pitch), dx = -Math.sin(cam.yaw) * cy, dz = -Math.cos(cam.yaw) * cy; let d = cam.dist;
  for (let s = 0.4; s <= cam.dist; s += 0.2) if (blocked(p.x + dx * s, p.z + dz * s)) { d = Math.max(0.5, s - 0.35); break; }
  cam.shake = Math.max(0, cam.shake - dt); const q = cam.shake * 0.5;
  camera.position.set(p.x + dx * d + rnd(-q, q), Math.max(0.4, 1.55 + p.y * 0.5 + Math.sin(cam.pitch) * d + rnd(-q, q)), p.z + dz * d);
  camera.position.y = Math.max(cam.y + camera.position.y, ground(camera.position.x, camera.position.z) + 0.5);
  if (indoor) camera.position.y = Math.min(2.9, camera.position.y);
  camera.lookAt(p.x, cam.y + 1.5 + p.y * 0.5, p.z);
  const fov = (p.sprint > 0 ? 74 : 62) + (innerWidth < innerHeight ? 8 : 0); camera.fov += (fov - camera.fov) * Math.min(1, dt * 5); camera.updateProjectionMatrix();
}
function render(dt) {
  aim(dt); const t = performance.now() / 1000;
  hero.group.position.set(p.x, ground(p.x, p.z) + p.y, p.z); hero.group.rotation.y = p.h; hero.group.visible = !g.ride;
  const won = g.mode === 'end' && $('end').dataset.kind === 'won';
  hero.animate(dt, g.mode === 'run' ? p.speed : 0, won ? 'cheer' : p.y > 0.05 ? 'jump' : p.slide > 0 ? 'slide' : '', p.stun > 0.35 && g.where !== 'hall' ? 0.75 : 0);
  const out = g.where === 'campus';
  for (const o of people) { const away = Math.hypot(o.x - camera.position.x, o.z - camera.position.z), near = out && away < 95 && (g.mode !== 'menu' || away > 9); o.m.group.visible = near; if (!near) continue; o.m.group.position.set(o.x, ground(o.x, o.z), o.z); o.m.group.rotation.y = o.h; o.m.animate(dt, o.down > 0 ? 0 : o.len > 1 ? o.speed : 0, '', clamp(o.down * 2, 0, 1)); }
  for (const c of cars) { c.m.visible = out; c.m.position.set(c.x, ground(c.x, c.z), c.z); c.m.rotation.y = c.h; }
  for (const o of items) { o.mesh.visible = out; o.mesh.rotation.y = t * 2; o.mesh.position.y = o.y + 1.05 + Math.sin(t * 3 + o.x) * 0.12; }
  for (const o of obstacles) if (o.dead && o.fall < 1) { o.fall = Math.min(1, o.fall + dt * 4); o.m.rotation.set(o.fall * 1.45, o.h, 0, 'YXZ'); }
  if (out) world.update(dt, t, camera.position, crossing());
  sun.position.set(p.x + 62, 78, p.z - 8); sun.target.position.set(p.x, ground(p.x, p.z), p.z); // a spring morning, from the east
  updateBubbles(dt); renderer.render(scene, camera);
}

let last = performance.now(), acc = 0, slow = 0, frames = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000); last = now; if (g.wait > 0) g.wait -= dt;
  if (g.mode === 'run' && !g.manual) { for (acc += dt; acc >= 1 / 60; acc -= 1 / 60) if (g.mode === 'run') step(1 / 60); if (g.mode === 'run') hud(dt); } else if (g.mode === 'menu') { movePeople(dt); moveCars(dt); }
  if (g.mode !== 'pause' && g.mode !== 'letter') render(dt);
  // struggling machine: fewer pixels first, then no shadows
  if (g.mode === 'run') { slow += dt; if (++frames === 90) { if (slow / 90 > 1 / 32) { if (ratio > 1) { ratio = Math.max(1, ratio - 0.4); resize(); } else if (sun.castShadow) sun.castShadow = false; } slow = frames = 0; } }
}

// ── Controls ────────────────────────────────────────────────────────────────
addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (!$('letter').hidden) { if (e.code === 'Escape') closeLetter(); return; }
  if (e.code === 'KeyN' && !e.repeat) { setSound(!sound.on); refresh(); return; }
  if (g.mode === 'run') { if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault(); if (!e.repeat) { if (e.code === 'Space') doJump(); if (e.code.startsWith('Shift') || e.code === 'KeyC') doSlide(); if (e.code === 'Escape' || e.code === 'KeyP') return pause(true); } keys[e.code] = true; return; }
  if (e.repeat) return;
  if (g.mode === 'pause' && (e.code === 'Escape' || e.code === 'KeyP')) return pause(false);
  if (e.target.closest?.('button')) return;
  if ((e.code === 'Space' || e.code === 'Enter') && (g.mode === 'menu' || (g.mode === 'end' && g.wait <= 0 && !$('end').hidden))) { e.preventDefault(); start(g.mode === 'end' && g.calm); }
});
addEventListener('keyup', (e) => { keys[e.code] = false; });
const letGo = () => { for (const k in keys) keys[k] = false; stick.x = stick.y = 0; stick.id = null; show('stick', false); };
addEventListener('blur', letGo); document.addEventListener('visibilitychange', () => { if (document.hidden) { letGo(); pause(true); } });
const view = $('view'), drags = new Map();
view.addEventListener('pointerdown', (e) => {
  wake(); if (g.mode !== 'run') return; try { view.setPointerCapture(e.pointerId); } catch { /* synthetic */ }
  if (e.pointerType !== 'mouse' && e.clientX < innerWidth * 0.45 && stick.id === null) { Object.assign(stick, { id: e.pointerId, ox: e.clientX, oy: e.clientY }); $('stick').style.transform = `translate(${e.clientX}px,${e.clientY}px)`; show('stick'); $('knob').style.transform = ''; } else drags.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: e.timeStamp, done: false, mouse: e.pointerType === 'mouse' });
});
view.addEventListener('pointermove', (e) => {
  if (e.pointerId === stick.id) { let x = (e.clientX - stick.ox) / 52, y = (e.clientY - stick.oy) / 52; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } stick.x = x; stick.y = -y; $('knob').style.transform = `translate(${x * 40}px,${y * 40}px)`; return; }
  const d = drags.get(e.pointerId); if (!d) return; const dx = e.clientX - d.x, dy = e.clientY - d.y; d.x = e.clientX; d.y = e.clientY;
  if (!d.mouse && !d.done && d.y - d.sy > 38 && Math.abs(d.x - d.sx) < d.y - d.sy) { d.done = true; doSlide(); return; } if (d.done) return;
  if (Math.abs(d.x - d.sx) > 9 || d.mouse) { cam.yaw -= dx * 0.0052; cam.pitch = clamp(cam.pitch + (d.mouse ? dy * 0.003 : 0), 0.02, 0.8); cam.hold = 0.7; }
});
const lift = (e) => { if (e.pointerId === stick.id) { stick.id = null; stick.x = stick.y = 0; show('stick', false); return; } const d = drags.get(e.pointerId); drags.delete(e.pointerId); if (d && !d.done && !d.mouse && e.type === 'pointerup' && e.timeStamp - d.t < 280 && Math.hypot(d.x - d.sx, d.y - d.sy) < 16) doJump(); };
view.addEventListener('pointerup', lift); view.addEventListener('pointercancel', lift);

const on = (id, f) => $(id).addEventListener('click', f);
on('go', () => start()); on('wander', () => start(true)); on('again', () => start(g.calm)); on('menu', toMenu); on('resume', () => pause(false)); on('quit', toMenu); on('pausebtn', () => pause(true)); on('letterclose', closeLetter);
on('credits', () => $('about').showModal());
for (const e of document.querySelectorAll('.reopen')) e.addEventListener('click', openLetter);
for (const e of document.querySelectorAll('.soundbtn')) e.addEventListener('click', () => { setSound(!sound.on); refresh(); });

refresh(); document.body.classList.add('ready'); requestAnimationFrame(frame);
window.lateForSophia = { g, p, cam, save, step, start, world, lobby, get hall() { return hall; }, items, people, doJump, doSlide, pause, renderer, camera, scene };
