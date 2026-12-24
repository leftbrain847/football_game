// Weight in the run: keyed clips and generated loops for a runner who stops, sinks and pushes off (kits/football/motion/work.js
// adds them to a library). Same conventions as keys.js: body space, +x his left, +z forward, metres and degrees.
import { plantedAnkle as plant, gaitCycle, GAIT_STYLES } from './gait.js';
import { HOLD, POSES } from './keys.js';

const { RUN } = POSES;
// deep knees are bent the way the foot target asks before the leg is solved
const FROM_RUN = { ...RUN, legs: 1 };

// ---------------------------------------------------------------- stopping: hips back and down, one foot then the other

const brake = {
  name: 'brake', duration: 0.55, contact: { left: [[0, 0.176], [0.647, 1]], right: [[0.412, 1]] },
  keys: [
    { t: 0, ...FROM_RUN },
    // the right heel reaches out ahead, the chest comes up
    { t: 0.14, hips: [-0.02, 0.885, -0.05], pelvis: [4, 8, 0], back: [-4, -2, 0], spine: [-2, -2, 0], chest: [-2, 0, 0], neck: [0, -4, 0], head: [2, -4, 0],
      footR: plant(-0.19, 0.42, 20, -10), soleR: [20, -10, 1], footL: plant(RUN.footL[0], RUN.footL[2], -10, 4), soleL: [-10, 4, 1],
      armL: [6, 24, 6], armR: [16, 22, 6], elbowL: [66, 0], elbowR: [72, 0], gripL: 0.15, gripR: 0.15, ankleL: [0, 0], ankleR: [0, 0] },
    // it takes the weight flat while the left comes through low
    { t: 0.22, hips: [-0.03, 0.83, -0.1], pelvis: [6, 6, 0], back: [-3, -2, 0], footR: plant(-0.19, 0.42, 0, -10), soleR: [0, -10, 1],
      footL: plant(0.21, -0.04, -12, 10, 0.09), soleL: [-12, 10, 1], armL: [-4, 34, 8], armR: [18, 28, 8], elbowL: [64, 0], elbowR: [76, 0] },
    // the left heel strikes and both legs brake: lowest
    { t: 0.31, hips: [0, 0.785, -0.13], pelvis: [20, 0, 0], back: [0, 0, 0], spine: [-2, 0, 0], chest: [-3, 0, 0], neck: [-8, 0, 0], head: [-6, 0, 0],
      footL: plant(0.23, 0.16, 6, 12), soleL: [6, 12, 1], armL: [-8, 40, 10], armR: [20, 32, 10], elbowL: [60, 0], elbowR: [78, 0] },
    { t: 0.38, hips: [0.01, 0.775, -0.11], pelvis: [20, -3, 0], back: [-2, -3, 0], spine: [-3, -2, 0], chest: [-4, -2, 0], neck: [-6, 3, 0], head: [-4, 3, 0],
      footL: plant(0.23, 0.16, 0, 12), soleL: [0, 12, 1], armL: [-8, 38, 10], armR: [22, 30, 10], elbowL: [62, 0], elbowR: [80, 0] },
    // up into a balanced base, chest proud, one hand lower and wider than the other
    { t: 0.55, hips: [0, 0.855, -0.04], pelvis: [11, -2, 0], back: [-1, -2, 0], spine: [-2, 0, 0], chest: [-3, 0, 0], neck: [-5, 2, 0], head: [-3, 2, 0],
      armL: [2, 22, 12], armR: [24, 16, 16], elbowL: [66, 0], elbowR: [86, 0], gripL: 0.2, gripR: 0.35 },
  ],
};

// ---------------------------------------------------------------- the hard cut: off the outside foot, to his left

