// The rules of a shot, with no drawing: where a tap points, whether it hits a person (and where) before a wall, how a
// shooter's aim wanders, and the kick. Pure maths over plain { x, y, z }; src/shot_fx.js draws flashes and tracers.
//
//   const ray = tapRay(camera, toNdc(e.clientX, e.clientY, rect));                         // pick.js toNdc
//   const hit = shotHit(ray, people, { range: 40, blocked: (x, z) => !town.seesThrough(x, z) });   // { id, zone, dist, at } | { zone: null, at }
//   const aim = stepRecoil(state, dt); state = kickRecoil(state);                           // { pitch, yaw } to add to the view
import * as THREE from 'three';

export const SHOOTER = {
  /** The body as stacked upright capsules: zone, from and to height (m), radius (m). `pad` widens them for a thumb. */
  zones: [{ zone: 'head', from: 1.5, to: 1.78, r: 0.13 }, { zone: 'body', from: 0.85, to: 1.5, r: 0.24 }, { zone: 'legs', from: 0.05, to: 0.85, r: 0.18 }],
  pad: 0.12, // m
  step: 0.35, // m between looks for a wall along the shot
  wallTop: 3.2, // m: a blocked spot stops shots below this height
  recoil: { pitch: 0.035, yaw: 0.012, back: 9 }, // radians a shot, and how fast it settles (1/s)
};

/** The ray under a tap: { o: {x,y,z}, d: {x,y,z} (unit) }. ndc: { x, y } in -1..1. */
export function tapRay(camera, ndc) {
  camera.updateMatrixWorld(); const o = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld), p = new THREE.Vector3(ndc.x, ndc.y, 0.5).unproject(camera).sub(o).normalize();
  return { o: { x: o.x, y: o.y, z: o.z }, d: { x: p.x, y: p.y, z: p.z } };
}

/** Distance along the ray to an upright capsule-ish cylinder, or Infinity. */
export function rayColumn(ray, x, z, y0, y1, r) {
  const { o, d } = ray, ox = o.x - x, oz = o.z - z, a = d.x * d.x + d.z * d.z, b = ox * d.x + oz * d.z, c = ox * ox + oz * oz - r * r;
  if (a < 1e-9) return Infinity;
  const D = b * b - a * c; if (D < 0) return Infinity;
  const t = (-b - Math.sqrt(D)) / a, u = t < 0 ? (-b + Math.sqrt(D)) / a : t; if (u < 0) return Infinity;
  const k = t < 0 ? 0 : t, y = o.y + d.y * k; if (y >= y0 && y <= y1) return k;
  // a steep shot can come in through the top (or bottom) instead of the side
  const cap = y > y1 ? y1 : y0, m = (cap - o.y) / d.y; return m >= k && m <= (-b + Math.sqrt(D)) / a ? m : Infinity;
}

/**
 * What a shot hits first. people: [{ id, x, y?, z, down? }]; o: { range, blocked(x, z) -> bool (a wall there), ignore: [ids], pad }.
 * -> { id, zone, dist, at } for a person, else { id: null, zone: null, dist, at, wall } where it ends.
 */
export function shotHit(ray, people, o = {}, C = SHOOTER) {
  const range = o.range ?? 40, pad = o.pad ?? C.pad, at = (t) => ({ x: ray.o.x + ray.d.x * t, y: ray.o.y + ray.d.y * t, z: ray.o.z + ray.d.z * t });
  let best = { id: null, zone: null, dist: range };
  for (const p of people) {
    if (o.ignore?.includes(p.id)) continue; const y = p.y ?? 0;
    for (const Z of p.down ? [{ zone: 'body', from: 0, to: 0.45, r: 0.5 }] : C.zones) { const t = rayColumn(ray, p.x, p.z, y + Z.from, y + Z.to, Z.r + (Z.zone === 'head' ? pad * 0.5 : pad)); if (t < best.dist) best = { id: p.id, zone: Z.zone, dist: t }; }
  }
  let wall = false;
  if (o.blocked) for (let t = o.from ?? 0.6; t < best.dist; t += C.step) { const q = at(t); if (q.y < C.wallTop && o.blocked(q.x, q.z)) { best = { id: null, zone: null, dist: t }; wall = true; break; } }
  if (ray.d.y < 0) { const t = (0 - ray.o.y) / ray.d.y; if (t > 0 && t < best.dist) best = { id: null, zone: null, dist: t }; }
  return { ...best, wall, at: at(best.dist) };
}

/** Chance (0..1) that an NPC's shot lands: base accuracy, less with distance, with the target's speed and in cover. */
export function hitChance({ accuracy, dist, range, speed = 0, cover = 0 }) {
  return Math.max(0, Math.min(1, accuracy * (1.25 - 0.75 * Math.min(1, dist / range)) * (1 - Math.min(0.45, speed * 0.08)) * (1 - cover)));
}

export const restRecoil = () => ({ pitch: 0, yaw: 0, n: 0 });
/** One shot's kick (deterministic sway from the shot count). */
export function kickRecoil(s, C = SHOOTER.recoil) { return { pitch: s.pitch + C.pitch, yaw: s.yaw + C.yaw * (s.n % 2 ? -1 : 1), n: s.n + 1 }; }
export function stepRecoil(s, dt, C = SHOOTER.recoil) { const k = Math.exp(-C.back * dt); return { ...s, pitch: s.pitch * k, yaw: s.yaw * k }; }
