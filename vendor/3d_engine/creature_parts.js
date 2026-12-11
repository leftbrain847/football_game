// Horns and a tail for a face (three.js): simple, well-shaped geometry in the body's rest space, for the Head and Hips
// bones. Horns are tapered, curved, ridged tubes grown along a style's curve (FACES.hornsStyles); a tail is a tapering
// tube that curls up or under. Both read the face spec's controls (horns, horn_size, horn_color, tail, tail_curl,
// tail_color); materials are set here in CREATURE.
//
//   const parts = creatureParts(bakedBody, face, { helmet });   // [{ mesh, bone }] in model rest space
import * as THREE from 'three';
import { FACES } from './faces.js';
import { CHARACTER_CONTROLS } from './character_controls.js';

/** A control's own default (for a face that leaves it out). */
const def = (id) => CHARACTER_CONTROLS.find((c) => c.id === id)?.default ?? 0;

export const CREATURE = {
  /**
   * Horns: ring sides and steps along, how far the root sinks into the head (share of the length), how much thicker a
   * bigger horn grows (radius × size^girth), the material (keratin: fairly rough, a thin waxy coat), and the colour's
   * fall-off: darker at the tip, darker in the grooves, a faint grain along the horn.
   */
  horns: {
    sides: 16, steps: 56, sink: 0.06, girth: 0.7,
    material: { roughness: 0.42, clearcoat: 0.25, clearcoatRoughness: 0.55, envMapIntensity: 0.6 },
    shade: { tip: 0.6, groove: 0.78, root: 0.9, grain: 0.06 },
  },
  /**
   * Tail: where it grows (rest-space point near the base of the spine: x, y, z; the body's surface nearest it is
   * used), shorter than `min` m draws nothing; ring sides and steps; the base radius (m) at `full` m long and the tip's
   * share; the angle it leaves the body at (radians below straight back), how far a full curl turns it (radians) and
   * how the curl gathers toward the tip (power); a slight sideways sway (share of length); its material (a soft
   * furred look: rough with a sheen) and the shade toward the tip.
   */
  tail: {
    at: [0, 1.075, -0.08], min: 0.02, sides: 14, steps: 48, radius: 0.026, full: 0.8, tipShare: 0.12,
    angle: 0.45, turn: 4.5, gather: 1.4, sway: 0.04,
    material: { roughness: 0.62, sheen: 0.7, sheenRoughness: 0.45, envMapIntensity: 0.5 },
    shade: { tip: 0.82 },
  },
};

const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
/** Rotate v about a unit axis by angle (Rodrigues). */
const rotate = (v, ax, ang) => { const c = Math.cos(ang), s = Math.sin(ang), k = dot(ax, v) * (1 - c), x = cross(ax, v); return [v[0] * c + x[0] * s + ax[0] * k, v[1] * c + x[1] * s + ax[1] * k, v[2] * c + x[2] * s + ax[2] * k]; };

/**
 * A tube along a centreline: pts [[x, y, z]], radius(t) -> [across, flat] (m), shade(t, angle) -> 0..1 (vertex colour),
 * closed at the tip with a point. -> BufferGeometry (position, normal, color, uv). Frames are parallel-transported, so
 * a curling tube does not twist.
 */
export function tubeAlong(pts, radius, shade, sides) {
  const n = pts.length, pos = [], col = [], uv = [], idx = [];
  let t0 = unit(add(pts[1], pts[0], -1)), u = unit(Math.abs(t0[1]) < 0.9 ? cross(t0, [0, 1, 0]) : cross(t0, [1, 0, 0]));
  for (let i = 0; i < n; i++) {
    const T = unit(add(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)], -1));
    u = unit(add(u, T, -dot(u, T))); const w = cross(T, u), t = i / (n - 1), [ra, rf] = radius(t);
    for (let k = 0; k < sides; k++) {
      const a = (k / sides) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      pos.push(pts[i][0] + (u[0] * ca * ra + w[0] * sa * rf), pts[i][1] + (u[1] * ca * ra + w[1] * sa * rf), pts[i][2] + (u[2] * ca * ra + w[2] * sa * rf));
      const s = shade(t, a); col.push(s, s, s); uv.push(k / sides, t);
    }
  }
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < sides; k++) {
    const a = i * sides + k, b = i * sides + (k + 1) % sides, c = a + sides, d = b + sides; idx.push(a, b, c, b, d, c);
  }
  // the tip: one point a little past the last ring
  const last = pts[n - 1], dir = unit(add(last, pts[n - 2], -1)), [rl] = radius(1), tip = pos.length / 3;
  pos.push(...add(last, dir, rl * 0.9)); const s = shade(1, 0); col.push(s, s, s); uv.push(0.5, 1);
  for (let k = 0; k < sides; k++) idx.push((n - 1) * sides + k, (n - 1) * sides + (k + 1) % sides, tip);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere();
  return g;
}

/** The baked body's surface point nearest a rest-space point (pick(x, y, z) narrows the candidates): { p, n } (baked). */
function surfaceNear(geo, at, pick = () => true) {
  const R = geo.attributes.frest || geo.attributes.position, P = geo.attributes.position, N = geo.attributes.normal;
  let best = -1, bd = Infinity;
  for (let i = 0; i < R.count; i++) {
    const x = R.getX(i), y = R.getY(i), z = R.getZ(i); if (!pick(x, y, z)) continue;
    const d = (x - at[0]) ** 2 + (y - at[1]) ** 2 + (z - at[2]) ** 2; if (d < bd) { bd = d; best = i; }
  }
  if (best < 0) return null;
  return { p: [P.getX(best), P.getY(best), P.getZ(best)], n: N ? unit([N.getX(best), N.getY(best), N.getZ(best)]) : [0, 0, 1] };
}

