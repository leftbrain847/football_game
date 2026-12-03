// Motion on a rig: the plan from motion_state.js applied with three's AnimationMixer, plus the procedural layers clips
// don't have: facing, two-bone arm IK (reach for a ball, a handoff, the turf), and hip height for a body of another size.
//
//   const lib = await loadMotionLibrary(url, table)      // clips from a glTF (loops closed), by name
//   const lib = await readMotionLibrary(path, table, { read })   // the same from bytes the game has (no request code)
//   const m = createMotion(figure, lib)                  // figure: src/figures.js (or { root, skeleton })
//   m.setAction('run', { speed: 6.2, heading })          // each frame, from the sim; or setAction(m, ...)
//   m.update(dt)                                          // -> { events } (a throw's 'release', a one-shot's 'end')
//
// Bone masks: 'upper' is the spine up (arms, neck, head), 'lower' the hips and legs. Clips drive bones by name, so
// one library serves every figure on the rig.
import * as THREE from 'three';
import { parseGltf } from './gltf.js';
import { gltfUrl } from './asset_urls.js';
import { createMotionState, requestAction, stepMotion, MOTION } from './motion_state.js';

export { MOTION };

export const MOTION_RIG = {
  upper: ['LowerBack', 'Spine', 'Spine1', 'Neck', 'Neck1', 'Head', 'LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand', 'LThumb', 'LeftFingerBase', 'LeftHandFinger1',
    'RightShoulder', 'RightArm', 'RightForeArm', 'RightHand', 'RThumb', 'RightFingerBase', 'RightHandFinger1'],
  root: 'Hips',
  feet: ['LeftFoot', 'RightFoot'],
  arms: { left: ['LeftArm', 'LeftForeArm', 'LeftHand'], right: ['RightArm', 'RightForeArm', 'RightHand'] },
  /** Where an elbow points while the arm reaches: out and back from the body. */
  pole: { left: [0.6, -0.2, -0.75], right: [-0.6, -0.2, -0.75] },
};

/** Close each looping clip (a key at the loop's end equal to its first), so playback runs through the seam. */
export function closeLoop(clip, period) {
  for (const t of clip.tracks) {
    const n = t.times.length, k = t.values.length / n; if (!n || t.times[n - 1] >= period - 1e-4) continue;
    const times = new Float32Array(n + 1); times.set(t.times); times[n] = period;
    const vals = new t.values.constructor(t.values.length + k); vals.set(t.values); vals.set(t.values.subarray(0, k), t.values.length);
    t.times = times; t.values = vals;
  }
  clip.duration = period; return clip;
}

/**
 * Clips by name from a glTF (gltf: a loaded one, or a URL loaded with three's GLTFLoader), with the table's loops
 * closed. -> { clips, table, restHipsY }. A game that must bundle no request code calls motionLibrary or
 * readMotionLibrary instead (this one references src/asset_urls.js).
 */
export async function loadMotionLibrary(gltf, table, o = {}) {
  return motionLibrary(typeof gltf === 'string' ? await gltfUrl(gltf) : gltf, table, o);
}

/** The motion library from a glTF file the caller reads: o: { read: async (path) => ArrayBuffer, parse (default parseGltf), restHipsY }. */
export async function readMotionLibrary(path, table, o = {}) {
  const base = path.replace(/[^/]*$/, '');
  return motionLibrary(await (o.parse || parseGltf)(await o.read(path), { read: o.read, base }), table, o);
}

/** The motion library from an already-parsed glTF ({ scene, animations }): synchronous, no request code. */
export function motionLibrary(gltf, table, o = {}) {
  const clips = {};
  for (const c of gltf.animations) {
    const info = table.clips[c.name]; if (!info) continue;
    for (const t of c.tracks) if (t.values instanceof Int16Array || t.values instanceof Int8Array) { const f = new Float32Array(t.values.length); const s = t.values instanceof Int16Array ? 32767 : 127; for (let i = 0; i < f.length; i++) f[i] = Math.max(-1, t.values[i] / s); t.values = f; }
    clips[c.name] = info.loop ? closeLoop(c, info.duration) : c;
  }
  return { clips, table, restHipsY: o.restHipsY ?? hipHeight(gltf.scene) };
}

