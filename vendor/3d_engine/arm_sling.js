// An arm in a sling: a cloth folded under the forearm and tied behind the neck, and the arm held in it whatever the rest of
// the body is doing (standing, walking, running). Worn on the engine's own figure over any outfit.
//
//   const sling = wearSling(fig, { side: 'left' });   // the cloth rides the chest
//   sling.hold();                                      // each frame after motion.update() and the matrices: the arm into the sling
//   sling.hold(false);                                 // lets the arm go (a climb needs both); the cloth stays on
//   sling.remove();
import * as THREE from 'three';
import { twoBoneIK } from './motion.js';

export const ARM_SLING = {
  color: '#e9e3d2', roughness: 0.95,
  /** The bone the cloth and the held arm ride. */
  bone: 'Spine1',
  /** The held arm, in body rest space for the left side (m): where the wrist rests, and which way the elbow points. */
  wrist: [0.0, 1.19, 0.245], pole: [0.5, -1, -0.15],
  /** The cloth: past the elbow and past the wrist (m), its depth under the forearm, its room round it. */
  elbowOver: 0.05, wristOver: 0.09, under: 0.065, room: 0.062,
  /** Where it is tied, beside the neck (m, left side; the other end mirrors), how far the free edge dips between, and the
   *  strap round the back of the neck (half its width across, how far back it reaches, its rise there) with its knot. */
  neck: [0.088, 1.585, 0.09], dip: 0.17, belly: 0.03, strap: { half: 0.104, back: -0.068, rise: 0.012, width: 0.055, knot: 0.05 },
  /** Grid: along the forearm, and from under it up to the neck. */
  segments: [10, 12],
};

const V = (a) => new THREE.Vector3(...a);

