// What people do when they stand about: stand guard at ease, sit at a table, smoke, work at a counter, hold a tray, talk
// with their hands, salute, look round for someone. Keyed loops baked at runtime, for anyone on the engine's rig.
//
//   const lib2 = withStandMoves(lib, figure.skeleton);          // lib: any motion library
//   setAction(m, 'sit');  setAction(m, 'smoke');  setAction(m, 'guard_ease');   // STAND_MOVES.names
import { FREE_STAND } from './takedowns.js';
import { keyedClip, createPoser, bakeClips } from './motion_author.js';

const ankle = (x, z) => [x, 0.078, z], S = { ...FREE_STAND, hips: [0, 1.0, 0], kneeL: 8, kneeR: 8, legL: [4, 0, 6], legR: [4, 0, 6], armL: [2, 6, 6], armR: [2, 6, 6] };
const poleBack = { poleL: [0.7, -0.3, -0.7], poleR: [-0.7, -0.3, -0.7] };
const SIT = { ...S, hips: [0, 0.55, -0.04], pelvis: [-4, 0, 0], back: [6, 0, 0], chest: [3, 0, 0], footL: ankle(0.12, 0.42), footR: ankle(-0.12, 0.38), handL: [0.16, 0.8, 0.34], handR: [-0.16, 0.8, 0.34], ...poleBack };
const EASE = { ...S, footL: ankle(0.17, 0), footR: ankle(-0.17, 0), chest: [-4, 0, 0], neck: [2, 0, 0], handL: [0.05, 0.98, -0.17], handR: [-0.05, 1.0, -0.19], poleL: [0.9, -0.1, -0.5], poleR: [-0.9, -0.1, -0.5], gripL: 0.5, gripR: 0.5 };
const SMOKE = { ...S, footL: ankle(0.15, 0.06), footR: ankle(-0.13, -0.04), handL: [-0.1, 1.12, 0.2], poleL: [0.6, -0.7, 0.2], handR: [-0.2, 1.15, 0.3], poleR: [-0.7, -0.7, -0.2], gripR: 0.45, gripL: 0.6 };
const WORK = { ...S, hips: [0, 0.98, 0], pelvis: [6, 0, 0], back: [8, 0, 0], neck: [14, 0, 0], head: [8, 0, 0], handL: [0.16, 1.0, 0.4], handR: [-0.14, 1.02, 0.42], ...poleBack };
const TRAY = { ...S, handL: [0.24, 1.2, 0.3], poleL: [0.6, -0.8, 0], handR: [-0.06, 1.02, 0.18], poleR: [-0.8, -0.4, -0.3], chest: [-3, 0, 0], gripL: 0.05 };
const TALK = { ...S, footL: ankle(0.14, 0.06), footR: ankle(-0.14, -0.04), handL: [0.18, 1.1, 0.26], handR: [-0.18, 1.08, 0.26], ...poleBack, gripL: 0.15, gripR: 0.15 };
const AIM_FEET = { footL: ankle(0.15, 0.1), footR: ankle(-0.15, -0.08) };