/** The rest height of the root bone over the lowest foot joint (m), for a rig in its bind pose. */
export function hipHeight(root) {
  root.updateMatrixWorld(true); let hips = null, low = Infinity; const v = new THREE.Vector3();
  root.traverse((b) => { if (!b.isBone) return; if (b.name === MOTION_RIG.root && !hips) hips = b.getWorldPosition(new THREE.Vector3()).y; if (MOTION_RIG.feet.includes(b.name)) low = Math.min(low, b.getWorldPosition(v).y); });
  return hips == null ? 1 : hips - (Number.isFinite(low) ? low : 0);
}

/** A clip with only the tracks of these bones. */
export function maskClip(clip, bones, name) {
  const set = new Set(bones);
  return new THREE.AnimationClip(name, clip.duration, clip.tracks.filter((t) => set.has(t.name.split('.')[0])));
}

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _t = new THREE.Vector3(), _p = new THREE.Vector3();
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4();
/** Turn bone so that the world direction `from` (from its joint) points along `to`, by `w` (0..1). */
function aimBone(bone, from, to, w) {
  if (from.lengthSq() < 1e-10 || to.lengthSq() < 1e-10 || w <= 0) return;
  _q.setFromUnitVectors(from.clone().normalize(), to.clone().normalize());
  if (w < 1) _q.slerp(_q2.identity(), 1 - w);
  // world rotation delta -> the bone's local rotation: local' = parent^-1 * delta * world
  bone.parent.getWorldQuaternion(_q2); const world = new THREE.Quaternion(); bone.getWorldQuaternion(world);
  world.premultiply(_q); bone.quaternion.copy(_q2.invert().multiply(world)); bone.updateMatrixWorld(true);
}

/**
 * Two-bone IK: upper, lower, end bones; target and pole in world space; weight 0..1. The end bone keeps its pose
 * relative to the forearm. Lengths are the rig's own (shaped bones included).
 */
export function twoBoneIK(upper, lower, end, target, pole, w = 1) {
  if (w <= 0) return;
  const A = upper.getWorldPosition(new THREE.Vector3()), B = lower.getWorldPosition(new THREE.Vector3()), C = end.getWorldPosition(new THREE.Vector3());
  const l1 = A.distanceTo(B), l2 = B.distanceTo(C), T = _t.copy(C).lerp(target, w);
  const d = Math.min(l1 + l2 - 1e-4, Math.max(Math.abs(l1 - l2) + 1e-4, A.distanceTo(T)));
  const axis = _a.subVectors(T, A).normalize();
  const pl = _p.subVectors(pole, A); pl.addScaledVector(axis, -pl.dot(axis));
  if (pl.lengthSq() < 1e-8) pl.subVectors(B, A).addScaledVector(axis, -_b.subVectors(B, A).dot(axis));
  pl.normalize();
  const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), y = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  const Bn = new THREE.Vector3().copy(A).addScaledVector(axis, x).addScaledVector(pl, y);
  aimBone(upper, _b.subVectors(B, A), _c.subVectors(Bn, A), 1);
  const B2 = lower.getWorldPosition(new THREE.Vector3()), C2 = end.getWorldPosition(new THREE.Vector3());
  const Tn = new THREE.Vector3().copy(A).addScaledVector(axis, d);
  aimBone(lower, _b.subVectors(C2, B2), _c.subVectors(Tn, B2), 1);
}

/**
 * Motion for one figure. lib: loadMotionLibrary(). o: { facing: true (turn figure.root to the facing; false leaves
 * the root to the game), hipsY: the figure's rest hip height (default from its skeleton; clips are scaled to it) }.
 */
