// A staircase to look at and to walk on: treads with a rounded nosing, risers, a closed string, turned balusters under a moulded handrail that follows the flight,
// newel posts with caps, a carpet runner held by brass rods. Two flights with a half landing (a dog-leg), or one straight flight.
//
//   const S = staircase({ rise: 5, width: 1.3, turn: 'left' });      // { geometry: { slot: BufferGeometry }, ramps, plan, size }
//   for (const [slot, g] of Object.entries(S.geometry)) group.add(new Mesh(g, materials[slot]));    // tread riser string rail baluster carpet rod under
//   createFloors({ bounds, floors, ramps: S.ramps });                // src/floors.js: the same staircase to walk on (a line through the middles of the treads)
//
// Frame: you start at the origin at the foot of the first flight, in its middle, and climb towards +z. The second flight comes back beside it on the side `turn` says ('left': -x, 'right': +x).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const STAIRCASE = {
  riser: 0.178, run: 0.28, landing: 1.5, gap: 0.1, // m: the most a step rises, how deep it is, the half landing's depth, the gap between flights
  tread: { t: 0.036, nose: 0.032, over: 0.03 }, string: { t: 0.05, h: 0.3 }, rail: { h: 0.94, w: 0.066, t: 0.06 }, baluster: { r: 0.019, each: 2 }, newel: { w: 0.115, h: 1.16, cap: 0.075 }, carpet: { w: 0.62, t: 0.01, rod: 0.007 },
};
const AT = (g, x, y, z) => g.translate(x, y, z), box = (w, h, d, x, y, z) => AT(new THREE.BoxGeometry(w, h, d), x, y, z);
/** World-metre UVs by the way each face looks; grain along the longest side. */
function metre(g, long = 'x') { const P = g.attributes.position, N = g.attributes.normal, U = new Float32Array(P.count * 2); for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i), ax = Math.abs(N.getX(i)), ay = Math.abs(N.getY(i)), az = Math.abs(N.getZ(i)); const [u, v] = ay >= ax && ay >= az ? [x, z] : ax >= az ? [z, y] : [x, y]; U[i * 2] = long === 'x' ? u : v; U[i * 2 + 1] = long === 'x' ? v : u; } g.setAttribute('uv', new THREE.BufferAttribute(U, 2)); return g; }
const plain = (g) => { const q = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(q.attributes)) if (!['position', 'normal', 'uv'].includes(k)) q.deleteAttribute(k); return q; };

/** Steps and heights only. Pure: { steps: [n1, n2], h, runs: [m, m], landing, height } */
export function stairPlan({ rise, width = 1.3, straight = false, turn = 'left' }, C = STAIRCASE) { let n = Math.ceil(rise / C.riser); if (!straight && n % 2) n++; const h = rise / n, a = straight ? n : n / 2, b = n - a, len = (q) => Math.max(0, q - 1) * C.run, s = turn === 'left' ? -1 : 1, off = s * (width + C.gap); return { n, h, a, b, rise, width, straight, side: s, off, run1: len(a), run2: len(b), landing: C.landing, depth: len(a) + (straight ? 0 : C.landing) }; }

