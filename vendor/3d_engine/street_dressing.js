// What gets put up in a street: posters by the doors, long drapes down the fronts, strings of lanterns over a square, a pocked wall, a
// reviewing stand, sandbags, stacked ammunition boxes and a brass-bound cannon. Vertex colours, one merged mesh for all of it, one
// for the lit lanterns, one textured mesh for the posters, one group per cannon (so it can jump). The look (sizes, colours, poster
// designs) is the kit's: a kit's dressing table goes in as `look`.
//
//   const d = buildStreetDressing({ posters: [{ x, y, z, heading, kind: 'eye' }], drapes: [{ x, y, z, heading, w, h }],
//     strings: [{ a: { x, y, z }, b: { x, y, z }, n: 9 }], cannons: [{ id: 'salute', x, y, z, heading }], ammo: [{ x, y, z, heading }],
//     bags: [{ x, y, z, heading }], poles: [{ x, y, z, h }], walls: [{ x, y, z, heading, w: 6 }], stands: [{ x, y, z, heading }] }, look);
//   scene.add(d.group);   d.cannons.get('salute').fire();   d.update(dt);
import * as THREE from 'three';
import { mergeGeometries as merge } from 'three/addons/utils/BufferGeometryUtils.js';


function posterSheet(C) {
  const POSTERS = C.posters, KINDS = Object.keys(POSTERS);
  if (typeof document === 'undefined') return null; const [w, h] = C.poster.px, c = document.createElement('canvas'); c.width = w * KINDS.length; c.height = h; const x = c.getContext('2d');
  KINDS.forEach((k, i) => {
    const P = POSTERS[k], cx = w / 2; x.save(); x.translate(i * w, 0); x.fillStyle = P.bg; x.fillRect(0, 0, w, h); x.strokeStyle = P.ink; x.lineWidth = 6; x.strokeRect(9, 9, w - 18, h - 18); x.fillStyle = P.ink; x.textAlign = 'center';
    const type = (t, y, size) => { let s = size; do { x.font = `900 ${s}px Impact, "Arial Narrow", "Helvetica Neue", Arial, sans-serif`; s -= 2; } while (x.measureText(t).width > w - 40 && s > 10); x.fillText(t, cx, y); };
    type(P.top, 48, 30); type(P.big, 238, 62); type(P.foot, 274, 20); x.lineWidth = 7; x.lineCap = 'round';
    if (k === 'eye') { x.beginPath(); x.moveTo(34, 118); x.quadraticCurveTo(cx, 56, w - 34, 118); x.quadraticCurveTo(cx, 178, 34, 118); x.stroke(); x.beginPath(); x.arc(cx, 117, 25, 0, 7); x.fill(); x.fillStyle = P.bg; x.beginPath(); x.arc(cx + 8, 109, 7, 0, 7); x.fill(); }
    if (k === 'fist') { x.fillRect(cx - 34, 88, 68, 52); for (let f = 0; f < 4; f++) { x.beginPath(); x.roundRect(cx - 36 + f * 18.5, 70, 16, 44, 6); x.fill(); } x.fillRect(cx - 22, 136, 44, 44); x.fillStyle = P.bg; for (let f = 1; f < 4; f++) x.fillRect(cx - 38 + f * 18.5, 72, 3, 40); }
    if (k === 'sun') { for (let r = 0; r < 16; r++) { x.save(); x.translate(cx, 122); x.rotate((r / 16) * Math.PI * 2); x.fillRect(-4, 38, 8, 24); x.restore(); } x.beginPath(); x.arc(cx, 122, 33, 0, 7); x.fill(); x.fillStyle = P.bg; x.fillRect(cx - 19, 112, 38, 6); x.beginPath(); x.moveTo(cx - 22, 134); x.quadraticCurveTo(cx - 8, 122, cx, 132); x.quadraticCurveTo(cx + 8, 122, cx + 22, 134); x.quadraticCurveTo(cx, 142, cx - 22, 134); x.fill(); }
    if (k === 'silence') { x.beginPath(); x.ellipse(cx, 118, 42, 54, 0, 0, 7); x.fill(); x.fillStyle = P.bg; x.fillRect(cx - 22, 104, 14, 5); x.fillRect(cx + 8, 104, 14, 5); x.fillRect(cx - 6, 118, 12, 58); x.fillStyle = '#b5423a'; x.fillRect(cx - 16, 138, 32, 6); }
    x.globalAlpha = 0.1; x.fillStyle = '#3a2a1a'; for (let s = 0; s < 26; s++) x.fillRect((s * 73) % w, (s * 131) % h, 8 + (s * 17) % 40, 1.5); x.restore();
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

export function buildStreetDressing(plan, C) {
  const KINDS = Object.keys(C.posters);
  const group = new THREE.Group(); group.name = 'street_dressing'; const solid = [], lit = [], sheets = [], own = [];
  const paint = (g, c) => { const k = new THREE.Color(c), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([k.r, k.g, k.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g.index ? g.toNonIndexed() : g; };
  const box = (c, w, h, d, x = 0, y = 0, z = 0) => paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c), tube = (c, r0, r1, h, n = 12) => paint(new THREE.CylinderGeometry(r0, r1, h, n), c);
  const stand = (o, list) => { for (const g of list) solid.push(g.rotateY(o.heading ?? 0).translate(o.x, o.y ?? 0, o.z)); };
  for (const p of plan.posters ?? []) { const P = C.poster, i = Math.max(0, KINDS.indexOf(p.kind ?? 'eye')), s = p.scale ?? 1, g = new THREE.PlaneGeometry(P.w * s, P.h * s), uv = g.attributes.uv; for (let v = 0; v < uv.count; v++) uv.setX(v, (i + uv.getX(v)) / KINDS.length); g.rotateZ(p.tilt ?? 0).translate(0, 0, P.out).rotateY(p.heading ?? 0).translate(p.x, p.y, p.z); sheets.push(g); }
  for (const p of plan.drapes ?? []) { const D = { ...C.drape, ...p }, f = D.w / D.folds, L = []; for (let i = 0; i < D.folds; i++) { const mid = i === 2 || i === 3; L.push(box(mid ? D.stripe : D.base, f, D.h, 0.03, -D.w / 2 + f * (i + 0.5), -D.h / 2, 0.06 + (i % 2) * 0.022)); } L.push(box(D.edge, D.w + 0.12, 0.06, 0.1, 0, 0.02, 0.07), box(D.edge, D.w, 0.05, 0.05, 0, -D.h - 0.02, 0.07)); for (let i = 0; i < 3; i++) L.push(box(D.base, 0.12, 0.12, 0.012, 0, -D.h * (0.25 + i * 0.25), 0.103).rotateZ(0)); stand(D, L); }
  for (const s of plan.strings ?? []) {
    const S = C.string, n = s.n ?? 9, dx = s.b.x - s.a.x, dy = s.b.y - s.a.y, dz = s.b.z - s.a.z, len = Math.hypot(dx, dz), at = (t) => [s.a.x + dx * t, s.a.y + dy * t - S.sag * len * 4 * t * (1 - t), s.a.z + dz * t], h = Math.atan2(dx, dz), seg = n * 2;
    for (let i = 0; i < seg; i++) { const p = at(i / seg), q = at((i + 1) / seg), l = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]); solid.push(box(S.wire, 0.014, 0.014, l).rotateX(-Math.asin((q[1] - p[1]) / l)).rotateY(h).translate((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2)); }
    for (let i = 1; i < n; i++) { const [x, y, z] = at(i / n); lit.push(paint(new THREE.SphereGeometry(S.bulb, 7, 5).scale(1, 1.25, 1), S.colors[i % 3]).translate(x, y - S.bulb * 1.4, z)); solid.push(paint(new THREE.CylinderGeometry(0.035, 0.05, 0.04, 6), S.wire).translate(x, y - 0.02, z)); }
  }
  for (const p of plan.poles ?? []) { const h = p.h ?? 4.6; stand(p, [tube('#5b4630', 0.05, 0.08, h, 8).translate(0, h / 2, 0), box('#8c1f24', 0.5, 0.36, 0.02, 0.3, h - 0.2, 0), paint(new THREE.SphereGeometry(0.08, 8, 6), '#c9a24a').translate(0, h + 0.05, 0)]); }
  for (const a of plan.ammo ?? []) { const A = C.ammo, crate = (x, y, z, t) => [box(A.color, 0.9, 0.34, 0.45, 0, y + 0.17, 0).rotateY(t).translate(x, 0, z), ...[-0.3, 0.3].map((u) => box(A.band, 0.06, 0.36, 0.47, u, y + 0.17, 0).rotateY(t).translate(x, 0, z)), box(A.letter, 0.34, 0.09, 0.005, 0, y + 0.19, 0.228).rotateY(t).translate(x, 0, z)]; stand(a, [...crate(0, 0, 0, 0), ...crate(1.0, 0, 0.06, 0.12), ...crate(0.45, 0.35, 0.02, -0.08), ...(a.tall ? crate(0.5, 0.7, 0, 0.2) : [])]); }
  for (const b of plan.bags ?? []) { // sandbags: soft pillows in staggered courses, each a little different
    const G = { ...C.bags, ...b }, bw = G.w / G.perRow, L = []; for (let r = 0; r < G.rows; r++) for (let i = 0; i < G.perRow - (r % 2); i++) { const g = new THREE.SphereGeometry(1, 10, 7), p = g.attributes.position, k = (i * 7 + r * 13) % 5, sq = (v, e) => Math.sign(v) * Math.abs(v) ** e; for (let v = 0; v < p.count; v++) p.setXYZ(v, sq(p.getX(v), 0.55) * (bw / 2 + 0.015), sq(p.getY(v), 0.7) * G.rise * 0.56, sq(p.getZ(v), 0.6) * G.d / 2); g.computeVertexNormals(); g.rotateZ((k - 2) * 0.025).rotateY((k - 2) * 0.04).translate(-G.w / 2 + bw * (i + 0.5 + (r % 2) / 2), G.rise * (r + 0.5), 0); L.push(paint(g, G.colors[(i + r * 2) % G.colors.length])); } stand(b, L);
  }
  for (const w of plan.walls ?? []) {
    const W = { ...C.wall, ...w }, L = [box(W.color, W.w, W.h, W.d, 0, W.h / 2, 0), box(W.brick, W.w + 0.1, 0.14, W.d + 0.1, 0, W.h + 0.07, 0)];
    for (let i = 0; i < 9; i++) L.push(box(W.brick, 0.42, 0.16, 0.012, -W.w / 2 + 0.4 + ((i * 1.37) % (W.w - 0.8)), 0.3 + ((i * 0.83) % (W.h - 0.5)), W.d / 2 + 0.004)); // plaster gone to brick
    for (let i = 0; i < W.pocks; i++) { const u = Math.sin(i * 12.9898) * 43758.5453, r = u - Math.floor(u), v = Math.sin(i * 78.233) * 12543.21, q = v - Math.floor(v), x = ((i % 3) - 1) * W.w * 0.26 + (r - 0.5) * 1.0; L.push(tube(i % 4 ? '#6b5642' : '#4a3a2e', 0.02 + q * 0.025, 0.02 + q * 0.025, 0.012, 6).rotateX(Math.PI / 2).translate(x, 0.95 + (q * 7 % 1) * 0.75, W.d / 2 + 0.008)); }
    stand(W, L);
  }
  for (const s of plan.stands ?? []) { const S = { ...C.stand, ...s }, L = [box(S.color, S.w, 0.08, S.d, 0, S.h, 0), box('#5a4129', S.w - 0.1, S.h - 0.04, S.d - 0.1, 0, (S.h - 0.04) / 2, 0)]; for (let i = 0; i < 8; i++) L.push(box(i % 2 ? S.rail : '#efe4c8', S.w / 8, S.h * 0.75, 0.03, -S.w / 2 + (i + 0.5) * (S.w / 8), S.h * 0.55, S.d / 2 + 0.01)); for (const x of [-1, 1]) for (const z of [-1, 1]) L.push(box(S.color, 0.07, 1.0, 0.07, x * (S.w / 2 - 0.05), S.h + 0.5, z * (S.d / 2 - 0.05))); L.push(box(S.color, S.w, 0.06, 0.07, 0, S.h + 1.0, S.d / 2 - 0.05)); for (const x of [-1, 1]) L.push(box(S.color, 0.07, 0.06, S.d, x * (S.w / 2 - 0.05), S.h + 1.0, 0)); for (let i = 0; i < 3; i++) L.push(box('#6b4c30', 1.0, (S.h / 3) * (3 - i) - 0.05, 0.28, 0, ((S.h / 3) * (3 - i) - 0.05) / 2, -S.d / 2 - 0.14 - i * 0.28)); stand(S, L); }
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }), glow = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }), paper = new THREE.MeshStandardMaterial({ map: posterSheet(C), roughness: 0.95 }); own.push(mat, glow, paper);
  const add = (l, m, name, to = group) => { if (!l.length) return null; const o = new THREE.Mesh(merge(l), m); o.name = name; o.castShadow = m === mat; o.receiveShadow = m !== glow; to.add(o); for (const g of l) g.dispose(); return o; };
  add(solid, mat, 'dressing_solid'); add(lit, glow, 'dressing_lanterns'); add(sheets, paper, 'dressing_posters');
  const cannons = new Map();
  for (const c of plan.cannons ?? []) {
    const K = C.cannon, g = new THREE.Group(), gun = new THREE.Group(); g.name = `cannon_${c.id}`; g.position.set(c.x, c.y ?? 0, c.z); g.rotation.y = c.heading ?? 0; g.add(gun); // it points along +z
    const L = [tube(K.iron, 0.13, 0.19, 1.75, 14).rotateX(Math.PI / 2).translate(0, 0.98, 0.45), tube(K.iron, 0.165, 0.165, 0.12, 14).rotateX(Math.PI / 2).translate(0, 0.98, 1.3), tube('#0c0c0d', 0.085, 0.085, 0.02, 12).rotateX(Math.PI / 2).translate(0, 0.98, 1.365), ...[-0.35, 0.1, 0.62].map((z) => tube(K.brass, 0.2 - (z + 0.35) * 0.03, 0.2 - (z + 0.35) * 0.03, 0.07, 14).rotateX(Math.PI / 2).translate(0, 0.98, z)), paint(new THREE.SphereGeometry(0.1, 8, 6), K.brass).translate(0, 0.98, -0.5),
      ...[-0.27, 0.27].flatMap((x) => [box(K.wood, 0.1, 0.34, 1.0, x, 0.78, 0.0), box(K.wood, 0.1, 0.2, 1.3, 0, 0, 0).rotateX(-0.42).translate(x * 0.8, 0.46, -0.95)]), box(K.wood, 0.5, 0.1, 0.12, 0, 0.7, 0.3), tube(K.iron, 0.05, 0.05, 1.3, 8).rotateZ(Math.PI / 2).translate(0, 0.58, 0.05)];
    for (const x of [-0.58, 0.58]) { L.push(paint(new THREE.TorusGeometry(0.52, 0.055, 6, 20), K.wood).rotateY(Math.PI / 2).translate(x, 0.58, 0.05), paint(new THREE.TorusGeometry(0.565, 0.02, 4, 20), K.iron).rotateY(Math.PI / 2).translate(x, 0.58, 0.05), tube(K.brass, 0.1, 0.1, 0.16, 10).rotateZ(Math.PI / 2).translate(x, 0.58, 0.05)); for (let i = 0; i < 5; i++) L.push(box(K.wood, 0.05, 1.0, 0.055).rotateX((i / 5) * Math.PI).translate(x, 0.58, 0.05)); }
    for (let i = 0; i < 6; i++) L.push(paint(new THREE.SphereGeometry(0.1, 8, 6), K.iron).translate(1.05 + (i % 3) * 0.2 + (i > 4 ? -0.1 : 0), i < 3 ? 0.1 : i < 5 ? 0.27 : 0.43, -0.5 + (i < 3 ? 0 : 0.02))); // shot
    add(L, mat, 'cannon', gun); group.add(g); let back = 0, tip = 0, burst = false;
    cannons.set(c.id, { group: g, muzzle: () => gun.localToWorld(new THREE.Vector3(0, 0.98, 1.42)), get burst() { return burst; }, fire() { back = K.recoil; }, blow() { burst = true; back = K.recoil * 1.5; }, update(dt) { back = Math.max(0, back - (dt / K.back) * K.recoil); if (burst) tip = Math.min(1, tip + dt * 3.2); gun.position.z = -back; gun.rotation.set(-tip * 0.35, tip * 0.5, tip * 0.42); } });
  }
  return { group, cannons, update(dt) { for (const c of cannons.values()) c.update(dt); }, dispose() { group.removeFromParent(); group.traverse((o) => o.geometry?.dispose()); for (const m of own) { m.map?.dispose(); m.dispose(); } } };
}
