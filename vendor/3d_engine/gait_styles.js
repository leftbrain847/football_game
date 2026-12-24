// Ways of walking by role and mood, on src/gaits.js: a soldier's march, an officer's stroll with his hands behind him, a
// waiter with a tray, a tired cook, a clerk in a hurry, an old man, a drunk, a hurt man's limp and a sneak. Each is a
// set of changes to the ordinary gait's numbers, plus what the arms do.
//
//   const lib2 = withGaitStyles(withGaits(lib, skeleton), skeleton)
//   setAction(m, 'limp', { speed: 0.8 })                  // GAIT_STYLE_NAMES; any speed, best near the style's own
//   setAction(m, 'march', { speed: 1.5, phase: 0 })       // soldiers in step: the same phase
//   setAction(m, walkFor('waiter'), { speed, phase: personPhase(id) })     // a crowd out of step
import { gaitClip, rigMetrics } from './gaits.js';
import { bakeInto, poserFor } from './motion_bake.js';

const TAU = 2 * Math.PI, wave = (p, at = 0) => Math.cos(TAU * (p - at));
/** Both hands (or one) held at a place that rides with the hips: [x, y over the hips, z]. */
const hold = (ch, S, p, pole, grip) => { ch[`hand${S}`] = [ch.hips[0] + p[0], ch.hips[1] + p[1], p[2]]; ch[`pole${S}`] = pole; if (grip != null) ch[`grip${S}`] = grip; };

/** The step two people walking arm in arm share: nothing here may differ between them. */
const PACED = { cadence: 1.5, duty: 0.65 };