/** The cloth's vertices for an elbow and wrist in body rest space. Pure numbers in, a BufferGeometry out. */
export function slingGeometry(elbow, wrist, C = ARM_SLING, sign = 1) {
  const along = new THREE.Vector3().subVectors(wrist, elbow).normalize(), a = elbow.clone().addScaledVector(along, -C.elbowOver), b = wrist.clone().addScaledVector(along, C.wristOver);
  const [nu, nv] = C.segments, pos = [], idx = [], p = new THREE.Vector3(), top = new THREE.Vector3(), base = new THREE.Vector3();
  const near = V(C.neck), far = V(C.neck); near.x *= sign; far.x *= -sign;
  const WRAP = 0.4; // the share of v that goes round the forearm before the sheet rises to the neck
  for (let i = 0; i <= nu; i++) {
    const u = i / nu, end = Math.sin(Math.PI * Math.min(1, Math.max(0, u))); base.lerpVectors(a, b, u);
    top.lerpVectors(near, far, u); top.y -= C.dip * end; top.z += 0.1 * end;
    const shut = i === 0 ? 0.25 : 1, r = shut * C.room * (0.72 + 0.28 * Math.sin(Math.PI * (0.15 + 0.7 * u)));
    for (let j = 0; j <= nv; j++) {
      const v = j / nv;
      if (v <= WRAP) { const t = Math.PI * (1.12 - 1.05 * (v / WRAP)); p.set(base.x, base.y - Math.sin(t) * C.under * shut, base.z + Math.cos(t) * r); } // behind, under, in front
      else { const k = (v - WRAP) / (1 - WRAP), t = Math.PI * 0.07, y0 = base.y - Math.sin(t) * C.under * shut, z0 = base.z + Math.cos(t) * r; p.set(THREE.MathUtils.lerp(base.x, top.x, k), THREE.MathUtils.lerp(y0, top.y, k), THREE.MathUtils.lerp(z0, top.z, k) + Math.sin(Math.PI * k) * C.belly); }
      pos.push(p.x, p.y, p.z);
    }
  }
  const at = (i, j) => i * (nv + 1) + j;
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) idx.push(at(i, j), at(i + 1, j), at(i, j + 1), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1));
  // the strap behind the neck, from one tie to the other
  const Q = C.strap, n = 12, from = pos.length / 3, w = Q.width / 2;
  for (let i = 0; i <= n; i++) {
    const t = (Math.PI * i) / n, s = Math.sin(t), c = Math.cos(t) * sign, x = c * THREE.MathUtils.lerp(C.neck[0], Q.half, s), y = C.neck[1] + Q.rise * s, z = C.neck[2] + (Q.back - C.neck[2]) * s;
    pos.push(x * 0.94, y + w, z + 0.012 * s, x * 1.06, y - w, z - 0.012 * s); // leaning with the slope of the shoulders
  }
  for (let i = 0; i < n; i++) { const k = from + i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  { const k = pos.length / 3, h = Q.knot / 2, y = C.neck[1] + Q.rise, z = Q.back - 0.012; // the knot: a small lozenge
    pos.push(-h * 1.3, y, z, h * 1.3, y, z, 0, y + h, z, 0, y - h * 1.4, z, 0, y, z - h * 0.8); idx.push(k, k + 2, k + 4, k + 2, k + 1, k + 4, k + 1, k + 3, k + 4, k + 3, k, k + 4); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

export function wearSling(fig, o = {}) {
  const C = { ...ARM_SLING, ...o }, S = o.side === 'right' ? 'Right' : 'Left', sign = S === 'Left' ? 1 : -1, bones = fig.skeleton.bones;
  const find = (n) => bones.findIndex((b) => b.name === n), ci = find(C.bone), chest = bones[ci], inv = fig.skeleton.boneInverses[ci];
  const [upper, lower, hand] = ['Arm', 'ForeArm', 'Hand'].map((n) => bones[find(S + n)]), restOf = (b) => new THREE.Vector3().setFromMatrixPosition(fig.skeleton.boneInverses[bones.indexOf(b)].clone().invert());
  // the held arm in rest space, worked out once from this body's own lengths
  const A = restOf(upper), B = restOf(lower), W = restOf(hand), l1 = A.distanceTo(B), l2 = B.distanceTo(W), wrist = V(C.wrist), pole = V(C.pole); wrist.x *= sign; pole.x *= sign;
  const axis = new THREE.Vector3().subVectors(wrist, A), d = Math.min(l1 + l2 - 1e-3, axis.length()); axis.normalize(); wrist.copy(A).addScaledVector(axis, d);
  const out = pole.clone().addScaledVector(axis, -pole.dot(axis)).normalize(), x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), elbow = A.clone().addScaledVector(axis, x).addScaledVector(out, Math.sqrt(Math.max(0, l1 * l1 - x * x)));
  const mesh = new THREE.Mesh(slingGeometry(elbow, wrist, C, sign), new THREE.MeshStandardMaterial({ color: C.color, roughness: C.roughness, side: THREE.DoubleSide }));
  mesh.name = 'arm_sling'; mesh.castShadow = true; inv.decompose(mesh.position, mesh.quaternion, mesh.scale); chest.add(mesh);
  const own = [upper, lower].map((b) => ({ b, was: b.quaternion.clone(), set: null })), m = new THREE.Matrix4(), target = new THREE.Vector3(), toward = new THREE.Vector3();
  const free = () => { for (const q of own) { if (q.set && q.b.quaternion.equals(q.set)) q.b.quaternion.copy(q.was); q.set = null; } upper.updateMatrixWorld(true); };
  return {
    mesh, side: S.toLowerCase(), elbow, wrist,
    get visible() { return mesh.visible; }, set visible(v) { mesh.visible = v; },
    /** The arm into the sling (true) or let go (false). The clip's own arm pose is kept to go back to: a mixer rewrites a bone only when its track moves. */
    hold(on = true) {
      if (!on) { if (own[0].set) free(); return; }
      for (const q of own) if (!q.set || !q.b.quaternion.equals(q.set)) q.was.copy(q.b.quaternion);
      m.multiplyMatrices(chest.matrixWorld, inv); target.copy(wrist).applyMatrix4(m); toward.copy(elbow).applyMatrix4(m);
      twoBoneIK(upper, lower, hand, target, toward, 1); for (const q of own) q.set = (q.set ?? new THREE.Quaternion()).copy(q.b.quaternion);
    },
    remove() { free(); mesh.removeFromParent(); mesh.geometry.dispose(); mesh.material.dispose(); },
  };
}
