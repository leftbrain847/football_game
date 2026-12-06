// Keyed football actions, written by hand for this repo from how athletes move (nothing traced). Clips named in
// index.js CAPTURED are baked from motion capture instead; their keyed versions here stay as a fallback, unbaked.
// Each clip is a list of keys ({ t: seconds, ...channels }); a key's values carry forward to later keys that leave
// them out, and src/motion_author.js interpolates them with a monotone cubic (a held value stays held: planted feet
// don't drift). Channels and their signs: src/motion_author.js. Body space: +x the body's left, +y up, +z forward (m);
// angles in degrees. plant(x, z, pitch, yaw, lift) places a foot on the turf (heel up pivots on the ball).
import { plantedAnkle as plant, gaitParams, gaitPose } from './gait.js';

/** The pose every keyed clip starts from: a relaxed, ready stand. */
export const BASE_POSE = {
  hips: [0, 0.975, 0], pelvis: [3, 0, 0], back: [2, 0, 0], spine: [0, 0, 0], chest: [0, 0, 0], neck: [-2, 0, 0], head: [-2, 0, 0],
  clavL: [0, 0], clavR: [0, 0], armL: [4, 8, 8], armR: [4, 8, 8], elbowL: [14, 0], elbowR: [14, 0], wristL: [6, 0], wristR: [6, 0], gripL: 0.3, gripR: 0.3,
  legL: [10, 0, 6], legR: [10, 0, 6], kneeL: 20, kneeR: 20, ankleL: [0, 0], ankleR: [0, 0], toeL: 0, toeR: 0,
  footL: plant(0.13, 0.02, 0, 8), footR: plant(-0.13, -0.02, 0, -8), soleL: [0, 8, 1], soleR: [0, -8, 1],
  handL: null, handR: null, poleL: [0.6, -0.2, -0.75], poleR: [-0.6, -0.2, -0.75], ground: 0,
};

/** Overlap: how far (s) each channel trails the body's own timing, so arms and head follow through instead of snapping. */
export const OVERLAP = { neck: 0.02, head: 0.04, clavL: 0.02, clavR: 0.02, armL: 0.04, armR: 0.04, elbowL: 0.07, elbowR: 0.07, wristL: 0.1, wristR: 0.1, gripL: 0.05, gripR: 0.05 };

/** Hand targets shared by clips and actions (body space, m). */
export const HOLD = {
  tuckL: [0.13, 1.1, 0.2], tuckPoleL: [0.3, -0.75, -0.45],      // the ball high and tight in the left arm
  chestL: [0.05, 1.3, 0.28], chestR: [-0.05, 1.32, 0.27],         // the ball at the chest in both hands (a QB)
  punchL: [0.14, 1.28, 0.6], punchR: [-0.14, 1.28, 0.6], punchPoleL: [0.55, -0.8, -0.15], punchPoleR: [-0.55, -0.8, -0.15],
};
const tuck = { handL: HOLD.tuckL, poleL: HOLD.tuckPoleL, gripL: 0.75 };

// a frame of the generated gait as a pose (cross-fades from a run then meet the same body)
const runPose = (v, p) => { const g = gaitPose(gaitParams('run', v), p); for (const k of Object.keys(g)) if (k.startsWith('_')) delete g[k]; return g; };
const RUN = runPose(5.5, 0.12), RUN2 = runPose(5.5, 0.62);
const CARRY = { ...RUN, ...tuck };

// lying face down: the root at the feet, the body ahead of it (where a dive or a fall ends; get up starts here)
const DOWN = {
  hips: [0, 0.2, 0.9], pelvis: [92, 0, 0], back: [-6, 0, 0], spine: [-4, 0, 0], chest: [-6, 0, 0], neck: [-28, 0, 0], head: [-20, 12, 0],
  armL: [150, 40, -20], armR: [150, 40, -20], elbowL: [95, 0], elbowR: [95, 0], wristL: [-10, 0], wristR: [-10, 0], gripL: 0.3, gripR: 0.3, clavL: [8, 0], clavR: [8, 0],
  legL: [0, 8, 10], legR: [0, 8, 10], kneeL: 12, kneeR: 18, ankleL: [-40, 0], ankleR: [-40, 0], footL: null, footR: null, soleL: [0, 0, 0], soleR: [0, 0, 0],
  handL: null, handR: null, ground: 1,
};
// lying on the back, feet toward the root (where a slide ends; get up from the back starts here)
const DOWN_BACK = {
  hips: [0, 0.2, -0.55], pelvis: [-88, 0, 0], back: [2, 0, 0], spine: [2, 0, 0], chest: [0, 0, 0], neck: [8, 0, 0], head: [4, 0, 0],
  armL: [20, 30, 0], armR: [20, 30, 0], elbowL: [60, 0], elbowR: [60, 0], legL: [32, 10, 14], legR: [4, 6, 10], kneeL: 55, kneeR: 10,
  ankleL: [10, 0], ankleR: [10, 0], footL: [0.2, 0.07, 0.27], footR: [-0.21, 0.1, 0.37], soleL: [0, 0, 0], soleR: [0, 0, 0], handL: null, handR: null, ground: 1,
};

// ---------------------------------------------------------------- stances

const stance2 = {
  name: 'stance2', duration: 0.55,
  keys: [
    { t: 0 },
    { t: 0.22, hips: [0, 0.88, -0.02], pelvis: [16, 0, 0], footL: plant(0.15, 0.1, 0, 6), footR: plant(-0.16, -0.22, -10, -8), soleR: [-10, -8, 1] },
    { t: 0.4, hips: [0, 0.79, -0.06], pelvis: [30, 0, 0], back: [10, 0, 0], spine: [6, 0, 0], neck: [-22, 0, 0], head: [-18, 0, 0],
      armL: [28, 10, 10], armR: [28, 10, 10], elbowL: [30, 0], elbowR: [30, 0], gripL: 0.45, gripR: 0.45, legL: [40, 4, 6], legR: [30, 4, 6], kneeL: 60, kneeR: 60,
      footL: plant(0.16, 0.12, 0, 6), footR: plant(-0.17, -0.26, -22, -8), soleR: [-22, -8, 1] },
    { t: 0.55, hips: [0, 0.8, -0.05] },
  ],
};

const stance3 = {
  name: 'stance3', duration: 0.75,
  keys: [
    { t: 0 },
    { t: 0.18, hips: [0, 0.9, -0.03], pelvis: [22, 0, 0], footL: plant(0.21, 0.06, 0, 8), footR: plant(-0.21, -0.16, -6, -6), soleR: [-6, -6, 1], soleL: [0, 8, 1] },
    { t: 0.42, hips: [0, 0.7, -0.14], pelvis: [62, 0, 0], back: [6, 0, 0], neck: [-38, 0, 0], head: [-28, 0, 0],
      handR: [-0.2, 0.25, 0.5], poleR: [-0.3, -0.2, -0.6], armL: [30, 12, 20], elbowL: [80, 0], legL: [60, 14, 18], legR: [50, 14, 18], kneeL: 90, kneeR: 90,
      footR: plant(-0.22, -0.2, -18, -6), soleR: [-18, -6, 1] },
    { t: 0.6, hips: [0, 0.62, -0.18], pelvis: [74, 0, 0], back: [8, 0, 0], spine: [6, 0, 0], chest: [-2, 0, 0], neck: [-50, 0, 0], head: [-40, 0, 0], clavR: [-12, 20],
      handR: [-0.22, 0.09, 0.47], handL: [0.2, 0.5, 0.3], poleL: [0.4, -0.3, -0.5], gripR: 0.55, gripL: 0.5 },
    { t: 0.75, hips: [0, 0.625, -0.18] },
  ],
};

