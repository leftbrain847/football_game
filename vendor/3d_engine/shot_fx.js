// What a shot looks like: a muzzle flash, a thin tracer, a puff of dust or cloth where it lands. A fixed pool, no
// allocation per shot, no lights (a light added mid-play recompiles every material: use src/light_pool.js to flash one).
//
//   const fx = createShotFx(); scene.add(fx.group);
//   fx.fire(muzzle, end, { hit: 'person' | 'wall' | null });  fx.update(dt);
import * as THREE from 'three';

export const SHOT_FX = {
  pool: 8, flash: { seconds: 0.07, size: 0.42, color: '#ffd27a' }, tracer: { seconds: 0.09, width: 0.018, color: '#fff0c0' },
  puff: { seconds: 0.5, size: 0.5, rise: 0.5, wall: '#c9b48c', person: '#9a3b2e' },
};
let tex = null;
/** A soft round blob with a hot middle (one 64 px canvas, or none without a DOM). */
function blob() {
  if (tex || typeof document === 'undefined') return tex; const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 2, 32, 32, 31);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,.7)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); tex = new THREE.CanvasTexture(c); return tex;
}
export function createShotFx(C = SHOT_FX) {
  const group = new THREE.Group(); group.name = 'shot_fx'; const pool = [], a = new THREE.Vector3(), b = new THREE.Vector3(), up = new THREE.Vector3(0, 0, 1);
  const sprite = (color, add) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: blob(), color, transparent: true, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending })); s.visible = false; group.add(s); return s; };
  const line = new THREE.CylinderGeometry(1, 1, 1, 5, 1, true); line.rotateX(Math.PI / 2);
  for (let i = 0; i < C.pool; i++) {
    const tracer = new THREE.Mesh(line, new THREE.MeshBasicMaterial({ color: C.tracer.color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); tracer.visible = false; tracer.frustumCulled = false; group.add(tracer);
    pool.push({ flash: sprite(C.flash.color, true), puff: sprite(C.puff.wall, false), tracer, t: Infinity });
  }
  let next = 0;
  return {
    group,
    fire(from, to, { hit = null } = {}) {
      const p = pool[next++ % pool.length]; p.t = 0; a.set(from.x, from.y, from.z); b.set(to.x, to.y, to.z);
      p.flash.position.copy(a); p.flash.material.rotation = next * 1.7; p.flash.visible = true;
      const len = Math.max(0.01, a.distanceTo(b)); p.tracer.position.copy(a).lerp(b, 0.5); p.tracer.quaternion.setFromUnitVectors(up, b.clone().sub(a).normalize()); p.tracer.scale.set(C.tracer.width, C.tracer.width, len); p.tracer.visible = true;
      p.puff.visible = !!hit; if (hit) { p.puff.position.copy(b); p.y0 = b.y; p.puff.material.color.set(C.puff[hit] ?? C.puff.wall); }
    },
    update(dt) {
      for (const p of pool) {
        if (p.t === Infinity) continue; p.t += dt; const f = 1 - p.t / C.flash.seconds, r = 1 - p.t / C.tracer.seconds, u = p.t / C.puff.seconds;
        p.flash.visible = f > 0; if (f > 0) { p.flash.scale.setScalar(C.flash.size * (0.6 + f * 0.6)); p.flash.material.opacity = f; }
        p.tracer.visible = r > 0; p.tracer.material.opacity = Math.max(0, r) * 0.8;
        if (p.puff.visible) { p.puff.scale.setScalar(C.puff.size * (0.35 + u)); p.puff.material.opacity = Math.max(0, 0.75 * (1 - u)); p.puff.position.y = p.y0 + u * C.puff.rise * 0.4; }
        if (u >= 1) { p.t = Infinity; p.puff.visible = false; }
      }
    },
    get live() { return pool.filter((p) => p.t !== Infinity).length; },
    dispose() { group.removeFromParent(); line.dispose(); for (const p of pool) { p.flash.material.dispose(); p.puff.material.dispose(); p.tracer.material.dispose(); } },
  };
}
