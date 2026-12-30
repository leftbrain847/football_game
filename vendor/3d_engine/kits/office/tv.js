// The office television: a thin panel on a pole from the ceiling, in front of the right-hand glass and turned to the eye. Whatever canvas
// or video it is given is its picture; the picture lights the room, and is seen in the floor, the desk and the window as it changes.
//   (createOffice does all this: office.hangTv(), office.tvPicture(canvas), office.tvFrame())
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { OFFICE } from './config.js';
import { slab, roomMatrix } from './geometry.js';
import { halfSphere, lightAt, shaded } from './bake.js';

/** Its shapes in the room's frame: { parts: { body, pole }, screen, face (screen square, 1 x 1 with z out, to the room), inverse }. */
export function tvShapes(C = OFFICE) {
  const T = C.tv, H = C.height, turn = new THREE.Matrix4().makeRotationY(T.turn * Math.PI / 180), hang = new THREE.Matrix4().makeTranslation(T.at[0], 0, T.at[1]).multiply(turn), tip = new THREE.Matrix4().makeTranslation(0, T.y, T.arm).multiply(new THREE.Matrix4().makeRotationX(T.tilt * Math.PI / 180)), panel = hang.clone().multiply(tip), W = T.w, h = T.w * 9 / 16, b = T.bezel, chin = T.chin;
  const on = (m, ...g) => g.map((q) => q.applyMatrix4(m)), body = [
    ...on(panel, slab(W + 2 * b, h + b + chin, T.thick, 0, (b - chin) / 2, -T.thick / 2, { bevel: 0.0025, cuts: [10, 6, 1] }), slab(W * 0.72, h * 0.52, 0.034, 0, -h * 0.16, -T.thick - 0.017, { bevel: 0.006, cuts: [6, 4, 1] })),
    ...on(panel, slab(0.42, 0.3, 0.012, 0, 0, -T.thick - 0.04, { bevel: 0.002 }))];
  const top = H - 0.012, r = T.pole, tube = (r0, r1, len, y, seg = 24) => new THREE.CylinderGeometry(r0, r1, len, seg, 10).translate(0, y, 0), low = T.y - 0.14;
  const pole = [...on(hang, tube(r, r, top - low, (top + low) / 2), tube(0.085, 0.085, 0.012, H - 0.006, 36), tube(r * 1.45, r * 1.45, 0.05, H - 0.037), tube(r * 1.3, r * 1.3, 0.11, T.y)), ...on(hang, slab(0.05, 0.07, Math.max(0.02, T.arm - 0.05 - T.thick), 0, T.y, (T.arm - T.thick) / 2, { bevel: 0.003 }))];
  // the lead, clipped down the back of the pole
  pole.push(...on(hang, new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0.006, H, -r - 0.004], [0.004, H - 0.3, -r - 0.004], [0.006, T.y + 0.2, -r - 0.004], [0.03, T.y + 0.05, -r + 0.004], [0.06, T.y - 0.03, T.arm - 0.06]].map((p) => new THREE.Vector3(...p))), 26, 0.0035, 6)));
  const join = (l) => { const g = mergeGeometries(l); for (const q of l) q.dispose(); return g; }, face = panel.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, 0.0008)).multiply(new THREE.Matrix4().makeScale(W, h, 1));
  return { parts: { body: join(body), pole: join(pole) }, screen: new THREE.PlaneGeometry(1, 1).applyMatrix4(face), face, w: W, h };
}

/** Light for the set, and what its screen gives every point of the room (`aTv`, a share of the picture's mean). In slices, as lightRoomBit. */
export function* lightTvBit(tv, shapes, C = OFFICE, every = 1200) {
  const dirs = halfSphere(Math.max(32, C.light.rays >> 1)); let n = 0;
  for (const g of [...Object.values(tv.parts), tv.screen]) { const P = g.attributes.position, N = g.attributes.normal, out = new Float32Array(P.count * 4); for (let i = 0; i < P.count; i++) { out.set(lightAt([P.getX(i), P.getY(i), P.getZ(i)], [N.getX(i), N.getY(i), N.getZ(i)], shapes, dirs, C), i * 4); if (++n % 200 === 0) yield n; } g.setAttribute('aLight', new THREE.BufferAttribute(out, 4)); }
  const f = tv.face, spots = [], nx = 4, ny = 2, dA = (tv.w * tv.h) / (nx * ny), z = new THREE.Vector3(0, 0, 1).transformDirection(f); for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) spots.push(new THREE.Vector3((i + 0.5) / nx - 0.5, (j + 0.5) / ny - 0.5, 0.01).applyMatrix4(f));
  for (const g of Object.values(shapes.parts)) { const P = g.attributes.position, N = g.attributes.normal, out = g.attributes.aTv.array;
    for (let i = 0; i < P.count; i++) { const p = [P.getX(i) + N.getX(i) * 0.016, P.getY(i) + N.getY(i) * 0.016, P.getZ(i) + N.getZ(i) * 0.016], blocked = shaded(p, shapes); let sum = 0;
      for (const s of spots) { const v = [s.x - p[0], s.y - p[1], s.z - p[2]], r = Math.hypot(...v), a = (v[0] * N.getX(i) + v[1] * N.getY(i) + v[2] * N.getZ(i)) / r, b = -(v[0] * z.x + v[1] * z.y + v[2] * z.z) / r; if (a <= 0 || b <= 0) continue; if (!blocked(v.map((q) => q / r), r)) sum += (a * b * dA) / (Math.PI * Math.max(0.09, r * r)); }
      out[i] = sum; if (++n % every === 0) yield n; } g.attributes.aTv.needsUpdate = true; }
  return n;
}

