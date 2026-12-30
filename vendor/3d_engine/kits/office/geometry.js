// The shapes of the corner office, in the room's own frame, each with the list of solids that throw shade. Pure geometry: no renderer.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { OFFICE } from './config.js';

/** Room frame to world: the corner ahead of the eye, the walls running back past it on both sides. */
export const roomMatrix = (C = OFFICE) => new THREE.Matrix4().makeRotationY(-Math.PI / 4).setPosition(0, 0, C.corner);
export const toRoom = (x, z, C = OFFICE) => { const v = new THREE.Vector3(x, 0, z).applyMatrix4(roomMatrix(C).invert()); return [v.x, v.z]; };

/** A box with small flat bevels, cut into rows and columns so light worked out per point has somewhere to live. */
export function slab(w, h, d, x, y, z, { bevel = 0, cuts = [1, 1, 1] } = {}) {
  const e = bevel ? [w, h, d].map((s, i) => { const k = cuts[i], out = [-s / 2, -s / 2 + bevel]; for (let j = 1; j < k; j++) out.push(-s / 2 + bevel + ((s - 2 * bevel) * j) / k); out.push(s / 2 - bevel, s / 2); return out; }) : null;
  if (!e) return new THREE.BoxGeometry(w, h, d, ...cuts).translate(x, y, z);
  const pos = [], nor = [], uv = [], idx = [], half = [w / 2, h / 2, d / 2];
  for (let a = 0; a < 3; a++) for (const s of [-1, 1]) { const b = (a + 1) % 3, c = (a + 2) % 3, B = e[b], D = e[c], base = pos.length / 3;
    for (let i = 0; i < B.length; i++) for (let j = 0; j < D.length; j++) { const p = [0, 0, 0], n = [0, 0, 0], eb = i === 0 || i === B.length - 1, ec = j === 0 || j === D.length - 1; p[a] = s * half[a] - (eb || ec ? s * bevel * 0.5 : 0); p[b] = B[i] - (eb ? Math.sign(B[i]) * bevel * 0.0 : 0); p[c] = D[j]; if (eb) p[b] -= Math.sign(B[i]) * bevel * 0.5; if (ec) p[c] -= Math.sign(D[j]) * bevel * 0.5; n[a] = s; if (eb) n[b] = Math.sign(B[i]); if (ec) n[c] = Math.sign(D[j]); const l = Math.hypot(...n); pos.push(p[0] + x, p[1] + y, p[2] + z); nor.push(n[0] / l, n[1] / l, n[2] / l); uv.push(i / (B.length - 1), j / (D.length - 1)); }
    for (let i = 0; i < B.length - 1; i++) for (let j = 0; j < D.length - 1; j++) { const q = base + i * D.length + j, r = q + D.length; if (s > 0) idx.push(q, r, r + 1, q, r + 1, q + 1); else idx.push(q, r + 1, r, q, q + 1, r + 1); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g;
}
/** A level sheet from (x0, z0) to (x1, z1), facing up or down. */
export function level(x0, z0, x1, z1, y, nx, nz, up = true) { const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0, nx, nz).rotateX(up ? -Math.PI / 2 : Math.PI / 2); return g.translate((x0 + x1) / 2, y, (z0 + z1) / 2); }
const boxOf = (w, h, d, x, y, z) => ({ min: [x - w / 2, y - h / 2, z - d / 2], max: [x + w / 2, y + h / 2, z + d / 2] });

export function officeShapes(C = OFFICE) {
  const S = C.size, H = C.height, G = C.glass, parts = {}, solids = [], add = (k, ...g) => (parts[k] ??= []).push(...g);
  // floor, with the heating grille let in along the glass
  const [g0, gw] = C.floor.grille; add('floor', level(0, 0, S, S, 0, C.floor.cells, C.floor.cells));
  add('grille', level(g0, g0, S, g0 + gw, 0.002, 60, 1), level(g0, g0 + gw, g0 + gw, S, 0.002, 1, 60));
  // ceiling, with a pocket for the blinds along the glass
  const [p0, pw, ph] = C.ceiling.pocket, p1 = p0 + pw; add('ceiling', level(p1, p1, S, S, H, C.ceiling.cells, C.ceiling.cells, false), level(0, 0, S, p0, H, 40, 1, false), level(0, p0, p0, S, H, 1, 40, false));
  add('pocket', level(p0, p0, S, p1, H + ph, 40, 1, false), level(p0, p1, p1, S, H + ph, 1, 40, false)); const lip = (along, at, face) => { const g = new THREE.PlaneGeometry(S - p0, ph, 40, 1).translate((S + p0) / 2, H + ph / 2, 0); if (!face) g.rotateY(Math.PI); if (!face) g.translate(S + p0, 0, 0); g.translate(0, 0, at); return along === 'x' ? g : g.applyMatrix4(new THREE.Matrix4().set(0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1)); };
  for (const a of ['x', 'z']) { add('pocketside', lip(a, p1, false), lip(a, p0, true)); }
  // the two walls behind the eye
  add('wall', new THREE.PlaneGeometry(S, H, 24, 10).rotateY(-Math.PI / 2).translate(S, H / 2, S / 2), new THREE.PlaneGeometry(S, H, 24, 10).rotateY(Math.PI).translate(S / 2, H / 2, S));
  // frames: posts, head, sill, one rail; the glass sits in the middle of them
  const [fw, fd] = G.frame, posts = []; for (let u = G.bay; u < S; u += G.bay) posts.push(u); const bar = (len, h, d, u, y) => [slab(len, h, d, u, y, 0, { bevel: 0.004, cuts: [28, 1, 1] }), slab(d, h, len, 0, y, u, { bevel: 0.004, cuts: [1, 1, 28] })];
  for (const u of posts) { add('frame', slab(fw, H, fd, u, H / 2, 0, { bevel: 0.004, cuts: [1, 10, 1] }), slab(fd, H, fw, 0, H / 2, u, { bevel: 0.004, cuts: [1, 10, 1] })); }
  add('frame', slab(fd, H, fd, 0, H / 2, 0, { bevel: 0.004, cuts: [1, 10, 1] }), ...bar(S, G.head, fd, S / 2, H - G.head / 2), ...bar(S, G.sill, fd * 1.15, S / 2, G.sill / 2), ...bar(S, fw * 0.8, fd * 0.7, S / 2, G.rail));
  const pane = (r) => { const g = new THREE.PlaneGeometry(S, H).translate(S / 2, H / 2, 0); return r ? g.applyMatrix4(new THREE.Matrix4().set(0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, S, 0, 0, 0, 1)) : g; }; const glass = { right: pane(false), left: pane(true) };
  // the column
  const K = C.column, kc = K.in + K.side / 2; add('column', slab(K.side, H - K.foot, K.side, kc, K.foot + (H - K.foot) / 2, kc, { bevel: K.bevel, cuts: [5, 22, 5] })); add('metal', slab(K.side - 0.03, K.foot, K.side - 0.03, kc, K.foot / 2, kc)); solids.push(boxOf(K.side, H, K.side, kc, H / 2, kc));
  // downlights: a trim ring and a lit face set up in it, clear of the column
  const L = C.ceiling.lamps, lamps = []; for (let x = L.from; x < S - 0.6; x += L.every) for (let z = L.from; z < S - 0.6; z += L.every) lamps.push([x, z]);
  for (const [x, z] of lamps) { add('trim', new THREE.TorusGeometry((L.r + L.trim) / 2, (L.trim - L.r) / 2, 6, 24).scale(1, 1, 0.35).rotateX(Math.PI / 2).translate(x, H, z)); add('lamp', new THREE.CircleGeometry(L.r, 20).rotateX(Math.PI / 2).translate(x, H - 0.002, z)); }
  // the desk: a walnut top on two steel frames with a panel between
  const D = C.desk, [dw, dd, dt] = D.top, deskM = new THREE.Matrix4().copy(roomMatrix(C)).invert().multiply(new THREE.Matrix4().makeRotationY(D.turn * Math.PI / 180).setPosition(D.at[0], 0, D.at[1])), ty = D.height - dt / 2, leg = 0.05, desk = [];
  const put = (k, g, w, h, d, x, y, z) => { add(k, g.applyMatrix4(deskM)); if (w) desk.push(boxOf(w, h, d, x, y, z)); };
  put('walnut', slab(dw, dt, dd, 0, ty, 0, { bevel: D.bevel, cuts: [26, 1, 14] }), dw, dt, dd, 0, ty, 0);
  for (const s of [-1, 1]) { const x = s * (dw / 2 - 0.16), h = D.height - dt; for (const t of [-1, 1]) put('steel', slab(leg, h, leg, x, h / 2, t * (dd / 2 - 0.1), { bevel: 0.003, cuts: [1, 6, 1] }), leg, h, leg, x, h / 2, t * (dd / 2 - 0.1)); for (const y of [leg / 2, h - leg / 2]) put('steel', slab(leg, leg, dd - 0.25, x, y, 0, { bevel: 0.003, cuts: [1, 1, 8] })); }
  put('walnutside', slab(dw - 0.42, 0.36, 0.022, 0, D.height - dt - 0.2, -dd / 2 + 0.16, { bevel: 0.002, cuts: [16, 4, 1] }), dw - 0.42, 0.36, 0.022, 0, D.height - dt - 0.2, -dd / 2 + 0.16);
  // play sheets, each a little curled, and a pen across them
  const [sw, sh] = C.sheets.size; C.sheets.at.forEach(([x, z, turn], i) => { const g = new THREE.PlaneGeometry(sw, sh, 20, 12).rotateX(-Math.PI / 2), p = g.attributes.position, u = g.attributes.uv; for (let k = 0; k < p.count; k++) { const a = p.getX(k) / sw, b = p.getZ(k) / sh; p.setY(k, 0.0012 + i * 0.0016 + 0.016 * Math.max(0, a * (i % 2 ? -1 : 1) + b - 0.42) ** 1.5 + 0.0012 * Math.sin(a * 5 + i * 2) ** 2); u.setX(k, (u.getX(k) + i) / 3); } g.computeVertexNormals(); g.rotateY(turn * Math.PI / 180).translate(x, D.height, z); put('paper', g); });
  const pen = [new THREE.CylinderGeometry(0.0052, 0.0052, 0.11, 14).translate(0, 0.01, 0), new THREE.CylinderGeometry(0.0052, 0.0012, 0.02, 14).translate(0, -0.055, 0), new THREE.CylinderGeometry(0.0046, 0.0052, 0.022, 14).translate(0, 0.076, 0)]; for (const g of pen) put('steel', g.rotateZ(Math.PI / 2 + 0.02).rotateY(0.7).translate(0.02, D.height + 0.0105, 0.22));
  const merged = {}; for (const [k, list] of Object.entries(parts)) { merged[k] = mergeGeometries(list.map((g) => { const q = g.index ? g : g.clone().setIndex([...Array(g.attributes.position.count).keys()]); return q; })); for (const g of list) g.dispose(); }
  return { parts: merged, glass, solids, desk: { matrix: deskM, inverse: deskM.clone().invert(), solids: desk }, lamps };
}