/** A horn's centreline for a style (the left horn, from its root at the origin); size scales its length. */
export function hornCurve(st, size = 1, steps = CREATURE.horns.steps) {
  const len = st.len * size, ax = unit(st.axis), tight = st.tighten || 0, pts = [];
  let d = unit(st.dir), p = add([0, 0, 0], d, -len * CREATURE.horns.sink); const ds = len / steps;
  for (let i = 0; i <= steps; i++) {
    pts.push(p); const t = i / steps;
    const k = (st.turn / len) * ((1 - tight) + tight * 2 * t);   // the curl gathers toward the tip (a ram's spiral)
    d = unit(rotate(d, ax, k * ds)); p = add(add(p, d, ds), ax, ((st.drift || 0) * size) / steps);
  }
  return pts;
}

/** Horn meshes for a face: none for 'none' or under a helmet. geo: the baked full body. */
export function hornMeshes(geo, face, o = {}) {
  const st = FACES.hornsStyles[face.choices?.horns]; if (!st || !st.len || o.helmet) return [];
  const H = CREATURE.horns, size = face.values?.horn_size ?? def('horn_size'), r0 = st.r * size ** H.girth;
  const mat = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(face.colors?.horn_color || '#d9cdb4'), vertexColors: true, ...H.material });
  const radius = (t) => {
    const taper = (1 - t) ** 0.85 * (1 - 0.1 * t) + 0.02, groove = (0.5 + 0.5 * Math.cos(2 * Math.PI * (st.ridges || 0) * t)) ** 6;
    const r = r0 * taper * (1 - (st.ridge || 0) * (1 - 0.7 * t) * groove); return [r, r * (st.flat ?? 1)];
  };
  const shade = (t, a) => {
    const groove = (0.5 + 0.5 * Math.cos(2 * Math.PI * (st.ridges || 0) * t)) ** 6, grain = Math.sin(a * 7 + t * 23) * Math.sin(a * 13 - t * 41);
    return (H.shade.root + (1 - H.shade.root) * Math.min(1, t * 4)) * (1 - (1 - H.shade.tip) * Math.max(0, (t - 0.55) / 0.45) ** 1.5) * (1 - (1 - H.shade.groove) * groove * (st.ridge ? 1 : 0)) * (1 + H.shade.grain * grain);
  };
  const out = [];
  for (const side of [1, -1]) {
    const root = surfaceNear(geo, [st.at[0] * side, st.at[1], st.at[2]], (x, y, z) => y > 1.6 && x * side > 0); if (!root) continue;
    const pts = hornCurve(st, size).map((q) => [root.p[0] + q[0] * side, root.p[1] + q[1], root.p[2] + q[2]]);
    const g = tubeAlong(pts, radius, shade, H.sides);
    const m = new THREE.Mesh(g, mat); m.name = side > 0 ? 'horn_l' : 'horn_r'; m.castShadow = true; out.push(m);
  }
  return out;
}

/** A tail's centreline in the body's midplane, from its root at the origin: len (m), curl (-1 under .. 1 up). */
export function tailCurve(len, curl = 0, T = CREATURE.tail) {
  const pts = [], ds = len / T.steps; let p = [0, 0, 0];
  for (let i = 0; i <= T.steps; i++) {
    pts.push([p[0] + T.sway * len * Math.sin(Math.PI * (i / T.steps)), p[1], p[2]]);
    const t = (i + 0.5) / T.steps, th = -T.angle + curl * T.turn * t ** T.gather;  // angle above straight back
    p = add(p, [0, Math.sin(th), -Math.cos(th)], ds);
  }
  return pts;
}

/** The tail mesh for a face ([] when the tail is shorter than CREATURE.tail.min). geo: the baked full body. */
export function tailMeshes(geo, face) {
  const T = CREATURE.tail, len = face.values?.tail ?? def('tail'); if (len < T.min) return [];
  const root = surfaceNear(geo, T.at, (x, y, z) => Math.abs(x) < 0.012 && Math.abs(y - T.at[1]) < 0.03 && z < 0); if (!root) return [];
  const r0 = T.radius * (0.55 + 0.45 * Math.min(1, len / T.full));
  const base = add(root.p, [0, 0, 1], r0 * 0.8); // start inside the body, so the root has no seam
  const pts = tailCurve(len + r0 * 0.8, face.values?.tail_curl ?? def('tail_curl')).map((q) => add(base, q));
  const radius = (t) => { const r = r0 * (T.tipShare + (1 - T.tipShare) * (1 - t) ** 0.9) * (1 + 0.25 * Math.max(0, 1 - t * 6)); return [r, r]; };
  const shade = (t) => 1 - (1 - T.shade.tip) * t;
  const c = new THREE.Color(face.colors?.tail_color || '#5a3d2b');
  const mat = new THREE.MeshPhysicalMaterial({ color: c, vertexColors: true, sheenColor: c.clone().lerp(new THREE.Color('#ffffff'), 0.35), ...T.material });
  const m = new THREE.Mesh(tubeAlong(pts, radius, shade, T.sides), mat); m.name = 'tail'; m.castShadow = true;
  return [m];
}

/** Everything creature-like a face adds: [{ mesh, bone }] in model rest space (horns on the Head, the tail on the Hips). */
export function creatureParts(geo, face, o = {}) {
  return [...hornMeshes(geo, face, o).map((mesh) => ({ mesh, bone: 'Head' })), ...tailMeshes(geo, face).map((mesh) => ({ mesh, bone: 'Hips' }))];
}