const plantCut = {
  name: 'plant_l', mirror: 'plant_r', duration: 0.5, contact: { left: [[0.8, 1]], right: [[0.333, 0.6]] },
  keys: [
    { t: 0, ...FROM_RUN },
    // the right foot goes out wide, the hips start to fall
    { t: 0.12, hips: [-0.13, 0.82, 0.0], pelvis: [16, 8, -6], back: [6, 4, -6], spine: [2, 2, -3], neck: [-10, 8, 4], head: [-8, 12, 4],
      footR: plant(-0.46, 0.17, 0, 0), soleR: [0, 0, 1], footL: plant(0.0, -0.22, -30, 14, 0.14), soleL: [-30, 14, 1],
      armL: [-18, 34, 0], armR: [42, 30, 10], elbowL: [70, 0], elbowR: [78, 0], ankleL: [0, 0], ankleR: [0, 0] },
    // loaded: low, the body tipped in toward the new line
    { t: 0.19, footR: plant(-0.46, 0.17, -7, 0), soleR: [-7, 0, 1], hips: [-0.11, 0.755, 0.03], pelvis: [22, 16, -13], back: [9, 8, -10], spine: [4, 4, -5], chest: [2, 4, -3], neck: [-16, 12, 8], head: [-10, 18, 8],
      footL: plant(0.04, -0.12, -28, 20, 0.14), soleL: [-28, 20, 1], armL: [-24, 40, 0], armR: [48, 34, 14] },
    // the heel starts to leave: the push builds from the ground up
    { t: 0.245, hips: [-0.03, 0.8, 0.055], pelvis: [21, 20, -13], back: [9, 8, -10], spine: [3, 3, -4], chest: [1, 3, -2], neck: [-14, 10, 6], head: [-9, 14, 6],
      footR: plant(-0.46, 0.17, -24, 0), soleR: [-24, 0, 1], footL: plant(0.19, 0.07, -10, 23, 0.11), soleL: [-10, 23, 1],
      armL: [2, 35, 5], armR: [15, 31, 7], elbowL: [78, 0], elbowR: [74, 0] },
    // drive: the outside leg extends through the ball of the foot
    { t: 0.3, hips: [0.08, 0.85, 0.08], pelvis: [20, 24, -12], back: [9, 8, -9], footR: plant(-0.46, 0.17, -44, 0), soleR: [-44, 0, 1],
      footL: plant(0.36, 0.25, 8, 26, 0.07), soleL: [8, 26, 1], armL: [30, 30, 10], armR: [-22, 28, 0], elbowL: [84, 0], elbowR: [70, 0] },
    // the first stride of the new line lands
    { t: 0.36, hips: [0.12, 0.855, 0.1], pelvis: [18, 21, -10], back: [8, 6, -7], spine: [3, 3, -3], chest: [1, 3, -2], neck: [-12, 8, 3], head: [-9, 10, 3],
      footL: plant(0.37, 0.27, 0, 28), soleL: [0, 28, 1], footR: plant(-0.4, 0.1, -46, 2, 0.04), soleR: [-46, 2, 1],
      armL: [38, 25, 10], armR: [-29, 23, 0], elbowL: [84, 0], elbowR: [70, 0] },
    { t: 0.43, hips: [0.15, 0.85, 0.11], pelvis: [16, 18, -8], back: [8, 4, -5], spine: [3, 2, -2], chest: [1, 2, -1],
      footR: plant(-0.2, -0.12, -40, 6, 0.16), soleR: [-40, 6, 1], armL: [44, 20, 10], armR: [-34, 18, 0] },
    { t: 0.5, hips: [0.09, RUN.hips[1] - 0.04, 0.05], pelvis: [RUN.pelvis[0] + 3, 10, -3], back: [6, 2, -2], neck: [-10, 4, 2], head: [-8, 6, 2],
      footR: plant(-0.08, 0.1, -12, 2, 0.19), soleR: [-12, 2, 0.6], footL: plant(0.37, 0.27, -14, 28), soleL: [-14, 28, 1] },
  ],
};

// ---------------------------------------------------------------- standing in the athletic base, never still