/** World to the screen's own square: x, y from -0.5 to 0.5 across the picture, z out of it in metres. */
export const tvInverse = (tv, C = OFFICE) => roomMatrix(C).multiply(tv.face).invert();

/** A picture for a set with nothing to play, or for people who ask for less motion: a field from the stands, with men on it at time t. */
export function drawTvStill(canvas, t = 0) {
  const x = canvas.getContext('2d'), W = canvas.width, H = canvas.height, at = (u, v) => { const k = 1 / (0.62 + v * 0.55); return [W * (0.5 + (u - 0.5) * k * 1.25), H * (0.98 - v * k * 0.93)]; };
  x.fillStyle = '#1b2230'; x.fillRect(0, 0, W, H); for (let i = 0; i < 900; i++) { const a = Math.sin(i * 12.9898) * 43758.5453, b = a - Math.floor(a), c = Math.sin(i * 78.233) * 12543.12, d = c - Math.floor(c); x.fillStyle = ['#3a4456', '#7a7f8a', '#8d5a4a', '#4a5f86', '#a39c8c'][i % 5]; x.fillRect(b * W, d * H * 0.24, W / 190, W / 150); }
  const quad = (u0, v0, u1, v1, c) => { x.fillStyle = c; x.beginPath(); for (const [i, [u, v]] of [[u0, v0], [u1, v0], [u1, v1], [u0, v1]].entries()) { const [a, b] = at(u, v); if (i) x.lineTo(a, b); else x.moveTo(a, b); } x.fill(); };
  for (let i = 0; i < 12; i++) quad(-0.4 + i * 0.15, 0, -0.25 + i * 0.15, 1, i % 2 ? '#3a7a3c' : '#438745'); for (let i = 1; i < 12; i++) quad(-0.4 + i * 0.15, 0.02, -0.394 + i * 0.15, 0.98, '#e6ebe4'); for (let i = 0; i < 60; i++) for (const v of [0.36, 0.64]) quad(-0.4 + i * 0.03, v, -0.397 + i * 0.03, v + 0.02, '#dfe6dd');
  const run = Math.min(1, (t % 6) / 5), men = []; for (let i = 0; i < 22; i++) { const a = i < 11, k = i % 11, v = 0.2 + 0.06 * k; men.push([(a ? 0.4 : 0.47) + (k > 6 ? (a ? -0.05 : 0.13) : 0) + run * (0.12 + 0.17 * ((k * 7) % 5) / 5), v + run * 0.12 * Math.sin(k * 2.3 + (a ? 0 : 0.4)), a]); }
  for (const [u, v, a] of men.sort((p, q) => q[1] - p[1])) { const [X, Y] = at(u, v), s = (H * 0.062) / (0.62 + v * 0.55); x.fillStyle = '#0005'; x.beginPath(); x.ellipse(X, Y, s * 0.42, s * 0.12, 0, 0, 7); x.fill(); x.fillStyle = a ? '#e9e6df' : '#23304c'; x.fillRect(X - s * 0.15, Y - s * 0.5, s * 0.12, s * 0.5); x.fillRect(X + s * 0.03, Y - s * 0.5, s * 0.12, s * 0.5); x.fillStyle = a ? '#b23b34' : '#dfe3e8'; x.fillRect(X - s * 0.21, Y - s * 0.98, s * 0.42, s * 0.52); x.fillStyle = a ? '#e9e6df' : '#23304c'; x.beginPath(); x.arc(X, Y - s * 1.12, s * 0.16, 0, 7); x.fill(); }
  return canvas;
}
