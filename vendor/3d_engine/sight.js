// What someone can see, drawn on the ground: a fan in front of each watcher, cut short by walls, that fades with
// distance and warms from pale to red as he grows suspicious. The fan's shape is pure (castFan); the mesh pool draws the
// nearest few. One buffer and one draw call for all of them.
//
//   const cones = createSightCones(); scene.add(cones.mesh);
//   cones.update(watchers, { eye: hero, blocked: (x, z) => !town.seesThrough(x, z), groundY: town.surfaceY });
//   // watchers: [{ id, x, y?, z, heading, range, fovDeg, level: 0..1 (how suspicious) }]
import * as THREE from 'three';

export const SIGHT = {
  max: 6, // fans drawn at once (the nearest to `eye`)
  within: 34, // m: watchers further than this from the eye get none
  rays: 22, step: 0.5, lift: 0.05, // edges a fan, m between looks along a ray, m over the ground
  every: 0.1, // s between recasts of one fan (they take turns)
  colors: [[0, '#e9e2c0'], [0.35, '#f2d04a'], [0.7, '#e8862e'], [1, '#e23a2a']], opacity: 0.3,
};

/** How far each ray of a fan reaches (m): rays + 1 lengths from the left edge to the right. blocked(x, z): a wall there. Pure. */
export function castFan(w, blocked, C = SIGHT, out = []) {
  const half = ((w.fovDeg ?? 120) * Math.PI) / 360, n = C.rays;
  for (let i = 0; i <= n; i++) {
    const a = w.heading - half + (2 * half * i) / n, sx = Math.sin(a), sz = Math.cos(a); let d = w.range;
    for (let t = C.step; t < w.range; t += C.step) if (blocked(w.x + sx * t, w.z + sz * t)) { d = t; break; }
    out[i] = d;
  }
  return out;
}
/** A fan's colour for a level 0..1. */
export function sightColor(level, C = SIGHT, out = new THREE.Color()) {
  const S = C.colors; for (let i = 1; i < S.length; i++) if (level <= S[i][0]) return out.set(S[i - 1][1]).lerp(new THREE.Color(S[i][1]), (level - S[i - 1][0]) / (S[i][0] - S[i - 1][0])); return out.set(S.at(-1)[1]);
}

export function createSightCones(C = SIGHT) {
  const per = C.rays + 2, geo = new THREE.BufferGeometry(), pos = new Float32Array(C.max * per * 3), col = new Float32Array(C.max * per * 4), idx = [];
  for (let k = 0; k < C.max; k++) for (let i = 0; i < C.rays; i++) idx.push(k * per, k * per + i + 1, k * per + i + 2);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage)); geo.setAttribute('color', new THREE.BufferAttribute(col, 4).setUsage(THREE.DynamicDrawUsage)); geo.setIndex(idx);
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const mesh = new THREE.Mesh(geo, mat); mesh.name = 'sight_cones'; mesh.frustumCulled = false; mesh.renderOrder = 2;
  const fans = new Map(), c = new THREE.Color(); let clock = 0;
  return {
    mesh, get drawn() { return geo.drawRange.count / (C.rays * 3); },
    update(watchers, { eye, blocked, groundY = () => 0, dt = 1 / 60 } = {}) {
      clock += dt;
      const near = watchers.map((w) => ({ w, d: Math.hypot(w.x - eye.x, w.z - eye.z) })).filter((q) => q.d <= C.within).sort((a, b) => a.d - b.d).slice(0, C.max);
      let k = 0;
      for (const { w, d } of near) {
        let f = fans.get(w.id); if (!f) fans.set(w.id, (f = { at: -Infinity, len: [], shown: 0 }));
        if (clock - f.at >= C.every) { castFan(w, blocked, C, f.len); f.at = clock; }
        f.shown = Math.min(1, f.shown + dt * 4); f.seen = clock;
        const half = ((w.fovDeg ?? 120) * Math.PI) / 360, o = k * per, y = (w.y ?? groundY(w.x, w.z)) + C.lift, A = C.opacity * f.shown * Math.min(1, (C.within - d) / 6) * (1 + 0.8 * (w.level ?? 0));
        sightColor(w.level ?? 0, C, c); pos.set([w.x, y, w.z], o * 3); col.set([c.r, c.g, c.b, A], o * 4);
        for (let i = 0; i <= C.rays; i++) {
          const a = w.heading - half + (2 * half * i) / C.rays, L = f.len[i], x = w.x + Math.sin(a) * L, z = w.z + Math.cos(a) * L;
          pos.set([x, (w.flat ? y : groundY(x, z) + C.lift), z], (o + 1 + i) * 3); col.set([c.r, c.g, c.b, A * Math.max(0.05, 1 - (L / w.range) * 0.95)], (o + 1 + i) * 4);
        }
        k++;
      }
      for (const [id, f] of fans) if (f.seen !== clock) fans.delete(id);
      geo.setDrawRange(0, k * C.rays * 3); geo.attributes.position.needsUpdate = geo.attributes.color.needsUpdate = true; mesh.visible = k > 0;
    },
    dispose() { mesh.removeFromParent(); geo.dispose(); mat.dispose(); },
  };
}
