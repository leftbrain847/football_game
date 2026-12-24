// Leaves for trees, bushes and hedges: small cards of leaves spread over a rounded crown, lit as one soft mass (each card's
// normals point out from the middle), so a crown reads as foliage at street distance for a few hundred triangles. The leaf
// picture is drawn in code; where there is no canvas the cards are plain. Swap it in for a low-poly crown, or plant bushes.
//
//   const leaf = leafMaterial();   crownMesh.geometry = leafyCrown({ r: 1.6, y: 3.2 });   crownMesh.material = leaf;
//   scene.add(plantBushes([{ x, y, z, w: 1.4, h: 1.0, d: 1.0 }], leaf));
import * as THREE from 'three';

export const FOLIAGE = { cards: 110, size: 0.62, squash: 0.86, lumps: 0.24, px: 128, leaves: 46, greens: ['#5f8a3a', '#4c7a35', '#739a48', '#3f6a30', '#86a552'], flower: '#c9443f', alphaTest: 0.42, core: 0.7 };
const rnd = (seed) => { let s = seed * 9301 + 49297; return () => { s = (s * 9301 + 49297) % 233280; return s / 233280; }; };

/** Leaf cards over an ellipsoid with a dark core, base at y - r. { r | rx, ry, rz, y, cards, size, seed }. Pure geometry (position, normal, uv, color). */
export function leafyCrown(o = {}, C = FOLIAGE) {
  const rx = o.rx ?? o.r ?? 1, rz = o.rz ?? o.r ?? 1, ry = o.ry ?? (o.r ?? 1) * C.squash, y0 = o.y ?? 0, n = o.cards ?? C.cards, size = o.size ?? C.size, R = rnd(o.seed ?? 3), pos = [], nor = [], uv = [], col = [];
  const N = new THREE.Vector3(), U = new THREE.Vector3(), V = new THREE.Vector3(), P = new THREE.Vector3(), Q = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < n; i++) {
    const h = 1 - 2 * ((i + 0.5) / n), a = i * 2.39996 + R() * 0.5, rr = Math.sqrt(1 - h * h); N.set(Math.cos(a) * rr, h, Math.sin(a) * rr); const lump = 1 - C.lumps * R(), s = size * (0.75 + R() * 0.55), shade = 0.62 + 0.38 * (h * 0.5 + 0.5) - R() * 0.12;
    P.set(N.x * rx * lump, y0 + N.y * ry * lump, N.z * rz * lump); Q.copy(N).add(new THREE.Vector3(R() - 0.5, R() - 0.5, R() - 0.5).multiplyScalar(1.1)).normalize(); U.crossVectors(Math.abs(Q.y) > 0.95 ? V.set(1, 0, 0) : up, Q).normalize(); V.crossVectors(Q, U); const t = R() * 6.28, c = Math.cos(t), sn = Math.sin(t), ux = U.clone().multiplyScalar(c).addScaledVector(V, sn), vx = V.clone().multiplyScalar(c).addScaledVector(U, -sn);
    for (const [p, q] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) { pos.push(P.x + (ux.x * p + vx.x * q) * s / 2, P.y + (ux.y * p + vx.y * q) * s / 2, P.z + (ux.z * p + vx.z * q) * s / 2); nor.push(N.x, Math.max(-0.2, N.y) + 0.25, N.z); uv.push(p * 0.5 + 0.5, q * 0.5 + 0.5); col.push(shade, shade, shade); }
  }
  const core = new THREE.IcosahedronGeometry(1, 1), cp = core.attributes.position, cn = core.attributes.normal; // the shade inside, so no sky shows through the middle
  for (let i = 0; i < cp.count; i++) { pos.push(cp.getX(i) * rx * C.core, y0 + cp.getY(i) * ry * C.core, cp.getZ(i) * rz * C.core); nor.push(cn.getX(i), cn.getY(i), cn.getZ(i)); uv.push(0.5, 0.5); col.push(0.34, 0.36, 0.32); } core.dispose();
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return g;
}
/** The leaf cards' material. tint multiplies the drawn greens; flowers: a few blossoms among the leaves. */
export function leafMaterial({ tint = '#ffffff', flowers = false, seed = 5 } = {}, C = FOLIAGE) {
  let map = null;
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas'); c.width = c.height = C.px; const x = c.getContext('2d'), R = rnd(seed), S = C.px;
    const leaf = (cx, cy, a, l, color) => { x.save(); x.translate(cx, cy); x.rotate(a); x.fillStyle = color; x.beginPath(); x.moveTo(-l / 2, 0); x.quadraticCurveTo(0, -l * 0.36, l / 2, 0); x.quadraticCurveTo(0, l * 0.36, -l / 2, 0); x.fill(); x.strokeStyle = 'rgba(20,30,10,.35)'; x.lineWidth = 1; x.beginPath(); x.moveTo(-l / 2, 0); x.lineTo(l / 2, 0); x.stroke(); x.restore(); };
    x.fillStyle = C.greens[3]; x.beginPath(); x.arc(S / 2, S / 2, S * 0.17, 0, 7); x.fill(); // the uv middle is solid: the core samples it
    for (let i = 0; i < C.leaves; i++) { const r = S * 0.4 * Math.sqrt(R()), a = R() * 6.28; leaf(S / 2 + Math.cos(a) * r, S / 2 + Math.sin(a) * r, a + (R() - 0.5) * 1.6, S * (0.17 + R() * 0.1), C.greens[Math.floor(R() * C.greens.length)]); }
    if (flowers) for (let i = 0; i < 5; i++) { const r = S * 0.34 * Math.sqrt(R()), a = R() * 6.28, cx = S / 2 + Math.cos(a) * r, cy = S / 2 + Math.sin(a) * r; for (let k = 0; k < 5; k++) { x.fillStyle = C.flower; x.beginPath(); x.arc(cx + Math.cos(k * 1.257) * 4.5, cy + Math.sin(k * 1.257) * 4.5, 4.2, 0, 7); x.fill(); } x.fillStyle = '#ffd86a'; x.beginPath(); x.arc(cx, cy, 2.6, 0, 7); x.fill(); }
    map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 2;
  }
  return new THREE.MeshStandardMaterial({ color: tint, map, alphaTest: map ? C.alphaTest : 0, side: THREE.DoubleSide, roughness: 0.95, vertexColors: true });
}
/** Bushes in one instanced mesh. list: [{ x, y, z, w, h, d, heading }] (metres). */
export function plantBushes(list, material, C = FOLIAGE) {
  const g = leafyCrown({ rx: 0.5, rz: 0.5, ry: 0.5, y: 0.46, cards: 64, size: 0.42, seed: 11 }, C), m = new THREE.InstancedMesh(g, material, Math.max(1, list.length)), M = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0); m.count = list.length; m.name = 'bushes';
  list.forEach((b, i) => m.setMatrixAt(i, M.compose(new THREE.Vector3(b.x, b.y ?? 0, b.z), q.setFromAxisAngle(up, (b.heading ?? 0)), new THREE.Vector3(b.w ?? 1, b.h ?? 1, b.d ?? 1)))); m.instanceMatrix.needsUpdate = true; m.computeBoundingSphere(); return m;
}
