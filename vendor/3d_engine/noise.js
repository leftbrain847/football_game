// Noise you can see: a sound has a place, a radius and a kind; whoever is inside the radius hears it (walls muffle it), and
// a ring spreads over the ground to show how far it went. heardBy is pure; createNoiseRings draws.
//
//   const who = heardBy({ x, z, radius: 14 }, people, { muffled: (a, b) => !lineClear(a, b) });   // [{ id, dist, loud: 0..1 }], nearest first
//   const rings = createNoiseRings(); scene.add(rings.group);
//   rings.emit({ x, y, z, radius: 14, kind: 'step' }); rings.update(dt);
import * as THREE from 'three';

export const NOISE = {
  muffle: 0.55, // a wall between: the sound carries this much of its radius
  pool: 10, seconds: { base: 0.45, perM: 0.018 }, width: 0.35, lift: 0.07, // the ring's life (s) and thickness (m)
  colors: { step: '#dfe8ff', thud: '#ffd27a', crash: '#ffb04a', bang: '#ff6a4a', lure: '#9fe0a0' }, opacity: 0.55,
};

/** Who hears it: people within the radius (muffled ones within less), nearest first. people: [{ id, x, z }]. Pure. */
export function heardBy(n, people, { muffled = null } = {}, C = NOISE) {
  const out = [];
  for (const p of people) { const d = Math.hypot(p.x - n.x, p.z - n.z); if (d > n.radius) continue; const r = muffled?.(n, p) ? n.radius * C.muffle : n.radius; if (d <= r) out.push({ id: p.id, dist: d, loud: 1 - d / r }); }
  return out.sort((a, b) => a.dist - b.dist);
}

export function createNoiseRings(C = NOISE) {
  const group = new THREE.Group(); group.name = 'noise_rings'; const geo = new THREE.RingGeometry(0.94, 1, 56); geo.rotateX(-Math.PI / 2);
  const pool = Array.from({ length: C.pool }, () => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide })); m.visible = false; m.renderOrder = 3; group.add(m); return { m, t: Infinity, life: 1, r: 1 }; });
  let next = 0;
  return {
    group,
    emit({ x, y = 0, z, radius, kind = 'step' }) { const p = pool[next++ % pool.length]; p.t = 0; p.r = radius; p.life = C.seconds.base + C.seconds.perM * radius; p.m.position.set(x, y + C.lift, z); p.m.material.color.set(C.colors[kind] ?? C.colors.step); p.m.visible = true; },
    update(dt) { for (const p of pool) { if (p.t === Infinity) continue; p.t += dt; const u = p.t / p.life; if (u >= 1) { p.t = Infinity; p.m.visible = false; continue; } const e = 1 - (1 - u) ** 2; p.m.scale.set(Math.max(0.05, p.r * e), 1, Math.max(0.05, p.r * e)); p.m.material.opacity = C.opacity * (1 - u); } },
    get live() { return pool.filter((p) => p.t !== Infinity).length; },
    dispose() { group.removeFromParent(); geo.dispose(); for (const p of pool) p.m.material.dispose(); },
  };
}