const READY = {
  hips: [0, 0.865, -0.05], pelvis: [20, 0, 0], back: [5, 0, 0], spine: [2, 0, 0], chest: [-2, 0, 0], neck: [-14, 0, 0], head: [-11, 0, 0],
  armL: [30, 17, 12], armR: [30, 17, 12], elbowL: [62, 20], elbowR: [62, 20], wristL: [6, 0], wristR: [6, 0], gripL: 0.25, gripR: 0.25, clavL: [0, 6], clavR: [0, 6],
  footL: plant(0.24, 0.02, 0, 10), footR: plant(-0.24, -0.02, 0, -10), soleL: [0, 10, 1], soleR: [0, -10, 1], legL: [30, 8, 8], legR: [30, 8, 8], kneeL: 45, kneeR: 45, legs: 1,
};
const ready = {
  name: 'ready', loop: true, duration: 1.6, contact: { left: [[0, 1]], right: [[0, 1]] },
  keys: [
    { t: 0, ...READY, hips: [0.052, 0.858, -0.05], pelvis: [20, 3, 3.5] },
    { t: 0.4, hips: [0, 0.878, -0.045], pelvis: [19, 0, 0], chest: [-3, 0, 0], armL: [33, 17, 12], armR: [28, 18, 12], head: [-12, 5, 0] },
    { t: 0.8, hips: [-0.052, 0.858, -0.05], pelvis: [20, -3, -3.5], chest: [-2, 0, 0], armL: [30, 17, 12], armR: [30, 17, 12], elbowL: [66, 20], elbowR: [58, 20], head: [-11, 0, 0] },
    { t: 1.2, hips: [0, 0.877, -0.045], pelvis: [19, 0, 0], chest: [-3, 0, 0], armL: [28, 18, 12], armR: [33, 17, 12], head: [-12, -5, 0] },
    { t: 1.6, ...READY, hips: [0.052, 0.858, -0.05], pelvis: [20, 3, 3.5] },
  ],
};

// ---------------------------------------------------------------- the same moves carrying: the left arm holds the ball

// a key's channels left for right, for the channels these clips use (src/motion_author.js mirrorChannels, which a kit
// can't import; the tests compare the two)
const TRUNK = ['pelvis', 'back', 'spine', 'chest', 'neck', 'head'], POINT = /^(hips|foot)/;
const otherSide = (n) => n.replace(/[LR]$/, (c) => (c === 'L' ? 'R' : 'L'));
const mirrored = (key) => Object.fromEntries(Object.entries(key).map(([n, v]) => {
  if (!Array.isArray(v)) return [otherSide(n), v];
  if (POINT.test(n)) return [otherSide(n), [-v[0], v[1], v[2]]];
  if (TRUNK.includes(n)) return [n, [v[0], -v[1], -v[2]]];
  return [otherSide(n), n.startsWith('sole') ? [v[0], -v[1], v[2]] : v];
}));

// [left wrist, elbow direction] at each key: the carry's tuck riding the trunk (where it sits against the chest in the
// run, moved with that key's chest); the elbow kept out of the ribs; first and last on the carry's own tuck
// (a baked arm folded right onto the carry's own point pinches the elbow's skin on a crouched body, so the clips hold the
// ball a few centimetres lower and further out than that)
const HIGH_AND_TIGHT = [[0.12, 1.06, 0.27], HOLD.tuckPoleL];
const ELBOW_OUT = [0.65, -0.65, -0.4];
const BRAKE_BALL = [HIGH_AND_TIGHT,
  [[0.12, 1.12, 0.22], ELBOW_OUT], [[0.12, 1.06, 0.2], ELBOW_OUT], [[0.12, 0.98, 0.25], ELBOW_OUT],
  [[0.11, 0.975, 0.28], ELBOW_OUT], HIGH_AND_TIGHT];