export const STAND_MOVES = {
  names: ['guard_ease', 'sit', 'smoke', 'work_counter', 'hold_tray', 'talk', 'salute', 'look_round', 'lie_out', 'hands_up'],
  fade: 0.35,
};
const clips = [
  { name: 'guard_ease', duration: 7, loop: true, keys: [{ t: 0, ...EASE }, { t: 1.6, ...EASE, chest: [-5, 0, 0] }, { t: 3, ...EASE, neck: [2, 22, 0], head: [0, 12, 0] }, { t: 4.2, ...EASE, neck: [2, 22, 0], head: [0, 12, 0] }, { t: 5.4, ...EASE, neck: [2, -18, 0], head: [0, -10, 0] }, { t: 7, ...EASE }] },
  { name: 'sit', duration: 6, loop: true, keys: [{ t: 0, ...SIT }, { t: 2, ...SIT, chest: [1, 4, 0], neck: [0, 10, 0], handR: [-0.12, 0.86, 0.36] }, { t: 3.4, ...SIT, chest: [4, -3, 0], neck: [6, -12, 0] }, { t: 6, ...SIT }] },
  { name: 'smoke', duration: 5.5, loop: true, keys: [{ t: 0, ...SMOKE }, { t: 1.1, ...SMOKE, handR: [-0.05, 1.56, 0.17], neck: [-2, -4, 0] }, { t: 2.1, ...SMOKE, handR: [-0.05, 1.56, 0.17], chest: [-3, 0, 0] }, { t: 3.1, ...SMOKE, handR: [-0.24, 1.2, 0.32], neck: [-12, 0, 0], head: [-8, 0, 0] }, { t: 5.5, ...SMOKE }] },
  { name: 'work_counter', duration: 2.6, loop: true, keys: [{ t: 0, ...WORK }, { t: 0.45, ...WORK, handR: [-0.06, 1.06, 0.46], back: [10, -4, 0] }, { t: 0.9, ...WORK, handR: [-0.18, 1.0, 0.36] }, { t: 1.4, ...WORK, handR: [-0.08, 1.07, 0.46], handL: [0.2, 1.01, 0.38] }, { t: 2, ...WORK, handR: [-0.18, 1.0, 0.4], back: [7, 4, 0] }, { t: 2.6, ...WORK }] },
  { name: 'hold_tray', duration: 5, loop: true, keys: [{ t: 0, ...TRAY }, { t: 2.4, ...TRAY, chest: [-4, 5, 0], neck: [0, 12, 0] }, { t: 5, ...TRAY }] },
  { name: 'talk', duration: 4.4, loop: true, keys: [{ t: 0, ...TALK }, { t: 0.7, ...TALK, handR: [-0.24, 1.3, 0.34], chest: [0, 6, 0], head: [4, 0, 0] }, { t: 1.3, ...TALK, handR: [-0.2, 1.12, 0.3] }, { t: 2, ...TALK, handL: [0.3, 1.26, 0.3], handR: [-0.3, 1.24, 0.3], head: [-4, 0, 4] }, { t: 3, ...TALK, chest: [0, -6, 0], head: [5, 0, -4] }, { t: 4.4, ...TALK }] },
  { name: 'salute', duration: 1.7, keys: [{ t: 0, ...S }, { t: 0.32, ...S, chest: [-5, 0, 0], handR: [-0.13, 1.69, 0.12], poleR: [-0.9, -0.1, 0.3], gripR: 0 }, { t: 1.25, ...S, chest: [-5, 0, 0], handR: [-0.13, 1.69, 0.12], poleR: [-0.9, -0.1, 0.3], gripR: 0 }, { t: 1.7, ...S, handR: null }] },
  { name: 'look_round', duration: 4, loop: true, keys: [{ t: 0, ...S, ...AIM_FEET }, { t: 0.7, ...S, ...AIM_FEET, chest: [4, 24, 0], neck: [4, 34, 0], head: [0, 16, 0] }, { t: 1.6, ...S, ...AIM_FEET, chest: [4, 24, 0], neck: [6, 40, 0], head: [4, 20, 0] }, { t: 2.5, ...S, ...AIM_FEET, chest: [4, -24, 0], neck: [4, -34, 0], head: [0, -16, 0] }, { t: 3.3, ...S, ...AIM_FEET, chest: [4, -24, 0], neck: [6, -40, 0], head: [4, -18, 0] }, { t: 4, ...S, ...AIM_FEET }] },
  { name: 'lie_out', duration: 4, loop: true, keys: [{ t: 0, ...S, hips: [0, 0.16, -0.5], pelvis: [-90, 0, 0], footL: null, footR: null, legL: [2, 8, 8], legR: [2, 8, 8], kneeL: 6, kneeR: 14, armL: [6, 34, 0], armR: [6, 34, 0], ground: 1 }, { t: 2, ...S, hips: [0, 0.16, -0.5], pelvis: [-90, 0, 0], chest: [-2, 0, 0], footL: null, footR: null, legL: [2, 8, 8], legR: [2, 8, 8], kneeL: 6, kneeR: 14, armL: [6, 34, 0], armR: [6, 34, 0], ground: 1 }, { t: 4, ...S, hips: [0, 0.16, -0.5], pelvis: [-90, 0, 0], footL: null, footR: null, legL: [2, 8, 8], legR: [2, 8, 8], kneeL: 6, kneeR: 14, armL: [6, 34, 0], armR: [6, 34, 0], ground: 1 }] },
  { name: 'hands_up', duration: 2, loop: true, keys: [{ t: 0, ...S, handL: [0.3, 1.78, 0.12], handR: [-0.3, 1.78, 0.12], poleL: [0.9, -0.5, 0], poleR: [-0.9, -0.5, 0], gripL: 0, gripR: 0 }, { t: 1, ...S, handL: [0.31, 1.8, 0.12], handR: [-0.31, 1.76, 0.12], poleL: [0.9, -0.5, 0], poleR: [-0.9, -0.5, 0], gripL: 0, gripR: 0 }, { t: 2, ...S, handL: [0.3, 1.78, 0.12], handR: [-0.3, 1.78, 0.12], poleL: [0.9, -0.5, 0], poleR: [-0.9, -0.5, 0], gripL: 0, gripR: 0 }] },
];
export const standClips = () => clips;

/** A motion library with these loops added as actions of the same names (`salute` plays once, then `idle`). */
export function withStandMoves(lib, skeleton, C = STAND_MOVES) {
  if (lib.clips.guard_ease) return lib;
  const baked = bakeClips(clips.map((k) => keyedClip(k)), createPoser(skeleton)), tableClips = { ...lib.table.clips }, actions = { ...lib.table.actions };
  for (const k of clips) { const m = baked.meta.clips[k.name]; tableClips[k.name] = { duration: m.frames / m.fps, speed: 0, loop: !!k.loop }; actions[k.name] = k.loop ? { clip: k.name, fade: C.fade, turn: false } : { clip: k.name, once: true, next: 'idle', fade: 0.15, turn: false }; }
  return { ...lib, clips: { ...lib.clips, ...baked.clips }, table: { ...lib.table, clips: tableClips, actions } };
}