const qbCenter = {
  name: 'stance_qb_center', duration: 0.6,
  keys: [
    { t: 0 },
    { t: 0.25, hips: [0, 0.88, -0.02], pelvis: [14, 0, 0], footL: plant(0.2, 0.02, 0, 8), footR: plant(-0.2, -0.04, 0, -8) },
    { t: 0.45, hips: [0, 0.8, -0.08], pelvis: [30, 0, 0], back: [6, 0, 0], neck: [-14, 0, 0], head: [-12, 0, 0],
      handR: [-0.02, 0.7, 0.46], handL: [0.03, 0.65, 0.46], poleR: [-0.5, -0.3, -0.4], poleL: [0.5, -0.3, -0.4], gripL: 0.1, gripR: 0.1, legL: [40, 4, 8], legR: [40, 4, 8], kneeL: 50, kneeR: 50 },
    { t: 0.6, hips: [0, 0.805, -0.08] },
  ],
};

const qbGun = {
  name: 'stance_qb_gun', duration: 0.5,
  keys: [
    { t: 0 },
    { t: 0.3, hips: [0, 0.9, -0.03], pelvis: [12, 0, 0], back: [3, 0, 0], neck: [-6, 0, 0], head: [-6, 0, 0],
      footL: plant(0.17, 0.04, 0, 8), footR: plant(-0.17, -0.08, 0, -10),
      handL: [0.12, 1.0, 0.33], handR: [-0.12, 1.0, 0.33], poleL: [0.6, -0.6, -0.3], poleR: [-0.6, -0.6, -0.3], gripL: 0.15, gripR: 0.15, kneeL: 35, kneeR: 35 },
    { t: 0.5, hips: [0, 0.905, -0.03] },
  ],
};

// ---------------------------------------------------------------- the throw (right-handed)
// set with the ball at the chest -> load the back foot, separate the ball up past the ear, front arm at the target ->
// stride -> front foot plants closed -> hips open, shoulders follow (separation) -> arm whips through high, release
// over the front foot -> follow-through down across the body to the left hip, back foot comes through -> recover.
const THROW_RELEASE = 0.65;
const throwClip = {
  name: 'throw', duration: 1.45, events: { release: THROW_RELEASE },
  lag: { armR: 0, elbowR: 0.015, wristR: 0.03, clavR: 0 }, // the throwing arm leads: it is the whip, not a follower
  flow: ['armR', 'elbowR', 'wristR', 'pelvis', 'back', 'spine', 'chest'],   // and its speed carries through the release
  keys: [
    { t: 0, hips: [0, 0.94, 0], pelvis: [6, -22, 0], back: [3, -8, 0], chest: [0, -6, 0], neck: [-4, 18, 0], head: [-4, 16, 0],
      handL: HOLD.chestL, handR: HOLD.chestR, poleL: [0.6, -0.6, -0.2], poleR: [-0.6, -0.6, -0.3], gripR: 0.55, gripL: 0.3,
      footL: plant(0.15, 0.04, 0, 14), footR: plant(-0.16, -0.14, 0, -18), soleL: [0, 14, 1], soleR: [0, -18, 1], kneeL: 30, kneeR: 30 },
    { t: 0.2, hips: [-0.04, 0.92, -0.05], pelvis: [4, -40, 4], back: [0, -12, 2], spine: [-3, -8, 0], chest: [-3, -10, 0], neck: [-2, 28, 0], head: [-4, 30, 0],
      handL: null, handR: null, armL: [82, 8, 0], elbowL: [28, 0], gripL: 0.2,
      armR: [-14, 80, -55], elbowR: [100, 10], wristR: [-25, 0], clavR: [6, -6], clavL: [4, 6] },
    { t: 0.34, hips: [-0.03, 0.9, -0.02], pelvis: [4, -44, 5], chest: [-4, -12, 0], neck: [-2, 32, 0], head: [-4, 34, 0], armR: [-20, 82, -72], elbowR: [102, 10],
      footL: plant(0.17, 0.2, 6, 20, 0.08), soleL: [6, 20, 1] },
    { t: 0.44, hips: [0.0, 0.89, 0.05], pelvis: [6, -18, 2], back: [4, -10, 0], chest: [-4, -14, 0], armR: [-16, 84, -88], elbowR: [100, 10], armL: [70, 20, -10], elbowL: [50, 0],
      footL: plant(0.19, 0.36, 0, 22), soleL: [0, 22, 1] },
    { t: 0.53, hips: [0.02, 0.885, 0.08], pelvis: [6, 4, -2], back: [3, -8, -2], spine: [0, -6, -2], chest: [-2, -8, -2], neck: [-6, 14, 0], head: [-6, 12, 0],
      armR: [-6, 90, -80], elbowR: [96, 5], armL: [40, 30, -20], elbowL: [95, 0], clavR: [10, 6] },
    { t: 0.6, hips: [0.025, 0.88, 0.11], pelvis: [7, 12, -3], back: [4, 2, -4], spine: [2, 0, -4], chest: [0, 0, -4], neck: [-8, 0, 0], head: [-6, -2, 0],
      armR: [4, 134, -45], elbowR: [84, -5], wristR: [-10, 0] },
    { t: THROW_RELEASE, hips: [0.03, 0.88, 0.14], pelvis: [9, 18, -4], back: [6, 6, -8], spine: [3, 4, -8], chest: [0, 4, -8], neck: [-8, -8, 10], head: [-6, -10, 8],
      armR: [34, 128, 20], elbowR: [26, -25], wristR: [20, 0], armL: [26, 26, -10], elbowL: [110, 0], gripR: 0.1,
      footR: plant(-0.14, -0.12, -38, -10), soleR: [-38, -10, 1] },
    { t: 0.78, hips: [0.04, 0.86, 0.17], pelvis: [14, 26, -4], back: [16, 10, -4], spine: [6, 6, -4], chest: [2, 6, 0], neck: [-16, -16, 0], head: [-12, -14, 0],
      armR: [70, 36, 64], elbowR: [16, -70], wristR: [20, 0], armL: [10, 20, 0], elbowL: [90, 0], gripR: 0.25, clavR: [2, 18],
      footR: plant(-0.1, 0.02, -20, 10, 0.1), soleR: [-20, 10, 0.4] },
    { t: 0.98, hips: [0.02, 0.9, 0.16], pelvis: [8, 24, -2], back: [8, 8, 0], spine: [3, 4, 0], neck: [-8, -16, 0], head: [-8, -14, 0],
      armR: [30, 20, 40], elbowR: [40, -30], wristR: [8, 0], clavR: [0, 6],
      footR: plant(-0.12, 0.18, 0, 6), soleR: [0, 6, 1] },
    { t: 1.45, hips: [0.01, 0.95, 0.14], pelvis: [4, 18, 0], back: [3, 4, 0], spine: [0, 0, 0], chest: [0, 0, 0], neck: [-4, -10, 0], head: [-4, -10, 0],
      armL: [6, 8, 8], elbowL: [18, 0], armR: [6, 8, 10], elbowR: [18, 0], wristR: [6, 0], gripR: 0.3, gripL: 0.3, clavR: [0, 0], clavL: [0, 0] },
  ],
};