const LOW_ELBOW = [0.4, -0.6, -0.7];
const CUT_L_BALL = [HIGH_AND_TIGHT,
  [[0.086, 0.925, 0.3], LOW_ELBOW], [[0.16, 0.81, 0.29], LOW_ELBOW], [[0.24, 0.85, 0.3], LOW_ELBOW], [[0.34, 0.89, 0.31], LOW_ELBOW],
  [[0.36, 0.92, 0.35], LOW_ELBOW], [[0.37, 0.94, 0.4], LOW_ELBOW], [[0.12, 1.05, 0.28], LOW_ELBOW]];
// (leaning to his right the trunk comes over the left arm: that elbow has to go out to clear the ribs)
const OUT_ELBOW = [0.75, -0.6, -0.3];
const CUT_R_BALL = [[HIGH_AND_TIGHT[0], [0.55, -0.7, -0.4]],
  [[0.184, 0.933, 0.264], OUT_ELBOW], [[0.057, 0.819, 0.31], OUT_ELBOW], [[-0.037, 0.875, 0.32], OUT_ELBOW],
  [[-0.12, 0.929, 0.34], OUT_ELBOW], [[-0.13, 0.948, 0.36], OUT_ELBOW], [[-0.12, 0.951, 0.37], OUT_ELBOW], HIGH_AND_TIGHT];

const carried = (name, keys, ball, contact, duration) => ({
  name, duration, contact, keys: keys.map((key, i) => ({ ...key, handL: ball[i][0], poleL: ball[i][1], gripL: 0.75 })),
});
const brakeCarry = carried('brake_carry_clip', brake.keys, BRAKE_BALL, brake.contact, brake.duration);
const cutLCarry = carried('plant_l_carry_clip', plantCut.keys, CUT_L_BALL, plantCut.contact, plantCut.duration);
// not the carried cut mirrored: the ball stays in the left arm when he breaks right too
const cutRCarry = carried('plant_r_carry_clip', plantCut.keys.map(mirrored), CUT_R_BALL,
  { left: plantCut.contact.right, right: plantCut.contact.left }, plantCut.duration);

/** Keyed one-shots and loops ({ name, duration, loop?, keys, mirror? }): `mirror` names the same clip left for right. */
export const RUN_WORK = [brake, plantCut, ready, brakeCarry, cutLCarry, cutRCarry];

// ---------------------------------------------------------------- generated: chopping feet, and the drive out

const flat = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, [[0, v]]]));
// quick short steps in a low wide base, hands up in front
const CHOP_FEET = {
  ...GAIT_STYLES.block,
  ...flat({ cadence: 4.2, duty: 0.6, land: 0.45, width: 0.2, toeOut: 9, hips: 0.84, bob: 0.01, sway: 0.022, kick: 0.125, knee: 0.125, reach: 0.02, landPitch: -6, offPitch: -22,
    pelvis: 20, back: 5, spine: 2, yaw: 3, roll: 3, armFwd: 34, armSwing: 8, armOut: 20, armIn: 10, elbow: 70, elbowSwing: 6, grip: 0.25, clav: 5 }),
  stancePitch: -5, neck: -14, head: -11,
};
// the first steps out: pitched well forward, low, arms hammering, a long push behind
const DRIVE_OUT = {
  ...GAIT_STYLES.run,
  ...flat({ cadence: 3.8, duty: 0.28, land: 0.28, width: 0.11, toeOut: 7, hips: 0.85, bob: 0.028, sway: 0.014, kick: 0.3, knee: 0.3, reach: 0.04, landPitch: -16, offPitch: -44,
    pelvis: 27, back: 10, spine: 4, yaw: 8, roll: 3, armFwd: 12, armSwing: 66, armOut: 12, armIn: 12, elbow: 82, elbowSwing: 22, grip: 0.5, clav: 5 }),
  stancePitch: -15, neck: -20, head: -15,
};

