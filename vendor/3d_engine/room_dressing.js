// The finish on a built room: skirting and rail, panelling, curtains at the windows, framed pictures, rugs, wall lights, a
// chandelier. buildInterior() makes the shell and the furniture; this hangs the rest on it. What hangs on a wall is a child of
// that wall's mesh, so when a camera fades a wall its pictures can go with it (`wallThings`). Vertex colours, one mesh per wall
// (with its own material, so fading one wall leaves the rest solid) plus one for the floor and one for the ceiling.
//
//   const room = buildInterior('dining', spec, mats, 11);
//   dressRoom(room, { panel: { h: 0.8, color: '#5a3520' }, rail: '#c9a24a', curtains: '#7a1f24', rugs: [{ x: 0, z: 0, w: 5, d: 3 }],
//     doors: [{ wall: 'right', u: -1 }], pictures: [{ wall: 'back', u: 0, kind: 'portrait' }], sconces: [{ wall: 'left', u: 1 }], chandeliers: [{ x: 0, z: 0 }] });
//   wallThings(room.group, (wall) => wall.material.opacity > 0.6);   // each frame, if walls fade
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const DRESSING = {
  gap: 0.012, skirting: 0.14, railY: 2.55, cornice: 0.12, // metres
  picture: { w: 0.8, h: 1.0, y: 1.75, frame: 0.07, gold: '#b08a3c' }, curtain: { side: 0.34, over: 0.22, folds: 5, depth: 0.09 },
  door: { w: 0.95, h: 2.1, color: '#4a2f1d', trim: '#6e4a2c', knob: '#c9a24a' }, // an inner door, shut, to somewhere the game takes you
  rug: { color: '#7a2323', border: '#c39a52', inner: '#2f2a3a', y: 0.004 }, sconce: { y: 1.95 }, chandelier: { r: 0.55, drop: 0.75, arms: 8 }, light: '#ffd9a0',
};
const WALLS = { back: 'z', front: 'z', left: 'x', right: 'x' };
const paint = (g, c) => { const k = new THREE.Color(c), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([k.r, k.g, k.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g.index ? g.toNonIndexed() : g; };
const box = (c, sx, sy, sz, x, y, z) => paint(new THREE.BoxGeometry(sx, sy, sz).translate(x, y, z), c);
const cyl = (c, r0, r1, h, x, y, z, n = 10) => paint(new THREE.CylinderGeometry(r0, r1, h, n).translate(x, y, z), c);

/** A wall's own frame: u along it (room x or z), y up, out: metres off its inner face. Returns (u, y, out) -> [x, y, z] and the turn. */
export function wallFrame(size, wall, t = 0.15) {
  const hx = size.w / 2 - t, hz = size.d / 2 - t;
  return wall === 'back' ? { at: (u, y, o) => [u, y, -hz + o], turn: 0, len: hx * 2 } : wall === 'front' ? { at: (u, y, o) => [u, y, hz - o], turn: Math.PI, len: hx * 2 }
    : wall === 'left' ? { at: (u, y, o) => [-hx + o, y, u], turn: Math.PI / 2, len: hz * 2 } : { at: (u, y, o) => [hx - o, y, u], turn: -Math.PI / 2, len: hz * 2 };
}
/** The stretches of a wall left when gaps [[u0, u1]] are cut out. Pure. */
export function stretches(len, gaps) { const out = []; let u = -len / 2; for (const [a, b] of [...gaps].sort((p, q) => p[0] - q[0])) { if (a > u + 0.02) out.push([u, a]); u = Math.max(u, b); } if (u < len / 2 - 0.02) out.push([u, len / 2]); return out; }

// pictures are drawn flat in the wall's frame, then turned: each part [color, x, y, w, h, layer] or a disc
const PICTURES = {
  portrait: (w, h) => [['#2b231c', 0, 0, w, h], ['#3d3326', 0, h * 0.16, w * 0.8, h * 0.6], ['#2f3f2c', 0, -h * 0.32, w * 0.74, h * 0.36], ['#b98d6a', 0, h * 0.12, w * 0.24, h * 0.27], ['#1d1712', 0, h * 0.25, w * 0.28, h * 0.08], ['#c9a24a', -w * 0.2, -h * 0.24, w * 0.12, h * 0.05], ['#a3262b', w * 0.05, -h * 0.3, w * 0.07, h * 0.3]],
  landscape: (w, h) => [['#9db7c4', 0, h * 0.2, w, h * 0.6], ['#e3c99a', 0, h * 0.02, w, h * 0.12], ['#6f7f5a', 0, -h * 0.14, w, h * 0.24], ['#4c5b3a', 0, -h * 0.36, w, h * 0.28], ['#5d6b78', w * 0.18, h * 0.12, w * 0.4, h * 0.2], ['#3c4a30', -w * 0.3, -h * 0.08, w * 0.12, h * 0.34]],
  map: (w, h) => [['#d8c79c', 0, 0, w, h], ['#7fa0ab', -w * 0.36, 0, w * 0.2, h * 0.94], ['#a9b07c', w * 0.12, h * 0.2, w * 0.5, h * 0.36], ['#b99a68', w * 0.1, -h * 0.22, w * 0.56, h * 0.34], ['#8a2b22', w * 0.05, 0, w * 0.62, h * 0.015], ['#8a2b22', w * 0.12, 0, w * 0.015, h * 0.8]],
  notice: (w, h) => [['#e6dcc0', 0, 0, w, h], ['#2a2420', 0, h * 0.33, w * 0.7, h * 0.12], ...[0.1, 0.0, -0.1, -0.2, -0.3].map((y) => ['#6b6255', 0, h * y, w * 0.72, h * 0.03])],
};
export const PICTURE_KINDS = Object.freeze(Object.keys(PICTURES));

/** Dress a room buildInterior() returned. plan: see the top of the file; every part optional. Returns { meshes, dispose }. */
export function dressRoom(room, plan = {}, C = DRESSING) {
  const { size, group } = room, wallsOut = {}, mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }), lit = new THREE.MeshStandardMaterial({ color: C.light, emissive: C.light, emissiveIntensity: 1.6 }), meshes = [];
  const parts = (w) => (wallsOut[w] ??= { solid: [], lit: [] }), door = room.door, wins = room.windows ?? [];
  const onWall = (w, g, u, y, o) => { const F = wallFrame(size, w), [x, yy, z] = F.at(u, y, o); g.rotateY(F.turn).translate(x, yy, z); return g; };
  for (const w of Object.keys(WALLS)) {
    if (plan.skip?.includes(w)) continue;
    const F = wallFrame(size, w), gaps = w === 'front' ? [[door.x - door.width / 2 - 0.1, door.x + door.width / 2 + 0.1]] : [], shut = (plan.doors ?? []).filter((q) => q.wall === w).map((q) => { const D = { ...C.door, ...q }; return [D.u - D.w / 2 - 0.08, D.u + D.w / 2 + 0.08]; }), P = parts(w).solid, put = (c, u0, u1, y, h, d) => { P.push(onWall(w, box(c, u1 - u0, h, d, 0, 0, 0), (u0 + u1) / 2, y, d / 2)); };
    for (const [a, b] of stretches(F.len, [...gaps, ...shut])) {
      if (plan.skirting !== false) put(plan.skirting ?? plan.rail ?? '#4a3322', a, b, C.skirting / 2, C.skirting, 0.03);
      if (plan.panel) { const { h, color, edge = plan.rail ?? color } = plan.panel, n = Math.max(1, Math.round((b - a) / 0.85)), s = (b - a) / n; put(color, a, b, h / 2, h, 0.02); put(edge, a, b, h, 0.05, 0.05); for (let i = 0; i < n; i++) { const m = a + (i + 0.5) * s; put(edge, m - s * 0.38, m + s * 0.38, h * 0.84, 0.02, 0.032); put(edge, m - s * 0.38, m + s * 0.38, h * 0.26, 0.02, 0.032); put(edge, m - s * 0.38, m - s * 0.38 + 0.02, h * 0.55, h * 0.58, 0.032); put(edge, m + s * 0.38 - 0.02, m + s * 0.38, h * 0.55, h * 0.58, 0.032); } }
    }
    if (plan.rail) { put(plan.rail, -F.len / 2, F.len / 2, size.h - C.cornice / 2, C.cornice, 0.09); if (size.h > C.railY + 0.4) for (const [a, b] of stretches(F.len, wins.filter((x) => x.wall === w && x.top > C.railY).map((x) => [x.u - x.w / 2, x.u + x.w / 2]))) put(plan.rail, a, b, C.railY, 0.035, 0.03); }
    if (plan.curtains) for (const x of wins.filter((v) => v.wall === w)) {
      const K = C.curtain, top = Math.min(size.h - 0.15, x.top + K.over), low = Math.max(0.05, x.sill - 0.25), dark = `#${new THREE.Color(plan.curtains).multiplyScalar(0.72).getHexString()}`;
      for (const s of [-1, 1]) for (let i = 0; i < K.folds; i++) { const u = x.u + s * (x.w / 2 - 0.02 + (i - 1) * (K.side / K.folds)); P.push(onWall(w, cyl(i % 2 ? plan.curtains : dark, 0.036, 0.05, top - low, 0, 0, 0, 7), u, (top + low) / 2, K.depth)); }
      P.push(onWall(w, box(plan.curtains, x.w + K.side * 2, 0.24, 0.14, 0, 0, 0), x.u, top - 0.04, 0.09)); P.push(onWall(w, box(plan.rail ?? C.picture.gold, x.w + K.side * 2 + 0.04, 0.035, 0.16, 0, 0, 0), x.u, top + 0.09, 0.09));
    }
  }
  for (const q of plan.doors ?? []) { // leaf, two sunk panels, frame, knob
    const D = { ...C.door, ...q }, P = parts(D.wall).solid, put = (c, x, y, w, h, d) => P.push(onWall(D.wall, box(c, w, h, d, x, 0, 0), D.u, y, d / 2)), dark = `#${new THREE.Color(D.color).multiplyScalar(0.7).getHexString()}`;
    put(D.color, 0, D.h / 2, D.w, D.h, 0.05); for (const y of [0.3, 0.74]) { put(dark, 0, D.h * y, D.w * 0.66, D.h * 0.33, 0.056); put(D.color, 0, D.h * y, D.w * 0.56, D.h * 0.28, 0.062); }
    for (const x of [-1, 1]) put(D.trim, x * (D.w / 2 + 0.05), D.h / 2, 0.1, D.h, 0.09); put(D.trim, 0, D.h + 0.05, D.w + 0.24, 0.12, 0.1); P.push(onWall(D.wall, paint(new THREE.SphereGeometry(0.035, 8, 6).translate(D.w * 0.4, 0, 0), D.knob), D.u, D.h * 0.47, 0.09));
  }
  for (const q of plan.pictures ?? []) {
    const Q = { ...C.picture, ...q }, draw = PICTURES[Q.kind ?? 'landscape'], P = parts(Q.wall).solid, F = Q.frame; let k = 0;
    P.push(onWall(Q.wall, box(Q.gold, Q.w + F * 2, Q.h + F * 2, 0.045, 0, 0, 0), Q.u, Q.y, C.gap + 0.02));
    for (const [c, x, y, w, h] of draw(Q.w, Q.h)) P.push(onWall(Q.wall, box(c, w, h, 0.004, x, y, 0), Q.u, Q.y, C.gap + 0.046 + 0.0035 * k++));
  }
  for (const s of plan.sconces ?? []) { const y = s.y ?? C.sconce.y, brass = plan.brass ?? C.picture.gold; parts(s.wall).solid.push(onWall(s.wall, box(brass, 0.1, 0.24, 0.03, 0, 0, 0), s.u, y - 0.08, 0.02), onWall(s.wall, box(brass, 0.025, 0.025, 0.14, 0, 0, 0), s.u, y - 0.1, 0.09)); parts(s.wall).lit.push(onWall(s.wall, cyl('#ffffff', 0.075, 0.045, 0.16, 0, 0, 0), s.u, y, 0.15)); }
  const floor = [], ceil = [], ceilLit = [];
  for (const r of plan.rugs ?? []) { const Q = { ...C.rug, ...r }, at = (c, w, d, y) => floor.push(box(c, w, 0.008, d, Q.x, y, Q.z)); at(Q.border, Q.w, Q.d, Q.y); at(Q.color, Q.w - 0.16, Q.d - 0.16, Q.y + 0.003); at(Q.border, Q.w - 0.62, Q.d - 0.62, Q.y + 0.006); at(Q.inner, Q.w - 0.7, Q.d - 0.7, Q.y + 0.009); for (const i of [-1, 0, 1]) { const g = box(Q.border, 0.42, 0.008, 0.42, 0, 0, 0); g.rotateY(Math.PI / 4).translate(Q.x + i * Q.w * 0.25, Q.y + 0.012, Q.z); floor.push(g); } }
  for (const c of plan.chandeliers ?? []) {
    const Q = { ...C.chandelier, ...c }, y = size.h - Q.drop, brass = plan.brass ?? C.picture.gold, g = new THREE.TorusGeometry(Q.r, 0.022, 6, 28).rotateX(Math.PI / 2).translate(Q.x, y, Q.z);
    ceil.push(paint(g, brass), cyl(brass, 0.014, 0.014, Q.drop, Q.x, y + Q.drop / 2, Q.z, 6), cyl(brass, 0.05, 0.12, 0.2, Q.x, y - 0.03, Q.z), cyl(brass, 0.12, 0.06, 0.05, Q.x, size.h - 0.025, Q.z));
    for (let i = 0; i < Q.arms; i++) { const a = (i / Q.arms) * Math.PI * 2, x = Q.x + Math.cos(a) * Q.r, z = Q.z + Math.sin(a) * Q.r; if (i % 2 === 0) { const b = box(brass, Q.r, 0.018, 0.018, Q.r / 2, 0, 0); b.rotateY(-a).translate(Q.x, y, Q.z); ceil.push(b); } ceil.push(cyl('#efe6d2', 0.018, 0.018, 0.1, x, y + 0.06, z, 6)); ceilLit.push(cyl('#ffffff', 0.004, 0.022, 0.07, x, y + 0.145, z, 6)); }
  }
  const add = (list, m, parent, name, shadow) => { if (!list.length) return; const own = m.clone(), o = new THREE.Mesh(mergeGeometries(list), own); o.name = name; o.receiveShadow = m === mat; o.castShadow = shadow; parent.add(o); meshes.push(o); for (const g of list) g.dispose(); };
  for (const [w, p] of Object.entries(wallsOut)) { const wall = group.getObjectByName(`wall_${w}`) ?? group; add(p.solid, mat, wall, `dressing_${w}`, false); add(p.lit, lit, wall, `dressing_${w}_lit`, false); }
  add(floor, mat, group, 'dressing_floor', false); add(ceil, mat, group, 'dressing_ceiling', false); add(ceilLit, lit, group, 'dressing_ceiling_lit', false);
  return { meshes, dispose() { for (const o of meshes) { o.removeFromParent(); o.geometry.dispose(); o.material.dispose(); } mat.dispose(); lit.dispose(); } };
}
/** Show or hide what hangs on each wall: keep(wallMesh) -> bool. Call it after the walls' fades are set. */
export function wallThings(group, keep) { for (const o of group.children) if (o.isMesh && o.name.startsWith('wall_')) { const on = keep(o); for (const c of o.children) c.visible = on; } }
