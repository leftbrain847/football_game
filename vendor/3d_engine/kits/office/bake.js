// Light worked out once, at load, for every point of the room: how much of the sky it sees through the glass, how much of the city, what
// the lamps give it and what comes back off floor and walls. The four are kept apart, so the room goes from noon to night by changing
// colours, not by working anything out again. Pure maths on arrays.
//   lightRoom(shapes, C);   // adds `aLight` (sky, city, lamps, openness) to every part
import * as THREE from 'three';
import { OFFICE } from './config.js';

const hitBox = (o, d, b, far) => { let t0 = 1e-4, t1 = far; for (let i = 0; i < 3; i++) { const inv = 1 / (d[i] || 1e-9); let a = (b.min[i] - o[i]) * inv, c = (b.max[i] - o[i]) * inv; if (a > c) { const s = a; a = c; c = s; } if (a > t0) t0 = a; if (c < t1) t1 = c; if (t0 > t1) return false; } return true; };

/** Directions over a half sphere, thick towards the middle as light on a matt surface counts. */
export function halfSphere(n) { const out = []; for (let i = 0; i < n; i++) { const u = (i + 0.5) / n, a = i * 2.399963, r = Math.sqrt(u); out.push([r * Math.cos(a), Math.sqrt(1 - u), r * Math.sin(a)]); } return out; }

/** A test for one place: is the way along d (a unit vector) blocked within `far` metres by the column or the desk? */
export function shaded(o, shapes) {
  const e = shapes.desk.inverse.elements, od = [e[0] * o[0] + e[8] * o[2] + e[12], o[1], e[2] * o[0] + e[10] * o[2] + e[14]], near = Math.hypot(od[0], od[2]) < 5;
  return (d, far) => { for (const b of shapes.solids) if (hitBox(o, d, b, far)) return true; if (near) { const dd = [e[0] * d[0] + e[8] * d[2], d[1], e[2] * d[0] + e[10] * d[2]]; for (const b of shapes.desk.solids) if (hitBox(od, dd, b, far)) return true; } return false; };
}

export function lightAt(p, n, shapes, dirs, C = OFFICE) {
  const S = C.size, H = C.height, G = C.glass, o = [Math.min(S - 0.004, Math.max(0.004, p[0] + n[0] * 0.016)), Math.min(H - 0.004, Math.max(0.004, p[1] + n[1] * 0.016)), Math.min(S - 0.004, Math.max(0.004, p[2] + n[2] * 0.016))];
  const blocked = shaded(o, shapes);
  const up = Math.abs(n[1]) < 0.95 ? [0, 1, 0] : [1, 0, 0], tx = [up[1] * n[2] - up[2] * n[1], up[2] * n[0] - up[0] * n[2], up[0] * n[1] - up[1] * n[0]], l = Math.hypot(...tx); tx[0] /= l; tx[1] /= l; tx[2] /= l; const tz = [n[1] * tx[2] - n[2] * tx[1], n[2] * tx[0] - n[0] * tx[2], n[0] * tx[1] - n[1] * tx[0]];
  let sky = 0, city = 0, lamp = 0, open = 0; const clear = 1 - G.frame[0] / G.bay - 0.04;
  for (const q of dirs) {
    const d = [tx[0] * q[0] + n[0] * q[1] + tz[0] * q[2], tx[1] * q[0] + n[1] * q[1] + tz[1] * q[2], tx[2] * q[0] + n[2] * q[1] + tz[2] * q[2]];
    const t = [0, 1, 2].map((i) => (d[i] > 1e-6 ? ((i === 1 ? H : S) - o[i]) / d[i] : d[i] < -1e-6 ? -o[i] / d[i] : 1e9)), far = Math.min(t[0], t[1], t[2]);
    if (blocked(d, far)) { sky += 0.012; lamp += 0.012; continue; } open += Math.min(1, far / 1.2);
    const axis = t[0] === far ? 0 : t[1] === far ? 1 : 2; if (axis !== 1 && d[axis] < 0) { if (d[1] > 0) sky += clear * 1.0; else city += clear; continue; }
    // off the room: brighter the nearer the glass, by what it is painted
    const x = o[0] + d[0] * far, z = o[2] + d[2] * far, by = Math.exp(-Math.min(x, z) / 2.8), floor = axis === 1 && d[1] < 0; const tone = floor ? 0.2 : axis === 1 ? 0.62 : 0.55; sky += tone * (0.06 + (floor ? 0.62 : 0.2) * by); city += tone * (floor ? 0 : 0.14 * by); lamp += tone * (floor ? 0.62 : axis === 1 ? 0.07 : 0.2);
  }
  const k = 1 / dirs.length; sky *= k; city *= k; lamp *= k; open *= k;
  if (n[1] > -0.5) for (const [x, z] of shapes.lamps) { const v = [x - o[0], H - 0.01 - o[1], z - o[2]], r = Math.hypot(...v); v[0] /= r; v[1] /= r; v[2] /= r; const c = v[0] * n[0] + v[1] * n[1] + v[2] * n[2]; if (c <= 0 || v[1] < 0.3) continue; if (blocked(v, r)) continue; lamp += c * v[1] ** 5 * 0.62 / Math.max(0.5, r * r); }
  return [sky, city, lamp, open];
}

/** The same in slices: a generator that hands back every `every` points, so a loading screen keeps moving. */
export function* lightRoomBit(shapes, C = OFFICE, every = 400) {
  const dirs = halfSphere(C.light.rays); let points = 0;
  for (const [name, g] of Object.entries(shapes.parts)) { const P = g.attributes.position, N = g.attributes.normal, out = new Float32Array(P.count * 4), seen = new Map();
    for (let i = 0; i < P.count; i++) { const p = [P.getX(i), P.getY(i), P.getZ(i)], n = [N.getX(i), N.getY(i), N.getZ(i)]; if (name === 'trim') { out.set([0.08, 0.15, 0.06, 0.6], i * 4); continue; } if (name === 'lamp') { out.set([0, 0, 1, 1], i * 4); continue; } if (name.startsWith('pocket')) { out.set([0.03, 0.05, 0.02, 0.2], i * 4); continue; }
      const key = [...p, ...n].map((v) => Math.round(v * 400)).join(); let L = seen.get(key); if (!L) { L = lightAt(p, n, shapes, dirs, C); seen.set(key, L); if (++points % every === 0) yield points; } out.set(L, i * 4); }
    g.setAttribute('aLight', new THREE.BufferAttribute(out, 4)); }
  return points;
}
export function lightRoom(shapes, C = OFFICE) { const it = lightRoomBit(shapes, C); let r = it.next(); while (!r.done) r = it.next(); return r.value; }