export function staircase(o, C = STAIRCASE) {
  const P = stairPlan(o, C), W = P.width, parts = {}, add = (slot, g) => (parts[slot] ??= []).push(plain(g)), T = C.tread, H = P.h;
  const tread = (w, d) => { const s = new THREE.Shape(), r = T.t / 2; s.moveTo(0, 0); s.lineTo(d, 0); s.absarc(d, r, r, -Math.PI / 2, Math.PI / 2, false); s.lineTo(0, T.t); s.closePath(); const g = new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: false, curveSegments: 5 }); g.rotateY(Math.PI / 2).translate(-w / 2, 0, 0); return g; }; // x across, the nose towards -z
  /** One flight of n risers from (x, y0, z0), going dir (+1: +z). The last riser lands on the floor above, so it has n - 1 treads. */
  const flight = (n, x, y0, z0, dir) => {
    const len = (n - 1) * C.run, slope = H / C.run, L = Math.hypot(len, (n - 1) * H);
    for (let k = 0; k < n; k++) { const z = z0 + dir * k * C.run, y = y0 + k * H; add('riser', metre(box(W - 0.02, H - (k < n - 1 ? T.t : 0), 0.02, x, y + (H - (k < n - 1 ? T.t : 0)) / 2, z + dir * 0.01)));
      if (k < n - 1) { const g = tread(W, C.run + T.over); if (dir < 0) g.rotateY(Math.PI); AT(g, x, y + H - T.t, z + dir * C.run); add('tread', metre(g)); add('carpet', metre(box(C.carpet.w, C.carpet.t, C.run + T.over, x, y + H + C.carpet.t / 2, z + dir * (C.run / 2 - T.over / 2)))); }
      add('carpet', metre(box(C.carpet.w, H - T.t * (k < n - 1 ? 1 : 0), C.carpet.t, x, y + (H - T.t * (k < n - 1 ? 1 : 0)) / 2, z - dir * C.carpet.t / 2))); if (k) { const rod = new THREE.CylinderGeometry(C.carpet.rod, C.carpet.rod, C.carpet.w + 0.08, 6).rotateZ(Math.PI / 2); add('rod', AT(rod, x, y + 0.014, z - dir * 0.018)); } }
    // closed strings each side: a board on the slope, square to the flight, its foot and head cut upright
    for (const s of [-1, 1]) { const q = new THREE.Shape(), e = C.string.h; q.moveTo(0, y0 - 0.0); q.lineTo(0, y0 + H + 0.05); q.lineTo(len, y0 + n * H + 0.05); q.lineTo(len, y0 + n * H - e); q.lineTo(Math.max(0, (e - H) / slope), y0); q.closePath(); const g = new THREE.ExtrudeGeometry(q, { depth: C.string.t, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 1 }); g.rotateY(-Math.PI / 2); if (dir < 0) g.scale(1, 1, -1), flip(g); AT(g, x + s * (W / 2) + C.string.t / 2 + (s < 0 ? -0.0 : 0), 0, z0); add('string', metre(g, 'y')); }
    const under = new THREE.PlaneGeometry(W, L).rotateX(Math.PI / 2 - Math.atan(slope) * 1); if (dir < 0) under.rotateY(Math.PI); AT(under, x, y0 + (n * H) / 2 - C.string.h + H * 0.5 + 0.06, z0 + (dir * len) / 2); add('under', metre(under)); return { x, y0, z0, dir, n, len };
  };
  const flip = (g) => { const I = g.index; if (I) { for (let i = 0; i < I.count; i += 3) { const a = I.getX(i); I.setX(i, I.getX(i + 1)); I.setX(i + 1, a); } } else { const p = g.attributes; for (const k of Object.keys(p)) { const A = p[k], n = A.itemSize; for (let i = 0; i < A.count; i += 3) for (let c = 0; c < n; c++) { const a = A.array[i * n + c]; A.array[i * n + c] = A.array[(i + 1) * n + c]; A.array[(i + 1) * n + c] = a; } } } };
  const turned = (h) => { const r = C.baluster.r, q = [[r * 1.1, 0], [r * 1.1, 0.11], [r * 0.65, 0.125], [r * 1.25, 0.15], [r * 0.6, 0.18], [r * 1.2, h * 0.32], [r * 0.55, h - 0.16], [r * 1.05, h - 0.14], [r, h]].map(([x, y]) => new THREE.Vector2(x, y)); return new THREE.LatheGeometry(q, 6); };
  const railShape = (() => { const w = C.rail.w / 2, t = C.rail.t, s = new THREE.Shape(); s.moveTo(-w * 0.55, 0); s.lineTo(w * 0.55, 0); s.lineTo(w * 0.7, t * 0.3); s.quadraticCurveTo(w * 1.1, t * 0.5, w * 0.85, t * 0.8); s.quadraticCurveTo(w * 0.5, t * 1.05, 0, t * 1.05); s.quadraticCurveTo(-w * 0.5, t * 1.05, -w * 0.85, t * 0.8); s.quadraticCurveTo(-w * 1.1, t * 0.5, -w * 0.7, t * 0.3); s.closePath(); return s; })();
  /** A handrail from a to b, with balusters under it every so often standing on foot(t). */
  const rail = (a, b, foot, count) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), L = A.distanceTo(B), g = new THREE.ExtrudeGeometry(railShape, { depth: L, bevelEnabled: false, curveSegments: 4 }), d = B.clone().sub(A).normalize(), m = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0).cross(d).normalize(), new THREE.Vector3(), d); const x = new THREE.Vector3(0, 1, 0).cross(d).normalize(), y = d.clone().cross(x); m.makeBasis(x, y, d).setPosition(A); add('rail', metre(g.applyMatrix4(m), 'y')); for (let k = 0; k < count; k++) { const t = (k + 0.5) / count, p = A.clone().lerp(B, t), f = foot(t); add('baluster', AT(turned(p.y - f + 0.01), p.x, f, p.z)); } };
  const newel = (x, y, z, h = C.newel.h) => { const w = C.newel.w; add('newel', metre(box(w, h, w, x, y + h / 2, z), 'y')); add('newel', metre(box(w + 0.035, 0.03, w + 0.035, x, y + h + 0.015, z))); add('newel', metre(box(w + 0.02, 0.12, w + 0.02, x, y + 0.06, z))); add('newel', AT(new THREE.SphereGeometry(C.newel.cap, 14, 10), x, y + h + 0.03 + C.newel.cap * 0.82, z)); };
  const railOf = (f, s) => { const x = f.x + s * (W / 2), z1 = f.z0 + f.dir * f.len, top = (q) => f.y0 + H + (q / C.run) * H; rail([x, top(0) + C.rail.h - 0.04, f.z0 + f.dir * 0.05], [x, top(f.len) + C.rail.h - 0.04, z1 - f.dir * 0.05], (t) => top(t * f.len) + 0.05, (f.n - 1) * C.baluster.each); };

  const F1 = flight(P.a, 0, 0, 0, 1), ramps = [{ x0: -W / 2, x1: W / 2, z0: 0, z1: P.run1, along: 'z', y0: H / 2, y1: (P.a - 0.5) * H }], open = o.open ?? [-P.side, P.side]; // the sides of the first flight with a banister
  for (const s of open) { railOf(F1, s); newel(s * (W / 2), 0, -0.02); } let F2 = null;
  if (!P.straight) {
    const y = P.a * H, zl = P.run1, x0 = Math.min(0, P.off) - W / 2, x1 = Math.max(0, P.off) + W / 2; add('tread', metre(box(x1 - x0, T.t, P.landing + T.nose, (x0 + x1) / 2, y - T.t / 2, zl + P.landing / 2 - T.nose / 2))); add('string', metre(box(x1 - x0, 0.22, P.landing - 0.02, (x0 + x1) / 2, y - T.t - 0.11, zl + P.landing / 2))); add('carpet', metre(box(x1 - x0 - 0.5, C.carpet.t, P.landing - 0.5, (x0 + x1) / 2, y + C.carpet.t / 2, zl + P.landing / 2)));
    F2 = flight(P.b, P.off, y, zl, -1); ramps.push({ flat: true, x0, x1, z0: zl, z1: zl + P.landing, along: 'z', y0: y, y1: y }, { x0: P.off - W / 2, x1: P.off + W / 2, z0: zl - P.run2, z1: zl, along: 'z', y0: P.rise - H / 2, y1: y + H / 2 });
    for (const s of o.open2 ?? [-P.side]) railOf(F2, s); newel(P.off / 2, y - 0.25, zl + 0.03, C.newel.h + 0.32); for (const s of open) if (s !== P.side) newel(s * (W / 2), y - 0.2, zl + 0.03, C.newel.h + 0.25);
    if (o.open2?.length !== 0) newel(P.off - P.side * (W / 2), P.rise - 0.25, zl - P.run2 - 0.02, C.newel.h + 0.25);
  } else for (const s of open) newel(s * (W / 2), P.rise - 0.25, P.run1 + 0.02, C.newel.h + 0.25);
  /** A level banister, for a landing or a gallery: from [x, z] to [x, z] at height y. */
  const gallery = (a, b, y) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]); rail([a[0], y + C.rail.h, a[1]], [b[0], y + C.rail.h, b[1]], () => y, Math.max(1, Math.round(L / 0.13))); newel(b[0], y, b[1]); };
  for (const g of o.galleries ?? []) gallery(g.from, g.to, g.y ?? P.rise);
  const geometry = {}; for (const [s, l] of Object.entries(parts)) { geometry[s] = mergeGeometries(l); geometry[s].computeBoundingSphere(); }
  return { geometry, ramps, plan: P, size: { depth: P.depth, width: P.straight ? W : 2 * W + C.gap } };
}
