import * as THREE from 'three';
import { box, cyl, ball, pill, solid } from './shapes.js';

const pick = (a) => a[(Math.random() * a.length) | 0];
const SKINS = ['#f0c8a8', '#e0ac85', '#c68b62', '#8a5a3c', '#f5d6bd'], HAIRS = ['#1d1614', '#2b1d18', '#4a2f20', '#7a5230', '#c49a52'];
const TOPS = ['#5b7f95', '#c9a227', '#7d8f69', '#d9d3c4', '#a3485a', '#3e4a61', '#e6e2da', '#6f5d7b'];

const KIND = {
  student: () => ({ top: pick(TOPS), bottom: pick(['#2f3747', '#54504a', '#b9ab8d']), bag: pick(['#222831', '#7a3b2e', '#4f6a52', null]) }),
  shinkan: () => ({ top: pick(['#e4572e', '#17a398', '#f2b134']), bottom: '#2f3747', prop: 'flyer' }),
  shukatsu: () => ({ top: '#15171c', bottom: '#15171c', hair: '#161211', shirt: true, prop: 'case' }),
  tourist: () => ({ top: pick(['#f25f5c', '#70c1b3', '#ffe066']), bottom: '#c9b48c', hair: '#c49a52', bag: '#3d7ea6', prop: 'camera', hat: '#e9dfc7' }),
  obaachan: () => ({ top: '#8b5e83', bottom: '#5d5468', hair: '#d8d5d2', prop: 'trolley', size: 0.86 }),
  father: () => ({ top: '#101114', bottom: '#101114', hair: '#b9b5b0', collar: true }),
  exchange: () => ({ top: '#2f6db5', bottom: '#d9d3c4', hair: '#33241c', bag: '#c0392b', prop: 'cup' }),
  guard: () => ({ top: '#2b4a7a', bottom: '#1d2c47', hat: '#1d2c47', hair: '#444' }),
  eagle: () => ({ top: '#c81f33', bottom: '#c81f33', skin: '#c81f33', hair: '#c81f33', shoes: '#1b1a1c', long: false, eagle: true, size: 1.12 }),
  prof: () => ({ top: '#6b5a45', bottom: '#3b3a3d', hair: '#cfccc8', prop: 'papers', glasses: true }),
};