// a defensive back running backward: the pedal's shape, taller, the speed taken in a longer stride more than quicker feet
const BACKPEDAL_QUICK = {
  ...GAIT_STYLES.pedal,
  ...flat({ cadence: 3.8, duty: 0.33, land: 0.5, width: 0.12, hips: 0.87, bob: 0.018, kick: 0.22, knee: 0.16, reach: 0.08, landPitch: -14, offPitch: -36,
    pelvis: 20, back: 8, armSwing: 40, elbowSwing: 14 }),
};

// when each foot is down, as src/motion_author.js footContacts measures these cycles (the tests hold them to it within
// 0.08); drive_out's and backpedal_quick's end a little early, before the toe-off moves faster than the checker's slide
const gait = (name, style, v, left, right) => ({ ...gaitCycle(name, style, v), contact: { left: [left], right: [right] } });

/** Generated loops (gaitCycle(...) definitions). */
export const RUN_LOOPS = [
  gait('chop_feet', CHOP_FEET, 1.2, [0, 0.643], [0.5, 0.143]),
  gait('drive_out', DRIVE_OUT, 4.5, [0.063, 0.29], [0.563, 0.79]),
  gait('backpedal_quick', BACKPEDAL_QUICK, 4.2, [0.063, 0.34], [0.563, 0.84]),
];

// ---------------------------------------------------------------- actions

// the ball high and tight in the left arm (motions.js `tuck`)
const tuck = { hand: 'left', at: HOLD.tuckL, pole: HOLD.tuckPoleL, from: 0, to: 0.05 };
// a one-shot's own clip holds the ball (above): the reach only brings the hand in from the incoming run, then lets the clip
const entry = { ...tuck, until: 0.15, out: 0.15 };
// a loop bent well forward: the point is in body space, so it comes down and out with him
const DRIVE_TUCK = { ...tuck, at: [0.11, 0.99, 0.34] };
// these trunks are bent well over (30 to 50 degrees), which puts the standing `set` point beside the face: the same
// reach, taken out in front of the chest
const handsUp = { hand: 'both', at: [0, 1.1, 0.64], width: 0.15, pole: HOLD.punchPoleL };
const oneShot = (clip, next, fade) => ({ clip, once: true, next, fade });

/** Their actions (FOOTBALL_ACTIONS' shape). */
export const RUN_ACTIONS = {
  brake: oneShot('brake', 'ready', 0.1),
  brake_carry: { ...oneShot('brake_carry_clip', 'carry', 0.1), ik: entry },
  plant_l: oneShot('plant_l', 'run', 0.08),
  plant_r: oneShot('plant_r', 'run', 0.08),
  plant_l_carry: { ...oneShot('plant_l_carry_clip', 'carry', 0.08), ik: entry },
  // (the trunk comes over that arm on the way in too: the reach keeps the elbow out, and the ball just clear of the chest)
  plant_r_carry: { ...oneShot('plant_r_carry_clip', 'carry', 0.08), ik: { ...entry, at: [0.12, 1.06, 0.27], pole: [0.75, -0.6, -0.3] } },
  chop_feet: { blend: ['chop_feet'], fade: 0.12, idleRate: 0.8 },
  backpedal_run: { blend: ['backpedal', 'backpedal_quick'], fade: 0.18 },
  // pass protection's steps with the hands kept up (the engine's own pass_set reach, motions.js)
  set_slide_left: { blend: ['shuffle_left'], fade: 0.15, ik: handsUp },
  set_slide_right: { blend: ['shuffle_right'], fade: 0.15, ik: handsUp },
  set_step_up: { blend: ['drive', 'block'], fade: 0.15, ik: handsUp },
  drive_out: { blend: ['drive_out', 'burst'], fade: 0.12 },
  drive_out_carry: { blend: ['drive_out', 'burst'], fade: 0.12, ik: DRIVE_TUCK },
  ready: { clip: 'ready', fade: 0.25 },
};