// the QB hands off to his right: open, reach the ball into the back's belly, ride it, pull the hands away, carry out
const handoff = {
  name: 'handoff', duration: 1.1,
  keys: [
    { t: 0, hips: [0, 0.92, 0], pelvis: [8, 0, 0], handL: HOLD.chestL, handR: HOLD.chestR, poleL: [0.6, -0.6, -0.2], poleR: [-0.6, -0.6, -0.3], gripR: 0.5,
      footL: plant(0.15, 0.02, 0, 8), footR: plant(-0.15, -0.02, 0, -8) },
    { t: 0.2, hips: [-0.05, 0.89, -0.02], pelvis: [12, -45, 0], back: [4, -10, 0], neck: [-6, 20, 0], head: [-8, 20, 0],
      footR: plant(-0.3, -0.12, 0, -50), soleR: [0, -50, 1], footL: plant(0.12, 0.02, -10, -10), soleL: [-10, -10, 1],
      handL: [-0.17, 1.28, 0.2], handR: [-0.24, 1.3, 0.13] },
    { t: 0.4, hips: [-0.12, 0.86, -0.04], pelvis: [16, -70, 0], back: [8, -14, 0], neck: [-10, 30, 0], head: [-10, 26, 0],
      handR: [-0.42, 1.04, 0.2], handL: [-0.32, 1.1, 0.1], poleR: [-0.3, -0.8, -0.3], poleL: [0.2, -0.8, -0.4] },
    { t: 0.62, hips: [-0.14, 0.86, -0.04], handR: [-0.46, 1.03, 0.08], handL: [-0.3, 1.06, 0.02] },
    { t: 0.78, handR: null, handL: null, armR: [20, 14, 20], elbowR: [40, 0], armL: [20, 20, 30], elbowL: [80, 0], gripR: 0.2 },
    { t: 1.1, hips: [-0.08, 0.92, 0], pelvis: [6, -50, 0], back: [3, -8, 0], neck: [-4, 34, 0], head: [-4, 30, 0], armL: [10, 10, 10], elbowL: [30, 0], armR: [10, 10, 10], elbowR: [24, 0],
      footL: plant(0.05, 0.12, 0, -30), soleL: [0, -30, 1] },
  ],
};

// ---------------------------------------------------------------- catches (the hands reach the ball, give, tuck it away)

const catchChest = {
  name: 'catch', duration: 1.0, events: { secure: 0.5 },
  keys: [
    { t: 0, ...RUN, gripL: 0.3, gripR: 0.3 },
    { t: 0.22, hips: [0, 0.93, 0.02], pelvis: [8, 0, 0], back: [4, 0, 0], spine: [2, 0, 0], chest: [0, 0, 0], neck: [-8, 0, 0], head: [-6, 0, 0],
      footL: plant(0.13, 0.12, 0, 6), footR: plant(-0.13, -0.18, -12, -6), soleL: [0, 6, 1], soleR: [-12, -6, 1], ankleL: [0, 0], ankleR: [0, 0],
      handL: [0.07, 1.36, 0.46], handR: [-0.07, 1.38, 0.46], poleL: [0.6, -0.6, -0.1], poleR: [-0.6, -0.6, -0.1], gripL: 0.05, gripR: 0.05 },
    { t: 0.42, handL: [0.07, 1.36, 0.5], handR: [-0.07, 1.38, 0.5] },
    { t: 0.52, hips: [0, 0.91, 0.0], back: [8, 0, 0], handL: [0.06, 1.3, 0.36], handR: [-0.06, 1.32, 0.36], gripL: 0.45, gripR: 0.45 },
    { t: 0.72, handL: HOLD.tuckL, poleL: HOLD.tuckPoleL, handR: [0.06, 1.16, 0.3], gripL: 0.75, back: [6, 4, 0] },
    { t: 1.0, hips: [0, 0.94, 0.0], back: [3, 0, 0], handR: null, armR: [8, 10, 10], elbowR: [30, 0], gripR: 0.3 },
  ],
};

const catchHigh = {
  name: 'catch_high', duration: 1.1, events: { secure: 0.45 },
  keys: [
    { t: 0, ...RUN },
    { t: 0.16, hips: [0, 0.86, 0], pelvis: [14, 0, 0], back: [6, 0, 0], neck: [-6, 0, 0], head: [-6, 0, 0], armL: [70, 14, 10], armR: [70, 14, 10], elbowL: [60, 0], elbowR: [60, 0],
      footL: plant(0.13, 0.05, 0, 6), footR: plant(-0.13, -0.05, 0, -6), soleL: [0, 6, 1], soleR: [0, -6, 1], ankleL: [0, 0], ankleR: [0, 0] },
    { t: 0.3, hips: [0, 1.12, 0.03], pelvis: [0, 0, 0], back: [-6, 0, 0], spine: [-4, 0, 0], chest: [-4, 0, 0], neck: [-18, 0, 0], head: [-22, 0, 0],
      handL: [0.08, 2.1, 0.32], handR: [-0.08, 2.12, 0.32], poleL: [0.7, 0.1, 0.1], poleR: [-0.7, 0.1, 0.1], gripL: 0.05, gripR: 0.05,
      footL: plant(0.12, 0.04, -40, 6, 0.06), footR: plant(-0.12, -0.08, -50, -6, 0.1), soleL: [-40, 6, 1], soleR: [-50, -6, 1] },
    { t: 0.42, hips: [0, 1.2, 0.04], handL: [0.07, 2.18, 0.34], handR: [-0.07, 2.2, 0.34], footL: plant(0.12, 0.04, -45, 6, 0.16), footR: plant(-0.12, -0.12, -50, -6, 0.22) },
    { t: 0.56, hips: [0, 1.08, 0.04], handL: [0.06, 1.7, 0.3], handR: [-0.06, 1.72, 0.3], gripL: 0.5, gripR: 0.5, footL: plant(0.13, 0.06, -20, 6, 0.04), footR: plant(-0.13, -0.08, -30, -6, 0.08) },
    { t: 0.66, hips: [0, 0.86, 0.03], pelvis: [16, 0, 0], back: [10, 0, 0], neck: [-14, 0, 0], head: [-10, 0, 0], handL: [0.1, 1.24, 0.3], handR: [-0.02, 1.22, 0.32],
      footL: plant(0.14, 0.06, 0, 6), footR: plant(-0.14, -0.08, 0, -6), soleL: [0, 6, 1], soleR: [0, -6, 1] },
    { t: 0.82, handL: HOLD.tuckL, poleL: HOLD.tuckPoleL, handR: [0.05, 1.15, 0.3], gripL: 0.75 },
    { t: 1.1, hips: [0, 0.95, 0.02], pelvis: [5, 0, 0], back: [3, 0, 0], neck: [-4, 0, 0], head: [-4, 0, 0], handR: null, armR: [8, 10, 10], elbowR: [30, 0], gripR: 0.3 },
  ],
};