/** A person built from a painted body and four swinging limbs, facing +z. */
export function person(kind, look = {}) {
  const o = { skin: pick(SKINS), hair: pick(HAIRS), shoes: '#22242a', long: Math.random() < 0.5, ...(KIND[kind]?.() ?? {}), ...look };
  const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner);
  const p = [
    pill(0.19, 0.34, o.top, 0, 1.09, 0), cyl(0.2, 0.215, 0.24, o.top, 0, 0.94, 0), cyl(0.185, 0.17, 0.14, o.bottom, 0, 0.79, 0), cyl(0.06, 0.07, 0.12, o.skin, 0, 1.44, 0),
    ball(0.165, o.skin, 0, 1.6, 0), ball(0.026, '#1c1a1a', -0.062, 1.605, 0.15), ball(0.026, '#1c1a1a', 0.062, 1.605, 0.15), ball(0.022, o.skin, 0, 1.575, 0.168),
    ball(0.183, o.hair, 0, 1.64, -0.032), box(0.3, 0.07, 0.07, o.hair, 0, 1.72, 0.1),
  ];
  if (o.long) p.push(pill(0.115, 0.26, o.hair, 0, 1.43, -0.13), pill(0.035, 0.2, o.hair, -0.155, 1.52, 0.03), pill(0.035, 0.2, o.hair, 0.155, 1.52, 0.03));
  if (o.bag) p.push(box(0.32, 0.42, 0.17, o.bag, 0, 1.13, -0.27), box(0.24, 0.16, 0.06, o.bag, 0, 1.02, -0.38), box(0.05, 0.42, 0.03, o.bag, -0.12, 1.16, 0.18), box(0.05, 0.42, 0.03, o.bag, 0.12, 1.16, 0.18));
  if (o.shirt || o.collar) p.push(box(0.1, 0.12, 0.05, '#fff', 0, 1.33, 0.165));
  if (o.shirt) p.push(box(0.035, 0.2, 0.02, '#1f3a5f', 0, 1.22, 0.195));
  if (o.hat) p.push(cyl(0.17, 0.18, 0.1, o.hat, 0, 1.79, -0.02), cyl(0.25, 0.25, 0.02, o.hat, 0, 1.74, 0.02));
  if (o.glasses) p.push(box(0.09, 0.055, 0.02, '#26221f', -0.062, 1.605, 0.17), box(0.09, 0.055, 0.02, '#26221f', 0.062, 1.605, 0.17));
  if (o.toast) p.push(box(0.15, 0.13, 0.03, '#b9783a', 0, 1.515, 0.21, -0.25), box(0.12, 0.1, 0.034, '#f6dfa6', 0, 1.516, 0.212, -0.25));
  if (o.prop === 'camera') p.push(box(0.14, 0.1, 0.08, '#222', 0, 1.15, 0.24), cyl(0.035, 0.035, 0.06, '#555', 0, 1.15, 0.3, Math.PI / 2));
  if (o.prop === 'papers') p.push(box(0.3, 0.26, 0.24, '#f7f4ea', 0, 1.12, 0.33), box(0.31, 0.02, 0.25, '#a3203a', 0, 1.16, 0.33));
  if (o.prop === 'trolley') p.push(box(0.36, 0.5, 0.28, '#9a4f5f', 0, 0.42, 0.52), box(0.04, 0.7, 0.04, '#777', 0, 0.7, 0.38, 0.25));
  if (o.eagle) { // a red eagle suit, in honour of the one on the student affairs desk
    p.push(ball(0.3, '#c81f33', 0, 1.66, 0), pill(0.27, 0.22, '#c81f33', 0, 1.05, 0.02), cyl(0.01, 0.12, 0.26, '#f2b91d', 0, 1.6, 0.36, Math.PI / 2), cyl(0.01, 0.07, 0.2, '#c81f33', 0, 2, -0.05, -0.6));
    for (const x of [-0.12, 0.12]) p.push(ball(0.085, '#fff', x, 1.74, 0.22), ball(0.045, '#1c1a1a', x * 0.95, 1.745, 0.285), box(0.22, 0.5, 0.05, '#97152a', x * 2.9, 1.0, -0.06, 0, 0, x * 2));
    p.push(box(0.2, 0.12, 0.03, '#f2b91d', 0, 1.12, 0.29));
  }
  const body = solid(p); inner.add(body);

  const limb = (x, y, parts) => { const m = solid(parts); m.position.set(x, y, 0); inner.add(m); return m; };
  const leg = (x) => limb(x, 0.8, [pill(0.078, 0.56, o.bottom, 0, -0.36, 0), box(0.13, 0.09, 0.26, o.shoes, 0, -0.74, 0.045)]);
  const arm = (x, extra = []) => limb(x, 1.31, [pill(0.056, 0.38, o.top, 0, -0.22, 0), ball(0.056, o.skin, 0, -0.49, 0), ...extra]);
  const right = o.prop === 'flyer' ? [box(0.22, 0.3, 0.01, '#fff27a', 0, -0.56, 0.1)] : o.prop === 'case' ? [box(0.08, 0.28, 0.38, '#0c0d10', 0, -0.68, 0)] : o.prop === 'cup' ? [cyl(0.045, 0.035, 0.13, '#fff', 0, -0.52, 0.08)] : [];
  const limbs = [leg(-0.095), leg(0.095), arm(-0.25), arm(0.25, right)];
  if (o.size) g.scale.setScalar(o.size);

  const holds = o.prop === 'papers', offers = o.prop === 'flyer';
  let t = Math.random() * 6;
  return {
    group: g, inner, limbs, kind,
    /** speed in m/s; pose: '', 'jump', 'slide' or 'cheer'; fall 0..1 */
    animate(dt, speed, pose = '', fall = 0) {
      t += dt * (3 + speed * 1.55);
      const a = Math.min(1.05, speed * 0.16), s = Math.sin(t) * a, [l, r, al, ar] = limbs;
      l.rotation.x = s; r.rotation.x = -s; al.rotation.x = -s * 1.1; ar.rotation.x = s * 1.1; al.rotation.z = -0.1; ar.rotation.z = 0.1;
      inner.position.y = Math.abs(Math.cos(t)) * a * 0.07; inner.rotation.x = speed > 5 ? 0.13 : 0;
      if (holds) al.rotation.x = ar.rotation.x = -1.15;
      if (offers) ar.rotation.x = -1.3 + Math.sin(t * 1.3) * 0.25;
      if (pose === 'jump') { l.rotation.x = -1; r.rotation.x = 0.7; al.rotation.x = ar.rotation.x = -2.4; }
      if (pose === 'slide') { inner.rotation.x = -1.15; inner.position.y = 0.08; l.rotation.x = -0.35; r.rotation.x = -0.05; al.rotation.x = 0.5; ar.rotation.x = -2.5; }
      if (pose === 'cheer') { al.rotation.x = ar.rotation.x = -2.9 + Math.sin(t * 2) * 0.2; inner.position.y = Math.abs(Math.sin(t * 1.4)) * 0.12; }
      if (fall > 0) { inner.rotation.x = -1.5 * fall; inner.position.y = 0.12 * fall; al.rotation.z = -1.2 * fall; ar.rotation.z = 1.2 * fall; }
    },
  };
}
