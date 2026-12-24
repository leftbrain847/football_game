// A fixed set of point lights shared by everything that glows: lamps, lanterns, a room's bulbs, a muzzle flash. three
// recompiles every material when the number of lights changes, which freezes a phone for a moment; here the lights never
// come or go, they move to the places nearest the hero and fade up and down.
//
//   const pool = createLightPool({ count: 4 }); scene.add(pool.group);      // once, before the first frame
//   pool.set('lanterns', [{ x, y, z, color, intensity, distance }]);        // a named set of places; [] or null removes it
//   pool.level('lanterns', 0.8);                                            // dim or brighten a set (dusk)
//   pool.flash({ x, y, z, color, intensity, distance, seconds: 0.08 });     // borrows a light for a moment
//   pool.update(hero, dt);
import * as THREE from 'three';

export const LIGHT_POOL = { count: 4, ease: 7, color: '#ffc98a', intensity: 14, distance: 11, decay: 1.7, hysteresis: 0.8 };

/** The n lit places nearest p (weighed by their brightness); a place already lit counts as `hysteresis` x its distance. Pure. */
export function pickLights(places, p, n, held = new Set(), C = LIGHT_POOL) {
  return places.filter((q) => q.k > 0.01).map((q) => ({ q, d: Math.hypot(q.x - p.x, ((q.y ?? 0) - (p.y ?? 0)) * 0.5, q.z - p.z) * (held.has(q.key) ? C.hysteresis : 1) })).sort((a, b) => a.d - b.d).slice(0, n).map((x) => x.q);
}
export function createLightPool(o = {}) {
  const C = { ...LIGHT_POOL, ...o }, group = new THREE.Group(); group.name = 'light_pool'; const sets = new Map(), flashes = [];
  const slots = Array.from({ length: C.count }, () => { const l = new THREE.PointLight(C.color, 0, C.distance, C.decay); group.add(l); return { l, place: null, k: 0 }; });
  let places = [];
  const rebuild = () => { places = [...sets].flatMap(([name, s]) => s.list.map((q, i) => ({ ...q, key: `${name}|${i}`, set: s, get k() { return s.level * (q.on === false ? 0 : 1); } }))); };
  return {
    group, get lights() { return slots.map((s) => s.l); },
    set(name, list) { if (list?.length) sets.set(name, { list, level: sets.get(name)?.level ?? 1 }); else sets.delete(name); rebuild(); },
    level(name, k) { const s = sets.get(name); if (s) s.level = k; },
    flash(f) { flashes.push({ ...f, t: 0 }); },
    update(p, dt) {
      const held = new Set(slots.map((s) => s.place?.key).filter(Boolean)), want = pickLights(places, p, C.count, held, C), free = [];
      for (const s of slots) { const i = want.findIndex((q) => q.key === s.place?.key); if (i >= 0) { s.place = want[i]; want.splice(i, 1); s.on = true; } else { s.on = false; free.push(s); } }
      for (const s of free) if (want.length && s.k < 0.05) { s.place = want.shift(); s.on = true; s.l.position.set(s.place.x, s.place.y ?? 2, s.place.z); s.l.color.set(s.place.color ?? C.color); s.l.distance = s.place.distance ?? C.distance; }
      const e = 1 - Math.exp(-C.ease * dt);
      for (const s of slots) { const to = s.on ? s.place.k : 0; s.k += (to - s.k) * e; s.l.intensity = s.k * (s.place?.intensity ?? C.intensity); if (s.on) s.l.position.set(s.place.x, s.place.y ?? 2, s.place.z); }
      for (let i = flashes.length - 1; i >= 0; i--) { const f = flashes[i], s = slots[(slots.length - 1 - (i % slots.length))]; f.t += dt; if (f.t >= (f.seconds ?? 0.08)) { flashes.splice(i, 1); s.k = 0; continue; } s.k = 0; s.place = null; s.l.position.set(f.x, f.y, f.z); s.l.color.set(f.color ?? '#ffd27a'); s.l.distance = f.distance ?? 14; s.l.intensity = (f.intensity ?? 40) * (1 - f.t / (f.seconds ?? 0.08)); }
    },
  };
}