const catchLow = {
  name: 'catch_low', duration: 1.0, events: { secure: 0.45 },
  keys: [
    { t: 0, ...RUN },
    { t: 0.24, hips: [0, 0.76, -0.05], pelvis: [34, 0, 0], back: [14, 0, 0], spine: [8, 0, 0], neck: [-6, 0, 0], head: [6, 0, 0],
      footL: plant(0.17, 0.18, 0, 8), footR: plant(-0.16, -0.24, -24, -8), soleL: [0, 8, 1], soleR: [-24, -8, 1], ankleL: [0, 0], ankleR: [0, 0],
      handL: [0.07, 0.6, 0.55], handR: [-0.07, 0.6, 0.55], poleL: [0.5, -0.4, -0.5], poleR: [-0.5, -0.4, -0.5], gripL: 0.05, gripR: 0.05 },
    { t: 0.4, handL: [0.07, 0.56, 0.6], handR: [-0.07, 0.56, 0.6] },
    { t: 0.5, handL: [0.07, 0.72, 0.42], handR: [-0.06, 0.74, 0.42], gripL: 0.5, gripR: 0.5, hips: [0, 0.8, -0.04] },
    { t: 0.72, hips: [0, 0.9, -0.01], pelvis: [16, 0, 0], back: [8, 0, 0], spine: [2, 0, 0], neck: [-10, 0, 0], head: [-6, 0, 0], handL: HOLD.tuckL, poleL: HOLD.tuckPoleL, handR: [0.05, 1.12, 0.3], gripL: 0.75 },
    { t: 1.0, hips: [0, 0.95, 0], pelvis: [6, 0, 0], back: [3, 0, 0], handR: null, armR: [8, 10, 10], elbowR: [30, 0], gripR: 0.3,
      footL: plant(0.14, 0.08, 0, 8), footR: plant(-0.14, -0.1, 0, -8), soleR: [0, -8, 1] },
  ],
};

// over the shoulder, on the run (an upper-body layer: the run's legs carry on): head turned back over the left
// shoulder, hands up in a basket, pinkies together, then the ball into the tuck
const catchOver = {
  name: 'catch_over', duration: 1.0, events: { secure: 0.55 },
  keys: [
    { t: 0, ...RUN },
    { t: 0.25, back: [2, 12, 0], spine: [0, 10, 0], chest: [-2, 8, 0], neck: [-10, 40, 0], head: [-14, 36, -6],
      handL: [0.12, 1.6, 0.32], handR: [-0.02, 1.62, 0.36], poleL: [0.7, -0.4, -0.2], poleR: [-0.5, -0.5, -0.3], gripL: 0.05, gripR: 0.05 },
    { t: 0.5, handL: [0.14, 1.66, 0.3], handR: [0.0, 1.68, 0.34] },
    { t: 0.62, handL: [0.12, 1.36, 0.26], handR: [0.0, 1.38, 0.3], gripL: 0.5, gripR: 0.5, neck: [-8, 20, 0], head: [-8, 14, 0] },
    { t: 0.8, back: [4, 0, 0], spine: [2, 0, 0], chest: [0, 0, 0], neck: [-6, 0, 0], head: [-6, 0, 0], handL: HOLD.tuckL, poleL: HOLD.tuckPoleL, handR: [0.05, 1.14, 0.3], gripL: 0.75 },
    { t: 1.0, handR: null, armR: RUN.armR, elbowR: RUN.elbowR, gripR: 0.4 },
  ],
};

// a running back taking the handoff on the run (upper-body layer): inside (left) arm up across the chest, outside
// arm low, a pocket for the ball; then both close on it
const handoffTake = {
  name: 'handoff_take', duration: 0.9, events: { secure: 0.5 },
  keys: [
    { t: 0, ...RUN },
    { t: 0.2, back: [8, 0, 0], handL: [-0.06, 1.38, 0.2], poleL: [0.6, 0.2, 0.1], handR: [0.02, 0.98, 0.24], poleR: [-0.5, -0.6, -0.3], gripL: 0.1, gripR: 0.1, neck: [-12, 0, 0], head: [-8, 0, 0] },
    { t: 0.45, handL: [-0.04, 1.28, 0.22], handR: [0.02, 1.04, 0.24] },
    { t: 0.56, handL: [0.02, 1.2, 0.24], handR: [0.04, 1.06, 0.26], gripL: 0.6, gripR: 0.6 },
    { t: 0.75, handL: HOLD.tuckL, poleL: HOLD.tuckPoleL, handR: [0.06, 1.12, 0.3], gripL: 0.75 },
    { t: 0.9, handR: null, armR: RUN.armR, elbowR: RUN.elbowR, gripR: 0.4 },
  ],
};

// ---------------------------------------------------------------- the ball carrier's moves (the ball tucked left)

// jab right (head and shoulders sell it), push off the right foot and break left
const juke = {
  name: 'juke', duration: 0.78,
  keys: [
    { t: 0, ...CARRY },
    { t: 0.14, hips: [-0.08, 0.86, 0], pelvis: [16, -10, 10], back: [8, -6, 6], chest: [0, -6, 4], neck: [-14, -12, 0], head: [-10, -16, 0],
      footR: plant(-0.42, 0.12, 0, -14), soleR: [0, -14, 1], footL: plant(0.1, -0.12, -20, 8), soleL: [-20, 8, 1], ankleL: [0, 0], ankleR: [0, 0],
      armR: [30, 30, 10], elbowR: [70, 0] },
    { t: 0.26, hips: [-0.1, 0.84, 0], pelvis: [18, -6, 12], back: [10, -4, 8] },
    { t: 0.4, hips: [0.12, 0.88, 0.02], pelvis: [14, 12, -10], back: [8, 6, -8], chest: [0, 6, -4], neck: [-14, 14, 0], head: [-10, 18, 0],
      footR: plant(-0.36, 0.1, -42, -14), soleR: [-42, -14, 1], footL: plant(0.42, 0.22, 0, 14, 0.04), soleL: [0, 14, 1], armR: [-10, 30, 0], elbowR: [80, 0] },
    { t: 0.5, footL: plant(0.44, 0.24, 0, 16), hips: [0.2, 0.86, 0.04] },
    { t: 0.62, hips: [0.16, 0.9, 0.04], pelvis: [12, 8, -6], footR: plant(-0.02, 0.14, -10, -6, 0.1), soleR: [-10, -6, 0.5] },
    { t: 0.78, ...CARRY, hips: [0.06, RUN.hips[1], 0.02] },
  ],
};

