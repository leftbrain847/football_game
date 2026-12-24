// A far stand-in for anything roughly round and upright (a lamp post, a barrel, a stove, a bin): its outline is read off the model, slice
// by slice, and turned into a lathe of a few hundred triangles in the model's average colour. For scanned props that are fine up
// close and far too heavy twenty metres away.
//
//   const geo = latheStandIn(lamp);                      // once a kind; the model's own frame, feet at its feet
//   const far = createFarSwap({ near: 16, gone: 70 });   far.add(lampGroup, geo, material);   far.update(hero);   // every so often
import * as THREE from 'three';

export const LATHE_LOD = { slices: 22, segments: 7, share: 0.55, near: 16, gone: 80, slack: 1.5 }; // share: the radius that holds this part of a slice's points, so a thin arm doesn't become a plate

/** The outline [[radius, y], ...] of an object, bottom to top, about its own vertical axis. Pure. */
export function outlineOf(object, C = LATHE_LOD) {
  object.updateWorldMatrix(true, true); const inv = new THREE.Matrix4().copy(object.matrixWorld).invert(), m = new THREE.Matrix4(), v = new THREE.Vector3(), pts = []; let lo = Infinity, hi = -Infinity;
  object.traverse((o) => { if (!o.isMesh) return; m.multiplyMatrices(inv, o.matrixWorld); const P = o.geometry.attributes.position; for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(m); pts.push([v.x, v.y, v.z]); lo = Math.min(lo, v.y); hi = Math.max(hi, v.y); } });
  if (!pts.length) return []; const bins = Array.from({ length: C.slices }, () => []), k = C.slices / Math.max(1e-6, hi - lo); for (const [x, y, z] of pts) bins[Math.min(C.slices - 1, Math.floor((y - lo) * k))].push(Math.hypot(x, z));
  let was = 0.02; return bins.map((b, i) => { if (b.length) { b.sort((p, q) => p - q); was = Math.max(0.01, b[Math.floor((b.length - 1) * C.share)]); } return [was, lo + (i + 0.5) / k]; });
}
export function latheStandIn(object, C = LATHE_LOD) { const L = outlineOf(object, C), y0 = L[0][1] - 0.5 * (L[1][1] - L[0][1]), y1 = L.at(-1)[1] + 0.5 * (L[1][1] - L[0][1]); return new THREE.LatheGeometry([[0, y0], ...L, [0, y1]].map(([r, y]) => new THREE.Vector2(r, y)), C.segments); }

/** Swap things for their stand-ins by distance: real within `near` m, the stand-in to `gone` m, then nothing. */
export function createFarSwap(o = {}) {
  const C = { ...LATHE_LOD, ...o }, list = [];
  return {
    list, add(real, geometry = null, material = null) { let far = null; if (geometry) { far = new THREE.Mesh(geometry, material); far.position.copy(real.position); far.quaternion.copy(real.quaternion); far.scale.copy(real.scale); far.visible = false; far.name = `${real.name}_far`; real.parent?.add(far); } list.push({ real, far, at: 'near' }); return far; },
    /** eye: { x, z }. slack keeps something on the line from flickering. Returns how many of each are shown. */
    update(eye) { const n = { near: 0, far: 0 }; for (const q of list) { const d = Math.hypot(q.real.position.x - eye.x, q.real.position.z - eye.z), s = q.at === 'near' ? C.slack : 0; q.at = d < C.near + s ? 'near' : d < C.gone ? 'far' : 'gone'; q.real.visible = q.at === 'near'; if (q.far) q.far.visible = q.at === 'far'; if (q.at === 'near') n.near++; else if (q.at === 'far' && q.far) n.far++; } return n; },
  };
}
