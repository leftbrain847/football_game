// Handling a gun, for anyone on the engine's rig: carry it at the ready, bring it up and aim, fire with recoil, and all of
// that over walking legs. Two holds: 'long' (a rifle at the shoulder) and 'hand' (a pistol in both hands). Keyed poses,
// baked at runtime like the street moves; the gun itself is a separate object (src/held_gun.js puts it in the hands).
//
//   const lib2 = withGunMoves(lib, figure.skeleton)          // lib: withMoves() (needs 'move' and its clips)
//   setAction(m, gunAction('long', 'aim', speed), { speed }) // 'gun_long_aim', or 'gun_long_aim_move' when moving
//   setAction(m, gunAction('long', 'fire', speed), { speed, restart: true })   // one shot, then back to the aim
import { FREE_STAND } from './takedowns.js';
import { keyedClip, createPoser, bakeClips } from './motion_author.js';

export const GUN_MOVES = {
  holds: ['long', 'hand'],
  states: ['ready', 'aim', 'fire'],
  /** Cross-fades (s): up to the aim, down to the ready, into a shot. */
  fade: { aim: 0.16, ready: 0.3, fire: 0.03 },
  /** A shot (s): the kick, then settling back on the aim. */
  fireSeconds: { long: 0.55, hand: 0.38 },
  /** How far (m) and up (degrees at the shoulders) a shot kicks. */
  kick: { long: { back: 0.07, up: 5 }, hand: { back: 0.05, up: 9 } },
  /** Slower than this (m/s) the legs stand. */
  moving: 0.15,
};

const ankle = (x, z) => [x, 0.078, z];
const base = { ...FREE_STAND, hips: [0, 0.97, 0], gripL: 0.75, gripR: 0.85 };
// body space: +x his left, +z ahead. The wrists sit a palm behind and under the gun.
const POSES = {
  long: {
    ready: { ...base, chest: [2, -14, 0], neck: [-2, 8, 0], handR: [-0.2, 1.0, 0.2], handL: [0.12, 1.2, 0.36], poleR: [-0.8, -0.4, -0.5], poleL: [0.7, -0.6, 0], footL: ankle(0.13, 0.08), footR: ankle(-0.14, -0.08) },
    aim: { ...base, hips: [0, 0.95, 0.02], pelvis: [4, -12, 0], chest: [5, -16, 0], neck: [2, 18, 4], head: [6, 10, 8], clavR: [6, 8], clavL: [2, 16], handR: [-0.12, 1.37, 0.27], handL: [-0.03, 1.39, 0.54], poleR: [-0.9, -0.35, -0.1], poleL: [0.45, -0.9, 0.1], footL: ankle(0.14, 0.2), footR: ankle(-0.15, -0.16) },
  },
  hand: {
    ready: { ...base, chest: [2, -4, 0], handR: [-0.04, 1.04, 0.32], handL: [0.04, 1.02, 0.31], poleR: [-0.8, -0.5, -0.4], poleL: [0.8, -0.5, -0.4], footL: ankle(0.13, 0.06), footR: ankle(-0.14, -0.06) },
    aim: { ...base, hips: [0, 0.95, 0.02], pelvis: [4, -4, 0], chest: [4, -4, 0], neck: [2, 4, 0], head: [2, 2, 0], clavR: [4, 14], clavL: [4, 14], handR: [-0.02, 1.42, 0.52], handL: [0.045, 1.385, 0.49], poleR: [-0.8, -0.7, 0], poleL: [0.8, -0.7, 0], footL: ankle(0.14, 0.16), footR: ankle(-0.15, -0.12) },
  },
};
const clipName = (hold, state) => `gun_${hold}_${state}`;

/** The keyed clips: a held ready, a held aim (a breath in each) and a shot, per hold. */
export function gunClips(C = GUN_MOVES) {
  const out = [];
  for (const hold of C.holds) {
    const P = POSES[hold], K = C.kick[hold], T = C.fireSeconds[hold], breathe = (p, up) => ({ ...p, handR: [p.handR[0], p.handR[1] + up, p.handR[2]], handL: [p.handL[0], p.handL[1] + up, p.handL[2]] });
    out.push({ name: clipName(hold, 'ready'), duration: 3.2, loop: true, keys: [{ t: 0, ...P.ready }, { t: 1.6, ...breathe(P.ready, 0.008) }, { t: 3.2, ...P.ready }] });
    out.push({ name: clipName(hold, 'aim'), duration: 2.4, loop: true, keys: [{ t: 0, ...P.aim }, { t: 1.2, ...breathe(P.aim, 0.004) }, { t: 2.4, ...P.aim }] });
    const back = (p) => [p[0], p[1] + 0.03, p[2] - K.back], A = P.aim;
    out.push({ name: clipName(hold, 'fire'), duration: T, keys: [{ t: 0, ...A }, { t: 0.05, ...A, chest: [A.chest[0] - K.up, A.chest[1], 0], head: [A.head[0] - 3, A.head[1], A.head[2]], handR: back(A.handR), handL: back(A.handL) }, { t: T, ...A }] });
  }
  return out;
}

/** The actions: standing (whole body) and `_move` (the upper body over walking legs). */
export function gunActions(C = GUN_MOVES) {
  const legs = ['loco_walk', 'loco_jog', 'loco_run', 'sprint'], A = {};
  for (const h of C.holds) {
    for (const s of ['ready', 'aim']) { A[clipName(h, s)] = { clip: clipName(h, s), fade: C.fade[s], turn: false }; A[`${clipName(h, s)}_move`] = { blend: legs, upper: clipName(h, s), fade: C.fade[s], turn: false }; }
    A[clipName(h, 'fire')] = { clip: clipName(h, 'fire'), once: true, next: clipName(h, 'aim'), fade: C.fade.fire, turn: false };
    A[`${clipName(h, 'fire')}_move`] = { blend: legs, upper: clipName(h, 'fire'), next: `${clipName(h, 'aim')}_move`, fade: C.fade.fire, turn: false };
  }
  return A;
}

/** A motion library with the gun set added (lib: withMoves()'s, for its locomotion clips). */
export function withGunMoves(lib, skeleton, C = GUN_MOVES) {
  if (!lib.clips.loco_walk) throw new Error('withGunMoves: add the locomotion set first (withMoves or withLocomotion)');
  if (lib.clips[clipName(C.holds[0], 'aim')]) return lib;
  const { clips, meta } = bakeClips(gunClips(C).map((k) => keyedClip(k)), createPoser(skeleton)), tableClips = { ...lib.table.clips };
  for (const [n, m] of Object.entries(meta.clips)) tableClips[n] = { duration: m.frames / m.fps, speed: 0, loop: m.loop };
  for (const k of gunClips(C)) tableClips[k.name].loop = !!k.loop;
  return { ...lib, clips: { ...lib.clips, ...clips }, table: { ...lib.table, clips: tableClips, actions: { ...lib.table.actions, ...gunActions(C) } } };
}

/** The action's name for a hold and state at a ground speed. */
export function gunAction(hold, state, speed = 0, C = GUN_MOVES) { return `${clipName(hold, state)}${speed > C.moving ? '_move' : ''}`; }