// plant the right foot outside, sink, lean into the new line, push off and go left
const cut = {
  name: 'cut', duration: 0.6,
  keys: [
    { t: 0, ...CARRY },
    { t: 0.12, hips: [-0.06, 0.87, -0.02], pelvis: [16, 14, -4], back: [6, 6, -6], chest: [0, 6, -4], neck: [-12, 14, 0], head: [-10, 18, 0],
      footR: plant(-0.36, 0.14, 4, -10), soleR: [4, -10, 1], footL: plant(0.06, -0.18, -26, 10), soleL: [-26, 10, 1], ankleL: [0, 0], ankleR: [0, 0], armR: [20, 24, 10], elbowR: [80, 0] },
    { t: 0.24, hips: [-0.04, 0.83, 0.0], pelvis: [20, 20, -12], back: [8, 8, -10] },
    { t: 0.38, hips: [0.12, 0.88, 0.06], pelvis: [16, 24, -10], footR: plant(-0.3, 0.1, -46, -10), soleR: [-46, -10, 1], footL: plant(0.36, 0.3, 0, 30, 0.05), soleL: [0, 30, 1], armR: [-20, 20, 0], elbowR: [90, 0] },
    { t: 0.46, footL: plant(0.38, 0.32, 0, 32) },
    { t: 0.6, ...CARRY, hips: [0.08, RUN.hips[1], 0.04], pelvis: [RUN.pelvis[0], 10, 0] },
  ],
};

// plant the left foot, turn the back to the tackler and come all the way round (clockwise from above), ball tucked
const ring = (a, r, o = [0, 0]) => [o[0] + Math.sin((a * Math.PI) / 180) * r, o[1] + Math.cos((a * Math.PI) / 180) * r];
const spinKey = (t, a, lift) => {
  const R = ring(a - 90, 0.32, [0.06, 0.04]); // the right foot circles the planted left
  return { t, pelvis: [12, a, 0], footR: plant(R[0], R[1], -10, a - 10, lift), soleR: [-10, a - 10, 1], footL: plant(0.06, 0.04, -24, a + 8), soleL: [-24, a + 8, 1] };
};
const spin = {
  name: 'spin', duration: 0.85,
  keys: [
    { t: 0, ...CARRY },
    { t: 0.1, hips: [0.04, 0.87, 0.02], pelvis: [14, 10, 0], back: [8, 0, 0], neck: [-12, 0, 0], head: [-8, 0, 0], footL: plant(0.06, 0.04, 0, 8), soleL: [0, 8, 1],
      footR: plant(-0.26, -0.18, -20, -10), soleR: [-20, -10, 1], armR: [40, 30, 20], elbowR: [90, 0], ankleL: [0, 0], ankleR: [0, 0] },
    { ...spinKey(0.22, -60, 0.08), hips: [0.04, 0.88, 0.04], neck: [-10, -30, 0], head: [-8, -40, 0], armR: [60, 40, 10], elbowR: [100, 0] },
    { ...spinKey(0.36, -150, 0.1), neck: [-10, -40, 0], head: [-8, -50, 0] },
    { ...spinKey(0.5, -240, 0.06), neck: [-10, -20, 0], head: [-8, -20, 0] },
    { ...spinKey(0.62, -320, 0) , neck: [-12, 0, 0], head: [-8, 0, 0] },
    { t: 0.85, ...CARRY, pelvis: [RUN.pelvis[0], -360 + RUN.pelvis[1], RUN.pelvis[2]], hips: [0.02, RUN.hips[1], 0.02],
      footL: plant(RUN.footL[0], RUN.footL[2], 0, 8), footR: plant(RUN.footR[0], RUN.footR[2], 0, -8), soleL: [0, 8, 1], soleR: [0, -8, 1] },
  ],
};

// the stiff-arm (upper-body layer over the run): load the right arm at the chest, then shove it straight out from the
// shoulder to his right, a little forward, the heel of the hand leading (a tackler at his side), and lock it
const stiffArm = {
  name: 'stiff_arm', duration: 0.9,
  keys: [
    { t: 0, ...CARRY },
    { t: 0.14, back: [8, 6, -2], chest: [0, 6, -2], armR: [30, 30, 30], elbowR: [120, 0], wristR: [0, 0], gripR: 0.2, neck: [-6, -10, 0], head: [-4, -14, 0] },
    { t: 0.28, back: [8, -10, 4], spine: [3, -6, 2], chest: [2, -6, 2], armR: [40, 88, 0], elbowR: [6, 0], wristR: [-70, 0], gripR: 0, clavR: [6, 10] },
    { t: 0.9, back: [8, -8, 4], armR: [38, 86, 0], elbowR: [10, 0] },
  ],
};

// cover up in traffic (upper-body layer): both arms over the ball, shoulders rolled in
const protect = {
  name: 'protect', duration: 0.5,
  keys: [
    { t: 0, ...CARRY },
    { t: 0.25, back: [16, 0, 0], spine: [8, 0, 0], chest: [6, 0, 0], neck: [-18, 0, 0], head: [-12, 0, 0], clavL: [-4, 18], clavR: [-4, 18],
      handL: [0.1, 1.08, 0.22], handR: [0.06, 1.14, 0.32], poleR: [-0.5, -0.6, -0.4], gripR: 0.6, gripL: 0.85 },
    { t: 0.5 },
  ],
};

// lower the pads into the tackler: drop, lead with the right shoulder and forearm, drive through on short steps
const truck = {
  name: 'truck', duration: 0.8,
  keys: [
    { t: 0, ...CARRY },
    { t: 0.16, hips: [0, 0.82, 0.02], pelvis: [30, 14, 0], back: [14, 10, 0], spine: [6, 6, 0], chest: [4, 4, 0], neck: [-36, -10, 0], head: [-24, -12, 0],
      armR: [60, 30, 30], elbowR: [115, 0], gripR: 0.8, clavR: [10, 18],
      footL: plant(0.14, 0.18, 0, 8), footR: plant(-0.14, -0.3, -30, -8), soleL: [0, 8, 1], soleR: [-30, -8, 1], ankleL: [0, 0], ankleR: [0, 0] },
    { t: 0.32, hips: [0, 0.8, 0.12], pelvis: [36, 20, 0], back: [18, 12, 0], footR: plant(-0.14, 0.3, 0, -8, 0.08), soleR: [0, -8, 0.6] },
    { t: 0.44, footR: plant(-0.14, 0.42, 0, -8), soleR: [0, -8, 1], footL: plant(0.14, 0.14, -36, 8), soleL: [-36, 8, 1], hips: [0, 0.8, 0.22] },
    { t: 0.6, hips: [0, 0.82, 0.22], footL: plant(0.13, 0.4, 0, 8, 0.06), soleL: [0, 8, 0.6] },
    { t: 0.8, ...CARRY, hips: [0, RUN.hips[1], 0.1] },
  ],
};