export function createMotion(figure, lib, o = {}) {
  const root = figure.root, mixer = new THREE.AnimationMixer(root), st = createMotionState(lib.table, { facing: root.rotation.y });
  const bones = {}; (figure.skeleton?.bones || []).forEach((b) => { bones[b.name] = b; });
  if (!figure.skeleton) root.traverse((b) => { if (b.isBone) bones[b.name] = b; });
  const lowerBones = Object.keys(bones).filter((n) => !MOTION_RIG.upper.includes(n));
  const actions = new Map();
  const actionFor = (clip, mask) => {
    const key = `${clip}|${mask}`; let a = actions.get(key); if (a) return a;
    const src = lib.clips[clip]; if (!src) throw new Error(`no clip "${clip}"`);
    const c = mask === 'upper' ? maskClip(src, MOTION_RIG.upper, `${clip}|upper`) : mask === 'lower' ? maskClip(src, lowerBones, `${clip}|lower`) : src;
    a = mixer.clipAction(c); a.play(); a.timeScale = 0; a.setEffectiveWeight(0); actions.set(key, a); return a;
  };
  // the clips' hip height is the library rig's; a taller or shorter body scales it
  const hips = bones[MOTION_RIG.root];
  const hipScale = (o.hipsY ?? hipHeight(root)) / lib.restHipsY;
  const touched = [];
  const m = {
    state: st, mixer,
    setAction(name, params) { requestAction(st, name, params); return m; },
    /** Advance dt seconds; returns { events, plan }. */
    update(dt) {
      const plan = stepMotion(st, dt);
      for (const a of actions.values()) a.setEffectiveWeight(0);
      for (const s of plan.samples) { if (s.weight <= 0) continue; const a = actionFor(s.clip, s.mask); a.time = s.time; a.setEffectiveWeight(a.getEffectiveWeight() + s.weight); }
      // the mixer writes a bone only when its value changed since its last write, so what the layers below changed
      // (hip scale, IK) is put back first: the scene holds exactly what the mixer last wrote
      for (const [b, q, p] of touched) { b.quaternion.copy(q); b.position.copy(p); }
      mixer.update(0);
      touched.length = 0;
      const touch = (b) => { if (b && !touched.some((t) => t[0] === b)) touched.push([b, b.quaternion.clone(), b.position.clone()]); };
      touch(hips); if (plan.ik && plan.ik.weight > 0) for (const s of plan.ik.hand === 'both' ? ['left', 'right'] : [plan.ik.hand]) for (const n of MOTION_RIG.arms[s]) touch(bones[n]);
      if (hips && hipScale !== 1) hips.position.multiplyScalar(hipScale); // clips are the library rig's size
      if (o.facing !== false) root.rotation.y = plan.facing;
      root.updateMatrixWorld(true);
      if (plan.ik && plan.ik.at && plan.ik.weight > 0) reach(plan.ik);
      return { events: plan.events, plan };
    },
    dispose() { mixer.stopAllAction(); mixer.uncacheRoot(root); },
  };
  function reach(ik) {
    const sides = ik.hand === 'both' ? ['left', 'right'] : [ik.hand];
    for (const s of sides) {
      const [u, l, e] = MOTION_RIG.arms[s].map((n) => bones[n]); if (!u || !l || !e) continue;
      const at = new THREE.Vector3(...ik.at); if (ik.hand === 'both') at.x += (s === 'left' ? 1 : -1) * (ik.width ?? 0.09); // two hands round a ball (or on a chest)
      root.localToWorld(at);
      const po = Array.isArray(ik.pole) ? (s === 'left' || ik.hand !== 'both' ? ik.pole : [-ik.pole[0], ik.pole[1], ik.pole[2]]) : MOTION_RIG.pole[s], pole = u.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(...po).applyQuaternion(root.getWorldQuaternion(new THREE.Quaternion())));
      twoBoneIK(u, l, e, at, pole, ik.weight);
    }
  }
  return m;
}

/** setAction(player, action, params): the call a game makes each frame from its sim state. player: createMotion()'s. */
export function setAction(player, action, params = {}) { return player.setAction(action, params); }