export const GAIT_STYLES = {
  march: { speeds: [1.5], style: {
    cadence: 2.0, duty: 0.6, lean: -1.5, kneeSwing: 50, kneeLoad: 11, thighLift: 33, landPitch: 27, offPitch: -46, toeOut: 6, pelvisYaw: 3.5, chestYaw: 3, pelvisDrop: 2, sway: 0.01, width: 0.055,
    armFwd: 40, armBack: -52, armOut: 5, armIn: 2, elbowBack: 3, elbowFwd: 7, grip: 0.85, clavSwing: 3, head: [0, 0],
    over: (ch) => { ch.chest = [ch.chest[0] - 5, ch.chest[1], ch.chest[2]]; ch.neck = [ch.neck[0] + 5, ch.neck[1], 0]; ch.wristL = ch.wristR = [0, 0]; } } },
  stroll: { speeds: [0.95], style: {
    cadence: 1.55, toeOut: 14, lean: -1, sway: 0.026, chestYaw: 3, pelvisYaw: 4, width: 0.1,
    over: (ch, p) => { ch.chest = [ch.chest[0] - 5, ch.chest[1], ch.chest[2]]; ch.neck = [ch.neck[0] + 4, ch.neck[1], 0]; hold(ch, 'L', [0.045, -0.04, -0.175], [0.9, -0.1, -0.5], 0.55); hold(ch, 'R', [-0.045, -0.015, -0.19], [-0.9, -0.1, -0.5], 0.5); ch.clavL = ch.clavR = [0, -8]; } } },
  tray_walk: { speeds: [1.25], style: {
    bob: 0.7, sway: 0.014, chestYaw: 4, pelvisYaw: 4, pelvisDrop: 2.5, lean: 0, armFwd: 6, armBack: -10, elbowFwd: 18, thighLift: 25,
    over: (ch, p) => { ch.chest = [ch.chest[0] - 3, ch.chest[1], ch.chest[2]]; ch.neck = [ch.neck[0] + 3, ch.neck[1], 0]; hold(ch, 'L', [0.3 - 0.8 * ch.hips[0], 0.42 - 0.9 * (ch.hips[1] - 1), 0.17 + 0.012 * wave(2 * p)], [0.35, -1, 0.05], 0.05); ch.palmL = [0.596, 0.12, 0.794, -0.072, 0.993, -0.096, 1]; /* the hold_tray_up hand: the tray lies level */ ch.girdle = 1; ch.clavL = [2, 2]; } } },
  tired: { speeds: [0.8], style: {
    cadence: 1.45, duty: 0.67, lean: 11, bob: 1.5, kneeSwing: 48, thighLift: 21, kneeLoad: 25, landPitch: 7, offPitch: -40, clear: 0.006, toeOut: 13, sway: 0.028, width: 0.08, chestYaw: 2, armFwd: 16, armBack: -13, armIn: 10, armLag: 0.09, elbowBack: 9, elbowFwd: 17, head: [18, 0], crouch: -0.02,
    over: (ch, p) => { ch.clavL = [-5, 12]; ch.clavR = [-5, 12]; ch.chest = [ch.chest[0] + 6 + 1.5 * wave(2 * p, 0.2), ch.chest[1], ch.chest[2]]; ch.head = [ch.head[0] + 2 * wave(2 * p), ch.head[1], 2 * wave(p)]; } } },
  hurry: { speeds: [1.9], style: {
    cadence: 2.45, duty: 0.56, lean: 8, thighLift: 33, armFwd: 20, armBack: -50, elbowBack: 34, elbowFwd: 66, armOut: 6, armIn: 6, sway: 0.012, pelvisYaw: 8, chestYaw: 12, armLag: 0.02, grip: 0.5, head: [2, 0],
    over: (ch) => { ch.wristL = ch.wristR = [-6, 0]; ch.elbowL = [ch.elbowL[0], -14]; ch.elbowR = [ch.elbowR[0], -14]; } } },
  old: { speeds: [0.6], style: {
    cadence: 1.65, duty: 0.7, lean: 18, bob: 1.3, kneeSwing: 42, thighLift: 22, kneeLoad: 17, landPitch: 4, offPitch: -28, clear: 0.008, toeOut: 15, width: 0.09, sway: 0.034, crouch: -0.012, armFwd: 16, armBack: -10, elbowBack: 26, elbowFwd: 38, armOut: 9, head: [-2, 0],
    over: (ch) => { ch.clavL = [2, 10]; ch.clavR = [2, 10]; } } },
  drunk: { speeds: [0.75], style: {
    cadence: 1.4, duty: 0.66, lean: 3, width: 0.1, sway: 0.036, toeOut: 18, kneeSwing: 64, thighLift: 31, kneeLoad: 24, armOut: 16, armFwd: 16, armBack: -16, armLag: 0.1, elbowBack: 16, elbowFwd: 34, chestYaw: 8, pelvisDrop: 5,
    // three strides, no two the same: he drifts off his line, catches himself, and the head comes after
    wander: [0, 0.09, 0.2, 0.05, -0.14, -0.2],
    over: (ch, w) => { const s = (n, a) => Math.sin((TAU * (w * n - a)) / 3); ch.back = [ch.back[0] + 11 * s(1, 0.2), ch.back[1], ch.back[2] - 15 * s(1, 0.1) - 5 * s(2, 0.5)]; ch.spine = [ch.spine[0] + 3 * s(2, 0), ch.spine[1] + 6 * s(1, 0.7), ch.spine[2]]; ch.neck = [7 + 5 * s(2, 0.6), ch.neck[1] - 8 * s(1, 0.9), 9 * s(1, 0.6)]; ch.head = [8 + 5 * s(1, 0.9), ch.head[1], 7 * s(1, 0.8)]; ch.armL = [ch.armL[0], ch.armL[1] + 16 * Math.max(0, s(1, 0.2)), ch.armL[2]]; ch.armR = [ch.armR[0], ch.armR[1] + 16 * Math.max(0, -s(1, 0.2)), ch.armR[2]]; } } },
  limp: { speeds: [0.7], style: {
    limp: 0.14, cadence: 1.4, duty: 0.66, lean: 8, bob: 1.4, right: { kneeSwing: 17, thighLift: 13, swingOut: 0.085 }, kneeSwing: 58, thighLift: 25, kneeLoad: 14, landPitch: 8, offPitch: -34, sway: 0.03, width: 0.08, chestYaw: 3, armOut: 11, armFwd: 14, armBack: -8, elbowBack: 24, elbowFwd: 34, head: [6, 0],
    // the body tips over the sore right leg while it is down, one hand pressed to that thigh
    over: (ch, p) => { const k = Math.max(0, wave(p, 0.76)) ** 1.5; ch.pelvis = [ch.pelvis[0] + 2 * k, ch.pelvis[1], ch.pelvis[2] - 3 * k]; ch.back = [ch.back[0] + 3 * k, ch.back[1], ch.back[2] + 17 * k]; ch.spine = [ch.spine[0] + 2 * k, ch.spine[1], ch.spine[2] + 9 * k]; ch.neck = [ch.neck[0] - 3 * k, ch.neck[1], -15 * k]; hold(ch, 'R', [-0.19, -0.13, 0.1], [-0.8, 0.1, -0.7], 0.25); } } },
  sneak: { speeds: [0.75], style: {
    cadence: 1.3, duty: 0.64, crouch: -0.13, lean: 26, thighLift: 58, thighAt: 0.6, kneeSwing: 84, kneeAt: 0.42, kneeLoad: 30, kneeOff: 48, landPitch: -7, level: 0, offPitch: -44, clear: 0.05, width: 0.075, toeOut: 7, sway: 0.03, bob: 0.4, chestYaw: 5, pelvisYaw: 6,
    armFwd: 42, armBack: -14, armOut: 15, armIn: 14, elbowBack: 48, elbowFwd: 78, grip: 0.2, head: [2, 0], over: (ch) => { ch.clavL = [3, 9]; ch.clavR = [3, 9]; } } },
  // two at a time (src/acts_pair.js places them): one speed, one phase, the same step
  help_along: { speeds: [0.6], style: { // the hurt man on his right: that arm round his back, the left hand holding his wrist
    ...PACED, lean: 9, bob: 0.8, crouch: -0.045, over: (ch, p) => { const k = Math.max(0, wave(p, 0.76)) ** 1.5; ch.back = [ch.back[0] + 3 * k, ch.back[1], ch.back[2] - 5 - 3 * k]; ch.neck = [ch.neck[0] + 2, -14, 4]; ch.head = [ch.head[0] + 4, -14, 0]; const y = ch.hips[1];
      ch.handR = [-0.42, y + 0.15, -0.13]; ch.palmR = [-0.8, -0.1, 0.5, 0.1, 0.1, 1, 1]; ch.poleR = [-0.3, -0.7, -1]; ch.gripR = 0.35;
      ch.handL = [0.23, y + 0.32, 0.2]; ch.palmL = [-0.6, 0.75, -0.1, -0.2, 0, -1, 1]; ch.poleL = [0.6, -1, 0.1]; ch.gripL = 0.8; } } },
  helped_along: { speeds: [0.6], style: { // his left arm over the helper's shoulders, his weight on it as the sore right leg is down
    ...PACED, limp: 0.14, lean: 15, bob: 1.5, right: { kneeSwing: 34, thighLift: 24, swingOut: 0.03 }, offPitch: -24, over: (ch, p) => { const k = Math.max(0, wave(p, 0.76)) ** 1.5; ch.hips = [ch.hips[0] + 0.03 * k, ch.hips[1] - 0.012 * k, ch.hips[2]]; ch.pelvis = [ch.pelvis[0] + 4 * k, ch.pelvis[1], ch.pelvis[2] - 5 * k]; ch.back = [ch.back[0] + 7 * k, ch.back[1], ch.back[2] - 8 - 6 * k]; ch.neck = [ch.neck[0] + 12 + 9 * k, 4, -6 - 4 * k]; ch.head = [ch.head[0] + 9 + 5 * k, 0, -5];
      const y = ch.hips[1]; ch.handL = [0.56, y + 0.44, 0.13]; ch.palmL = [0.3, -0.9, 0.3, -0.3, 0, -1, 1]; ch.poleL = [0.3, 0.6, -1]; ch.gripL = 0.35; ch.girdle = 1; ch.clavL = [26, 8]; hold(ch, 'R', [-0.17, -0.1, 0.12], [-0.8, 0.1, -0.7], 0.3); } } },
  escort: { speeds: [1], style: { // behind the prisoner's left shoulder, a hand round his arm
    ...PACED, lean: 2, armFwd: 12, armBack: -20, over: (ch) => { const y = ch.hips[1]; ch.handR = [-0.27, y + 0.2, 0.25]; ch.palmR = [-0.35, 0.1, 1, -1, 0, -0.3, 1]; ch.poleR = [-0.6, -1, -0.3]; ch.gripR = 0.75; ch.neck = [ch.neck[0] + 1, -9, 0]; ch.head = [ch.head[0], ch.head[1] - 8, 0]; } } },
  escorted: { speeds: [1], style: { // hands tied behind him, shoulders pulled back, eyes down
    ...PACED, lean: 5, chestYaw: 3, over: (ch) => { hold(ch, 'L', [0.035, -0.02, -0.19], [0.9, -0.1, -0.6], 0.5); hold(ch, 'R', [-0.035, 0, -0.2], [-0.9, -0.1, -0.6], 0.5); ch.palmL = [-0.8, -0.6, 0, 0, 0, -1, 1]; ch.palmR = [0.8, -0.6, 0, 0, 0, -1, 1]; ch.clavL = ch.clavR = [1, -11]; ch.neck = [ch.neck[0] + 9, ch.neck[1], 0]; ch.head = [ch.head[0] + 8, ch.head[1], 0]; } } },
};
export const GAIT_STYLE_NAMES = Object.keys(GAIT_STYLES);