// hurdle a low tackler: plant left, drive the right knee, both legs up and tucked, land on the right and run on
const hurdle = {
  name: 'hurdle', duration: 0.95,
  keys: [
    { t: 0, ...CARRY },
    { t: 0.14, hips: [0, 0.86, 0], pelvis: [14, 0, 0], back: [6, 0, 0], footL: plant(0.1, 0.02, 0, 6), soleL: [0, 6, 1], footR: plant(-0.12, -0.36, -30, -6), soleR: [-30, -6, 1],
      ankleL: [0, 0], ankleR: [0, 0], armR: [-30, 20, 10], elbowR: [80, 0] },
    { t: 0.3, hips: [0, 1.22, 0.08], pelvis: [0, 0, 0], back: [8, 0, 0], neck: [-10, 0, 0], head: [-14, 0, 0],
      footR: [-0.12, 0.76, 0.42], footL: plant(0.1, -0.06, -55, 6, 0.12), soleL: [-55, 6, 1], soleR: [0, 0, 0], ankleR: [10, 0], armR: [70, 30, 20], elbowR: [60, 0] },
    { t: 0.46, hips: [0, 1.34, 0.12], pelvis: [6, 0, 0], footR: [-0.12, 0.8, 0.5], footL: [0.1, 0.72, -0.22], soleL: [0, 0, 0], ankleL: [-30, 0], back: [14, 0, 0] },
    { t: 0.62, hips: [0, 1.12, 0.12], footR: plant(-0.12, 0.3, 6, -6, 0.12), soleR: [6, -6, 0.8], footL: [0.1, 0.5, -0.28] },
    { t: 0.72, hips: [0, 0.88, 0.1], pelvis: [16, 0, 0], footR: plant(-0.12, 0.2, 0, -6), soleR: [0, -6, 1], footL: [0.1, 0.36, -0.12], armR: [10, 20, 10], elbowR: [80, 0] },
    { t: 0.95, ...CARRY, hips: [0, RUN.hips[1], 0.06] },
  ],
};

// give yourself up feet first: sit back, the right leg slides out, the left folds under, the ball in both arms
const slide = {
  name: 'slide', duration: 1.1,
  keys: [
    { t: 0, ...CARRY },
    { t: 0.2, hips: [0, 0.78, -0.08], pelvis: [-6, 0, 0], back: [-4, 0, 0], neck: [6, 0, 0], head: [4, 0, 0],
      footR: plant(-0.12, 0.45, 20, -4, 0.06), soleR: [20, -4, 0.6], footL: plant(0.12, -0.1, -20, 6), soleL: [-20, 6, 1], ankleL: [0, 0], ankleR: [0, 0],
      handL: HOLD.tuckL, handR: [0.05, 1.12, 0.26], poleR: [-0.5, -0.6, -0.4] },
    { t: 0.42, hips: [0, 0.34, -0.25], pelvis: [-40, 0, 0], back: [14, 0, 0], spine: [8, 0, 0], neck: [16, 0, 0], head: [6, 0, 0],
      footR: [-0.12, 0.1, 0.55], soleR: [20, -4, 0], footL: [0.12, 0.12, 0.05], soleL: [0, 0, 0], ankleR: [20, 0], ankleL: [-30, 0],
      handL: [0.1, 0.58, -0.18], handR: [0.0, 0.64, -0.13], ground: 0.6 },
    { t: 0.7, hips: [0, 0.24, -0.45], pelvis: [-62, 0, 0], back: [16, 0, 0], spine: [10, 0, 0], neck: [24, 0, 0], head: [10, 0, 0], footR: [-0.2, 0.1, 0.4], footL: [0.17, 0.08, 0.28],
      legR: [24, 4, 6], kneeR: 6, legL: [40, 12, 20], kneeL: 60, handL: [0.1, 0.44, -0.45], handR: [0.0, 0.48, -0.4], ground: 1 },
    { t: 1.1, ...DOWN_BACK, handL: [0.1, 0.34, -0.74], handR: [-0.02, 0.37, -0.7], poleL: [0.5, -0.2, -0.3], poleR: [-0.5, -0.2, -0.3] },
  ],
};

// ---------------------------------------------------------------- blocking and the rush

// a lineman's punch (from a stance or a set): sink and fire both hands into the chest, thumbs up, then hold
const engage = {
  name: 'engage', duration: 0.5,
  keys: [
    { t: 0, hips: [0, 0.88, -0.04], pelvis: [24, 0, 0], back: [6, 0, 0], neck: [-18, 0, 0], head: [-14, 0, 0], armL: [30, 20, 20], armR: [30, 20, 20], elbowL: [100, 0], elbowR: [100, 0],
      footL: plant(0.22, 0.06, 0, 10), footR: plant(-0.22, -0.12, -8, -10), soleL: [0, 10, 1], soleR: [-8, -10, 1], kneeL: 60, kneeR: 60 },
    { t: 0.12, hips: [0, 0.82, -0.06], pelvis: [28, 0, 0], handL: [0.15, 1.12, 0.26], handR: [-0.15, 1.12, 0.26], poleL: HOLD.punchPoleL, poleR: HOLD.punchPoleR, gripL: 0.2, gripR: 0.2 },
    { t: 0.24, hips: [0, 0.84, 0.04], pelvis: [26, 0, 0], back: [8, 0, 0], handL: HOLD.punchL, handR: HOLD.punchR, gripL: 0.55, gripR: 0.55,
      footL: plant(0.22, 0.18, 0, 10), soleL: [0, 10, 1] },
    { t: 0.5, hips: [0, 0.84, 0.03] },
  ],
};

// swim: club the man's arm down with the left, the right arm goes over the top and through
const rushSwim = {
  name: 'rush_swim', duration: 0.75,
  keys: [
    { t: 0, ...RUN, handL: HOLD.punchL, handR: HOLD.punchR, poleL: HOLD.punchPoleL, poleR: HOLD.punchPoleR },
    { t: 0.14, back: [14, -8, 0], handL: [0.0, 1.0, 0.42], handR: null, armR: [100, 40, 0], elbowR: [70, 0], clavR: [14, 10] },
    { t: 0.3, back: [18, 14, -8], chest: [4, 10, -4], armR: [170, 24, -10], elbowR: [40, 0], neck: [-18, 10, 0], head: [-10, 10, 0] },
    { t: 0.46, back: [22, 20, -6], armR: [40, 50, -20], elbowR: [60, 0], handL: null, armL: [10, 20, 10], elbowL: [80, 0], clavR: [4, -4] },
    { t: 0.75, ...RUN },
  ],
};

