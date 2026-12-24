// Locomotion for anyone (J's UAT #17, 2026-12-21): football's motion-capture walk, jog and run, its generated sprint
// and backpedal (kits/football/motion/gait.js), and a relaxed stand, as one game-agnostic set for any figure on the
// engine's rig, in street clothes or uniform. The CMU walk, jog and run were captured with the shoulders hunched up
// (the joint about 5 cm above where it hangs at rest); this set settles the clavicles back toward the stand, so people
// walk with their shoulders down. Planted knees stay soft through src/motion.js (MOTION.plant.minKnee).
//
//   const lib2 = withLocomotion(lib, figure.skeleton)   // lib: the football library (readMotionLibrary + footballMotionTable)
//   setAction(motion, 'move', { speed })                // walk 1.3 -> jog 3.2 -> run 4.6 -> sprint 8 m/s, blended by speed
//   setAction(motion, 'stand')                          // relaxed, knees soft, arms hanging (also what 'idle' plays)
//
// Actions: stand, walk, jog, run, sprint, move (walk to sprint by speed), backpedal. These names replace the library's
// own (a football game that wants the athletic idle and the raw captures doesn't call withLocomotion).
import * as THREE from 'three';
import { keyedClip, createPoser, bakeClips } from './motion_author.js';
import { FREE_STAND } from './takedowns.js';

export const LOCOMOTION = {
  /** How much of a captured clip's clavicle motion is kept around the stand's (0: shoulders fixed at the stand's, 1: as captured). */
  shrug: 0.25,
  /** The captured clips the shoulders are settled on (source clip -> the set's clip). */
  settle: { walk: 'loco_walk', jog: 'loco_jog', run: 'loco_run' },
  /** The clavicle bones (MOTION_RIG names). */
  clavicles: ['LeftShoulder', 'RightShoulder'],
  /** Cross-fades (s). */
  fade: { stand: 0.35, move: 0.25, sprint: 0.2, backpedal: 0.2 },
  /** 'idle' plays the stand too (a street figure has no athletic ready stance). */
  idleIsStand: true,
  /** Speeds (m/s) a game can feed 'move' for each pace; the blend reads the clips' own measured speeds. */
  speeds: { walk: 1.4, jog: 3.2, run: 4.6, sprint: 5.5 },
};

/** The relaxed stand: weight even, knees soft, shoulders down, arms hanging; a slow breath (4 s loop). */
const STAND_POSE = { ...FREE_STAND, hips: [0, 1.007, 0], kneeL: 8, kneeR: 8, legL: [4, 0, 6], legR: [4, 0, 6], armL: [2, 6, 6], armR: [2, 6, 6], elbowL: [10, 0], elbowR: [10, 0], gripL: 0.25, gripR: 0.25 };
export const LOCOMOTION_KEYED = [{
  name: 'loco_stand', duration: 4, loop: true,
  keys: [{ t: 0, ...STAND_POSE }, { t: 1.8, ...STAND_POSE, chest: [-1.2, 0, 0], clavL: [1.5, 0], clavR: [1.5, 0] }, { t: 4, ...STAND_POSE }],
}];

/** Actions for src/motion_state.js (merged into a library's table by withLocomotion). */
export function locomotionActions(C = LOCOMOTION) {
  const all = ['loco_walk', 'loco_jog', 'loco_run', 'sprint'];
  const a = {
    stand: { clip: 'loco_stand', fade: C.fade.stand },
    walk: { blend: ['loco_walk'], fade: C.fade.move },
    jog: { blend: ['loco_walk', 'loco_jog'], fade: C.fade.move },
    run: { blend: all, fade: C.fade.move },
    move: { blend: all, fade: C.fade.move },
    sprint: { blend: ['loco_run', 'sprint'], fade: C.fade.sprint },
    backpedal: { blend: ['backpedal'], fade: C.fade.backpedal },
  };
  if (C.idleIsStand) a.idle = { clip: 'loco_stand', fade: C.fade.stand };
  return a;
}

/** A copy of clip with each clavicle track pulled toward a fixed rotation (q: bone -> [x, y, z, w]) by 1 - keep. */
export function settleClip(clip, name, q, keep) {
  const tracks = clip.tracks.map((t) => {
    const bone = t.name.split('.')[0];
    if (!q[bone] || !t.name.endsWith('.quaternion')) return t.clone();
    const out = t.clone(), v = out.values, a = new THREE.Quaternion(...q[bone]), b = new THREE.Quaternion();
    for (let k = 0; k < v.length; k += 4) { b.fromArray(v, k); if (a.dot(b) < 0) b.set(-b.x, -b.y, -b.z, -b.w); b.copy(a.clone().slerp(b, keep)); b.toArray(v, k); }
    return out;
  });
  return new THREE.AnimationClip(name, clip.duration, tracks);
}

/**
 * A motion library (src/motion.js motionLibrary, with the football clips) plus the locomotion set, baked at runtime on
 * this skeleton (the figure's, or the library's rig). The library's other clips and actions are kept; the action
 * names above replace its own.
 */
export function withLocomotion(lib, skeleton, C = LOCOMOTION) {
  for (const n of [...Object.keys(C.settle), 'sprint', 'backpedal']) if (!lib.clips[n]) throw new Error(`withLocomotion: the library has no "${n}" clip`);
  const poser = createPoser(skeleton), { clips, meta } = bakeClips(LOCOMOTION_KEYED.map((k) => keyedClip(k)), poser);
  const stand = clips.loco_stand, q = {};
  for (const bone of C.clavicles) { const t = stand.tracks.find((x) => x.name === `${bone}.quaternion`); if (t) q[bone] = Array.from(t.values.slice(0, 4)); }
  const out = { ...lib.clips, loco_stand: stand }, tableClips = { ...lib.table.clips };
  const m = meta.clips.loco_stand; tableClips.loco_stand = { duration: m.frames / m.fps, speed: 0, loop: true };
  for (const [src, name] of Object.entries(C.settle)) { out[name] = settleClip(lib.clips[src], name, q, C.shrug); tableClips[name] = { ...lib.table.clips[src] }; }
  return { ...lib, clips: out, table: { ...lib.table, clips: tableClips, actions: { ...lib.table.actions, ...locomotionActions(C) } } };
}
