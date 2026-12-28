// Small helpers: vertex-painted primitives merged into single meshes, and canvas textures.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const JP = '"Hiragino Kaku Gothic ProN","Yu Gothic","Noto Sans JP","Noto Sans CJK JP",sans-serif';
export const paintMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });

export function paint(geo, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(1, 1, 1)));
  g.deleteAttribute('uv');
  const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
export const box = (w, h, d, color, ...at) => paint(new THREE.BoxGeometry(w, h, d), color, ...at);
export const cyl = (r1, r2, h, color, ...at) => paint(new THREE.CylinderGeometry(r1, r2, h, 14), color, ...at);
export const ball = (r, color, ...at) => paint(new THREE.SphereGeometry(r, 14, 10), color, ...at);
export const pill = (r, l, color, ...at) => paint(new THREE.CapsuleGeometry(r, l, 4, 10), color, ...at);

export function solid(parts, cast = true) {
  const m = new THREE.Mesh(mergeGeometries(parts), paintMat);
  m.castShadow = cast; m.receiveShadow = true;
  return m;
}

export function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
/** A flat sign, readable from +z. `lines` are [text, size, y, color?]. */
export function sign(w, h, bg, lines, band) {
  const k = 512 / Math.max(w, h);
  const map = canvasTexture(Math.round(w * k), Math.round(h * k), (g, W, H) => {
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    if (band) { g.fillStyle = band; g.fillRect(0, H * 0.72, W, H * 0.1); }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const [t, size, y, color = '#fff'] of lines) { g.fillStyle = color; g.font = `700 ${size * H}px ${JP}`; g.fillText(t, W / 2, y * H, W * 0.92); }
  });
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map, roughness: 0.6 }));
}
