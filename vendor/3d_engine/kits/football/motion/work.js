// The football work set: movement clips baked at load, on top of assets/players/motions.gltf (which stays as it is, so a
// game that doesn't ask for them downloads and plays exactly what it did).
//
//   import { bakeInto } from '3d_engine/motion_bake.js'; import { keyedClip, mirrorKeyed } from '3d_engine/motion_author.js';
//   const lib2 = withFootballWork(lib, assets.skeleton, { bakeInto, keyedClip, mirrorKeyed });
//
// A kit holds data and never imports the engine, so the caller hands in the three functions that bake it.
import { BASE_POSE, OVERLAP } from './keys.js';
import { RUN_WORK, RUN_LOOPS, RUN_ACTIONS } from './work_run.js';
import { BALL_WORK, BALL_LOOPS, BALL_ACTIONS } from './work_ball.js';

export const FOOTBALL_WORK = {
  keyed: [...RUN_WORK, ...BALL_WORK],
  loops: [...RUN_LOOPS, ...BALL_LOOPS],
  actions: { ...RUN_ACTIONS, ...BALL_ACTIONS },
};

/** Every clip name the set bakes, mirrored ones included. */
export const WORK_CLIP_NAMES = [...FOOTBALL_WORK.keyed.flatMap((k) => (k.mirror ? [k.name, k.mirror] : [k.name])), ...FOOTBALL_WORK.loops.map((c) => c.name)];

/** The library with the work set added (the one passed in is not changed). engine: { bakeInto, keyedClip, mirrorKeyed }. */
export function withFootballWork(lib, skeleton, { bakeInto, keyedClip, mirrorKeyed }, set = FOOTBALL_WORK) {
  const clip = (k) => ({ ...keyedClip(k, { base: BASE_POSE, lag: OVERLAP }), ...(k.contact ? { contact: k.contact } : {}) });
  const defs = [...set.keyed.flatMap((k) => (k.mirror ? [clip(k), { ...clip(mirrorKeyed(k, k.mirror)), ...(k.contact ? { contact: { left: k.contact.right, right: k.contact.left } } : {}) }] : [clip(k)])), ...set.loops];
  return bakeInto(lib, skeleton, defs, set.actions, { group: 'Football work' });
}