/** Who walks how: a role's usual way ('move' when it has none of its own). */
export const ROLE_WALKS = { soldier: 'march', guard: 'march', officer: 'stroll', general: 'stroll', waiter: 'tray_walk', cook: 'tired', clerk: 'hurry', old: 'old', drunk: 'drunk', injured: 'limp', sneak: 'sneak' };
export const walkFor = (role) => ROLE_WALKS[role] || 'move';
/** Where in the cycle this person starts (0..1, spread evenly by id), so a crowd never steps together. */
export const personPhase = (id) => (((Number(id) || [...String(id)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 9973, 7)) * 0.6180339887) % 1 + 1) % 1;

/** A motion library with the styles as actions of their own names (needs nothing but a rig: `names` picks some). */
export function withGaitStyles(lib, skeleton, names = GAIT_STYLE_NAMES) {
  names = names.filter((n) => !lib.table.actions[n]); if (!names.length) return lib;
  const M = rigMetrics(poserFor(skeleton)), defs = [], actions = {};
  for (const n of names) { const S = GAIT_STYLES[n], clips = S.speeds.map((v) => `style_${n}_${Math.round(v * 100)}`); S.speeds.forEach((v, k) => defs.push(gaitClip(clips[k], M, v, S.style))); actions[n] = { blend: clips, fade: 0.3, phase: 0.36 }; }
  return bakeInto(lib, skeleton, defs, actions, { group: 'Ways of walking' });
}