// rip: dip the right shoulder under the man's arm and uppercut through, the left hand clears
const rushRip = {
  name: 'rush_rip', duration: 0.7,
  keys: [
    { t: 0, ...RUN, handL: HOLD.punchL, handR: HOLD.punchR, poleL: HOLD.punchPoleL, poleR: HOLD.punchPoleR },
    { t: 0.14, back: [24, -14, 10], spine: [6, -6, 6], handR: null, armR: [-30, 20, 0], elbowR: [90, 0], handL: [0.1, 1.15, 0.46], neck: [-24, 0, 0], head: [-14, 0, 0] },
    { t: 0.32, back: [26, 16, 12], spine: [8, 8, 6], armR: [110, 24, 20], elbowR: [95, 0], clavR: [18, 10] },
    { t: 0.48, back: [20, 18, 4], armR: [140, 20, 10], elbowR: [80, 0], handL: null, armL: [-10, 20, 0], elbowL: [80, 0] },
    { t: 0.7, ...RUN },
  ],
};

// the tackler's wrap (upper-body layer over his run): eyes up, arms shoot round the waist, hands close and squeeze
const wrap = {
  name: 'wrap', duration: 0.6,
  keys: [
    { t: 0, ...RUN },
    { t: 0.14, back: [32, 0, 0], spine: [14, 0, 0], chest: [6, 0, 0], neck: [-26, 0, 0], head: [-20, 14, 0], clavL: [4, 20], clavR: [4, 20],
      handL: [0.36, 1.0, 0.5], handR: [-0.36, 1.0, 0.5], poleL: [0.6, 0.0, -0.3], poleR: [-0.6, 0.0, -0.3], gripL: 0.1, gripR: 0.1 },
    { t: 0.3, handL: [0.12, 0.98, 0.66], handR: [-0.12, 0.98, 0.66] },
    { t: 0.42, handL: [-0.02, 0.96, 0.6], handR: [0.02, 0.96, 0.6], gripL: 0.8, gripR: 0.8 },
    { t: 0.6 },
  ],
};

// ---------------------------------------------------------------- tackles, falls and getting up

const dive = {
  name: 'dive', duration: 1.0,
  keys: [
    { t: 0, ...RUN },
    { t: 0.14, hips: [0, 0.84, 0.05], pelvis: [30, 0, 0], back: [12, 0, 0], spine: [6, 0, 0], neck: [-30, 0, 0], head: [-20, 0, 0], armL: [30, 18, 0], armR: [30, 18, 0], elbowL: [70, 0], elbowR: [70, 0],
      footL: plant(0.12, 0.14, 0, 6), footR: plant(-0.12, -0.2, -30, -6), soleL: [0, 6, 1], soleR: [-30, -6, 1], ankleL: [0, 0], ankleR: [0, 0] },
    { t: 0.32, hips: [0, 0.9, 0.42], pelvis: [64, 0, 0], back: [6, 0, 0], neck: [-40, 0, 0], head: [-26, 0, 0], armL: [150, 20, 0], armR: [150, 20, 0], elbowL: [20, 0], elbowR: [20, 0], gripL: 0.1, gripR: 0.1,
      footL: plant(0.12, 0.14, -60, 6, 0.06), soleL: [-60, 6, 1], footR: null, legR: [-20, 4, 0], kneeR: 40, ankleR: [-40, 0] },
    { t: 0.52, hips: [0, 0.6, 0.8], pelvis: [86, 0, 0], footL: null, legL: [-10, 4, 0], kneeL: 30, ankleL: [-40, 0], armL: [160, 26, 0], armR: [160, 26, 0], ground: 0 },
    { t: 0.68, hips: [0, 0.3, 0.92], pelvis: [92, 0, 0], armL: [130, 40, -10], armR: [130, 40, -10], elbowL: [60, 0], elbowR: [60, 0], ground: 1 },
    { t: 1.0, ...DOWN },
  ],
};

// trip and go down forward: catch the fall on the hands, roll to the belly
const fall = {
  name: 'fall', duration: 1.05,
  keys: [
    { t: 0, ...RUN },
    { t: 0.16, hips: [0, 0.86, 0.12], pelvis: [30, 0, 4], back: [14, 0, 0], neck: [-30, 0, 0], head: [-20, 0, 0], armL: [60, 30, 0], armR: [60, 30, 0], elbowL: [40, 0], elbowR: [40, 0],
      footL: plant(0.12, 0.26, 0, 6), footR: plant(-0.12, -0.3, -40, -6), soleL: [0, 6, 1], soleR: [-40, -6, 1], ankleL: [0, 0], ankleR: [0, 0] },
    { t: 0.36, hips: [0, 0.6, 0.4], pelvis: [56, 0, 6], footL: null, footR: null, legL: [40, 12, 20], kneeL: 60, legR: [20, 6, 4], kneeR: 80, armL: [90, 30, -10], armR: [90, 30, -10], elbowL: [20, 0], elbowR: [20, 0] },
    { t: 0.56, hips: [0, 0.4, 0.62], pelvis: [76, 0, 4], handL: [0.3, 0.06, 1.2], handR: [-0.3, 0.06, 1.2], poleL: [0.6, 0.2, -0.3], poleR: [-0.6, 0.2, -0.3], legL: [30, 6, 4], kneeL: 70, legR: [10, 6, 4], kneeR: 40, ground: 0.4 },
    { t: 0.74, hips: [0, 0.26, 0.82], pelvis: [88, 0, 2], handL: [0.3, 0.05, 1.3], handR: [-0.3, 0.05, 1.3], ground: 1 },
    { t: 1.05, ...DOWN },
  ],
};

// up from the belly: hands under the shoulders, push the chest up, a knee under, a foot planted, stand
const getUp = {
  name: 'getup', duration: 1.6,
  keys: [
    { t: 0, ...DOWN },
    { t: 0.28, handL: [0.32, 0.05, 1.15], handR: [-0.32, 0.05, 1.15], poleL: [0.6, 0.2, -0.3], poleR: [-0.6, 0.2, -0.3], neck: [-30, 0, 0], head: [-20, 0, 0] },
    { t: 0.42, hips: [0, 0.3, 0.76], pelvis: [76, 0, 0], ground: 0.3 },
    { t: 0.55, hips: [0, 0.5, 0.58], pelvis: [64, 0, 0], back: [6, 0, 0], legL: [70, 8, 6], kneeL: 120, legR: [40, 8, 6], kneeR: 110, ankleL: [-30, 0], ankleR: [-30, 0], ground: 0,
      footL: [0.15, 0.1, 0.12], footR: [-0.15, 0.1, 0.08] },
    { t: 0.85, hips: [0, 0.56, 0.42], pelvis: [56, 0, 0], footL: plant(0.15, 0.62, 0, 10), soleL: [0, 10, 1], ground: 0, handL: [0.3, 0.06, 0.95], handR: [-0.24, 0.06, 0.98],
      legR: [10, 6, 6], kneeR: 110, footR: [-0.15, 0.1, -0.02] },
    { t: 1.1, hips: [0, 0.74, 0.3], pelvis: [40, 0, 0], back: [10, 0, 0], neck: [-20, 0, 0], head: [-14, 0, 0], handL: null, handR: null,
      armL: [30, 20, 0], armR: [30, 20, 0], elbowL: [50, 0], elbowR: [50, 0], footR: plant(-0.15, 0.08, -30, -8), soleR: [-30, -8, 1] },
    { t: 1.35, hips: [0, 0.9, 0.14], pelvis: [14, 0, 0], back: [4, 0, 0], footL: plant(0.15, 0.2, 0, 8), footR: plant(-0.14, 0.02, 0, -8), soleR: [0, -8, 1] },
    { t: 1.6, ...BASE_POSE, hips: [0, 0.975, 0.06], footL: plant(0.13, 0.12, 0, 8), footR: plant(-0.13, -0.02, 0, -8) },
  ],
};

// up from the back: sit up, roll to a knee, stand
const getUpBack = {
  name: 'getup_back', duration: 1.7,
  keys: [
    { t: 0, ...DOWN_BACK },
    { t: 0.35, hips: [0, 0.22, -0.5], pelvis: [-40, 0, 0], back: [16, 0, 0], spine: [10, 0, 0], neck: [10, 0, 0], head: [0, 0, 0], legL: [70, 10, 10], kneeL: 110, legR: [50, 10, 10], kneeR: 90, footL: [0.18, 0.09, -0.08], footR: [-0.2, 0.09, 0.02],
      handL: [0.32, 0.05, -0.7], handR: [-0.32, 0.05, -0.7], poleL: [0.5, 0.3, 0.3], poleR: [-0.5, 0.3, 0.3] },
    { t: 0.7, hips: [0, 0.38, -0.25], pelvis: [10, -30, 0], back: [14, 0, 0], neck: [-10, 0, 0], footL: plant(0.16, 0.2, 0, 10), soleL: [0, 10, 1], ground: 0.6,
      handR: [-0.35, 0.05, -0.2], handL: null, armL: [40, 20, 0], elbowL: [60, 0], footR: plant(-0.16, -0.2, 0, -20), soleR: [0, -20, 0.6] },
    { t: 1.0, hips: [0, 0.6, 0.02], pelvis: [36, -10, 0], back: [8, 0, 0], footR: plant(-0.15, -0.12, -30, -8), soleR: [-30, -8, 1], ground: 0, handR: null, armR: [30, 20, 0], elbowR: [50, 0] },
    { t: 1.35, hips: [0, 0.88, 0.04], pelvis: [14, 0, 0], back: [4, 0, 0], neck: [-6, 0, 0], footR: plant(-0.14, -0.02, 0, -8), soleR: [0, -8, 1] },
    { t: 1.7, ...BASE_POSE, hips: [0, 0.975, 0.04], footL: plant(0.13, 0.12, 0, 8) },
  ],
};

// touchdown: load, jump with both fists up, land soft, one more fist pump
const celebrate = {
  name: 'celebrate', duration: 1.7,
  keys: [
    { t: 0 },
    { t: 0.22, hips: [0, 0.82, -0.04], pelvis: [24, 0, 0], back: [10, 0, 0], neck: [-12, 0, 0], head: [-10, 0, 0], armL: [-12, 14, 0], armR: [-12, 14, 0], elbowL: [30, 0], elbowR: [30, 0],
      footL: plant(0.16, 0.04, 0, 10), footR: plant(-0.16, 0.0, 0, -10), soleL: [0, 10, 1], soleR: [0, -10, 1], kneeL: 70, kneeR: 70 },
    { t: 0.4, hips: [0, 1.22, 0], pelvis: [-2, 0, 0], back: [-6, 0, 0], spine: [-4, 0, 0], neck: [-16, 0, 0], head: [-20, 0, 0],
      armL: [95, 24, 0], armR: [95, 24, 0], elbowL: [60, 0], elbowR: [60, 0], gripL: 1, gripR: 1,
      footL: plant(0.15, 0.0, -50, 10, 0.14), footR: plant(-0.15, -0.04, -50, -10, 0.14), soleL: [-50, 10, 1], soleR: [-50, -10, 1] },
    { t: 0.55, hips: [0, 1.28, 0], armL: [165, 22, 0], armR: [165, 22, 0], elbowL: [24, 0], elbowR: [24, 0], footL: plant(0.15, 0.0, -40, 10, 0.22), footR: plant(-0.15, -0.04, -40, -10, 0.22) },
    { t: 0.72, hips: [0, 0.86, 0], pelvis: [16, 0, 0], back: [6, 0, 0], neck: [-6, 0, 0], head: [-6, 0, 0], armL: [120, 30, 0], armR: [120, 30, 0], elbowL: [60, 0], elbowR: [60, 0],
      footL: plant(0.16, 0.04, 0, 10), footR: plant(-0.16, 0.0, 0, -10), soleL: [0, 10, 1], soleR: [0, -10, 1] },
    { t: 0.95, hips: [0, 0.94, 0], pelvis: [6, 10, 0], back: [0, 10, -6], armR: [60, 70, -20], elbowR: [110, 0], armL: [20, 20, 10], elbowL: [60, 0], gripL: 0.6 },
    { t: 1.1, back: [-4, 4, -8], armR: [165, 32, 0], elbowR: [20, 0], neck: [-14, 0, 0], head: [-18, 0, 0] },
    { t: 1.25, armR: [80, 70, -20], elbowR: [105, 0] },
    { t: 1.7, ...BASE_POSE, pelvis: [3, 6, 0], back: [2, 4, 0] },
  ],
};

const idle = {
  name: 'idle', loop: true, duration: 4,
  keys: [
    { t: 0, hips: [0.012, 0.975, 0], pelvis: [3, 2, -1.5], chest: [0, -1, 0], head: [-2, 4, 0] },
    { t: 1.1, chest: [-1.2, -1, 0], armR: [6, 9, 8] },
    { t: 2, hips: [-0.012, 0.972, 0], pelvis: [3, -2, 1.5], chest: [0, 1, 0], head: [-3, -6, 0] },
    { t: 3.1, chest: [-1.2, 1, 0], armL: [6, 9, 8] },
    { t: 4, hips: [0.012, 0.975, 0], pelvis: [3, 2, -1.5], chest: [0, -1, 0], head: [-2, 4, 0], armL: [4, 8, 8], armR: [4, 8, 8] },
  ],
};

/** Every keyed clip, and the moments a game listens for (fractions are of each clip's duration). */
export const KEYED = [idle, stance2, stance3, qbCenter, qbGun, throwClip, handoff, catchChest, catchHigh, catchLow, catchOver, handoffTake,
  juke, cut, spin, stiffArm, protect, truck, hurdle, slide, engage, rushSwim, rushRip, wrap, dive, fall, getUp, getUpBack, celebrate];
export const THROW_RELEASE_AT = THROW_RELEASE / throwClip.duration;
/** Poses other keyed sets start from (motion/contact.js): a running stride, the carry, lying face down and on the back. */
export const POSES = { RUN, RUN2, CARRY, DOWN, DOWN_BACK };
