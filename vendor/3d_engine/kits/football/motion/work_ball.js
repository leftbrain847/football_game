// Ball work: how a passer throws from the platform he is on and how a receiver finishes a catch (kits/football/motion/work.js
// adds them to a library). Same conventions as keys.js: body space, +x his left, +z forward, metres and degrees.
// Every throw is right-handed and starts cocked: the game lets the ball go as the action starts, so each release comes early.
import { HOLD } from './keys.js';
import { plantedAnkle as plant, gaitParams, gaitPose } from './gait.js';
import { POCKET_LOOPS, pocketActions } from './work_pocket.js';


// a frame of the run for the legs under the upper-body clips (the game's own run replaces them)
const RUN = (() => { const g = gaitPose(gaitParams('run', 4), 0.12); for (const k of Object.keys(g)) if (k.startsWith('_')) delete g[k]; return g; })();

// both hands on the ball at the chest
const HOLD_BALL = { handL: [0.08, 1.26, 0.37], handR: [-0.1, 1.28, 0.35], poleL: [0.6, -0.6, -0.2], poleR: [-0.6, -0.6, -0.3], gripL: 0.3, gripR: 0.55 };
// the throwing arm leads: it is the whip, not a follower, and its speed carries through the release
const WHIP = { lag: { armR: 0, elbowR: 0, wristR: 0.015, clavR: 0 }, flow: ['armR', 'elbowR', 'wristR', 'back', 'spine', 'chest'] };
// cocked: the ball by the ear, elbow up, the front arm out at the target
const COCKED = { handL: null, handR: null, armR: [-6, 90, -80], elbowR: [96, 5], wristR: [-25, 0], gripR: 0.55, clavR: [10, 4], armL: [55, 28, -10], elbowL: [65, 0], gripL: 0.2, clavL: [4, 6] };

// ---------------------------------------------------------------- throws from the pocket

// feet set: the front foot is just landing its stride, hips go through, weight onto the front foot, the arm comes down
// across to the left hip and the back foot follows it through
const throwSet = {
  name: 'throw_set', duration: 0.95, ...WHIP, events: { release: 0.11 },
  keys: [
    { t: 0, ...COCKED, hips: [0.01, 0.9, 0.02], pelvis: [5, -16, 2], back: [3, -10, 0], spine: [0, -8, 0], chest: [-2, -10, 0], neck: [-4, 18, 0], head: [-4, 18, 0],
      footL: plant(0.17, 0.28, 8, 18, 0.06), soleL: [8, 18, 1], footR: plant(-0.16, -0.2, 0, -30), soleR: [0, -30, 1], kneeL: 30, kneeR: 30 },
    { t: 0.077, hips: [0.02, 0.89, 0.09], pelvis: [7, 6, -2], back: [4, -2, -3], spine: [1, -3, -3], chest: [0, -4, -3], neck: [-7, 6, 0], head: [-6, 4, 0],
      armR: [8, 104, -68], elbowR: [86, -5], wristR: [-12, 0], armL: [40, 28, -16], elbowL: [90, 0], footL: plant(0.18, 0.35, 5, 20, 0.02), soleL: [5, 20, 1] },
    { t: 0.155, hips: [0.03, 0.88, 0.15], pelvis: [9, 20, -4], back: [6, 6, -8], spine: [3, 5, -8], chest: [0, 5, -7], neck: [-8, -10, 9], head: [-6, -10, 8],
      armR: [40, 98, -42], elbowR: [34, -25], wristR: [16, 0], gripR: 0.1, armL: [26, 24, -8], elbowL: [108, 0], clavR: [8, 12],
      footL: plant(0.19, 0.38, 0, 20), soleL: [0, 20, 1], footR: plant(-0.16, -0.2, -28, -30), soleR: [-28, -30, 1] },
    { t: 0.265, hips: [0.05, 0.86, 0.2], pelvis: [10, 30, -4], back: [8, 12, -5], spine: [3, 8, -4], chest: [1, 8, -2], neck: [-16, -18, 4], head: [-12, -18, 2],
      armR: [74, 44, -8], elbowR: [24, -60], wristR: [28, 0], gripR: 0.25, armL: [8, 24, 0], elbowL: [95, 0], clavR: [2, 20],
      footR: plant(-0.16, -0.2, -42, -30), soleR: [-42, -30, 1] },
    { t: 0.445, hips: [0.07, 0.86, 0.24], pelvis: [10, 40, -2], back: [9, 14, -2], spine: [3, 10, 0], chest: [1, 8, 0], neck: [-20, -24, 0], head: [-14, -22, 0],
      armR: [46, -6, 36], elbowR: [30, -40], wristR: [18, 0], armL: [-6, 24, 0], elbowL: [80, 0],
      footR: plant(-0.19, 0.0, -14, 4, 0.14), soleR: [-14, 4, 0.5] },
    { t: 0.645, hips: [0.05, 0.9, 0.22], pelvis: [7, 26, 0], back: [6, 8, 0], spine: [2, 4, 0], chest: [1, 2, 0], neck: [-10, -16, 0], head: [-8, -16, 0],
      armR: [30, 4, 28], elbowR: [34, -20], wristR: [8, 0], armL: [6, 14, 6], elbowL: [44, 0], clavR: [0, 8], clavL: [0, 0],
      footR: plant(-0.19, 0.16, 0, -4), soleR: [0, -4, 1] },
    { t: 0.95, hips: [0.02, 0.945, 0.2], pelvis: [4, 14, 0], back: [3, 4, 0], spine: [0, 0, 0], chest: [0, 0, 0], neck: [-4, -8, 0], head: [-4, -8, 0],
      armR: [6, 8, 10], elbowR: [18, 0], wristR: [6, 0], gripR: 0.3, gripL: 0.3, armL: [5, 8, 8], elbowL: [16, 0], clavR: [0, 0] },
  ],
};

// off the back foot: weight on the right, chest leaning away, the front leg off the turf, all arm, a high short finish,
// then he rocks back a step
const throwBack = {
  name: 'throw_back', duration: 0.95, ...WHIP, events: { release: 0.11 },
  keys: [
    { t: 0, ...COCKED, hips: [-0.07, 0.91, -0.08], pelvis: [-4, -22, 3], back: [-6, -10, 3], spine: [-4, -8, 2], chest: [-2, -8, 0], neck: [6, 18, -3], head: [2, 18, -3],
      footR: plant(-0.17, -0.1, 0, -30), soleR: [0, -30, 1], footL: plant(0.16, 0.2, 6, 14, 0.14), soleL: [6, 14, 0.7], kneeL: 40, kneeR: 40 },
    { t: 0.077, hips: [-0.08, 0.91, -0.1], pelvis: [-7, -8, 3], back: [-9, -2, 2], spine: [-6, -3, 0], armR: [8, 104, -68], elbowR: [82, -5], wristR: [-12, 0],
      footL: plant(0.17, 0.3, 14, 14, 0.24) },
    { t: 0.155, hips: [-0.08, 0.91, -0.11], pelvis: [-9, 4, 3], back: [-9, 4, -2], spine: [-6, 4, -4], chest: [-3, 4, -4], neck: [8, -6, 4], head: [2, -8, 4],
      armR: [54, 96, -52], elbowR: [34, -20], wristR: [18, 0], gripR: 0.1, armL: [30, 30, -8], elbowL: [100, 0], clavR: [14, 10],
      footL: plant(0.17, 0.36, 18, 12, 0.3), soleL: [18, 12, 0.5] },
    { t: 0.225, armR: [70, 80, -48], elbowR: [20, -25] },
    { t: 0.305, hips: [-0.09, 0.9, -0.13], pelvis: [-10, 4, 3], back: [-6, 2, -1], spine: [-3, 2, -2], chest: [0, 2, -1], neck: [8, -10, 2], head: [4, -12, 2],
      armR: [70, 100, -55], elbowR: [14, -30], wristR: [34, 0], armL: [20, 34, 0], elbowL: [80, 0],
      footL: plant(0.18, 0.3, 12, 12, 0.24) },
    { t: 0.505, hips: [-0.03, 0.9, -0.1], pelvis: [2, 2, 0], back: [3, 0, 0], spine: [1, 0, 0], chest: [0, 0, 0], neck: [-2, -8, 0], head: [-3, -8, 0],
      armR: [66, 46, -20], elbowR: [24, -20], wristR: [20, 0], footL: plant(0.17, 0.12, 0, 12), soleL: [0, 12, 1], footR: plant(-0.17, -0.1, 0, -30) },
    { t: 0.585, footR: plant(-0.17, -0.14, -20, -26, 0.05), soleR: [-20, -26, 0.8] },
    { t: 0.705, hips: [-0.04, 0.89, -0.17], pelvis: [6, 2, 0], back: [3, 2, 0], armR: [44, 14, 20], elbowR: [50, 0], wristR: [10, 0], armL: [14, 16, 6], elbowL: [50, 0],
      footR: plant(-0.19, -0.42, -14, -22), soleR: [-14, -22, 1] },
    { t: 0.95, hips: [-0.03, 0.93, -0.14], pelvis: [4, 0, 0], back: [3, 0, 0], spine: [0, 0, 0], chest: [0, 0, 0], neck: [-3, 0, 0], head: [-3, 0, 0],
      armR: [8, 10, 10], elbowR: [24, 0], wristR: [6, 0], gripR: 0.3, gripL: 0.3, armL: [6, 10, 8], elbowL: [22, 0], clavR: [0, 0], clavL: [0, 0],
      footR: plant(-0.19, -0.42, 0, -20), soleR: [0, -20, 1] },
  ],
};

// ---------------------------------------------------------------- throws on the move (upper body over the run)

const armsEnd = { handL: null, handR: null, armR: [RUN.armR[0], 14, -6], elbowR: RUN.elbowR, wristR: RUN.wristR, armL: [RUN.armL[0], 14, -6], elbowL: RUN.elbowL, clavL: RUN.clavL, clavR: RUN.clavR,
  back: [1, 0, 0], spine: [0, 0, 0], chest: [0, 0, 0], neck: RUN.neck, head: RUN.head, gripL: 0.45, gripR: 0.45 };

// at the target ahead: shoulders opened to it, the arm over the top, trunk tall
const throwRunArms = {
  name: 'throw_run_arms', duration: 0.8, ...WHIP, events: { release: 0.11 },
  keys: [
    { t: 0, ...RUN, ...COCKED, back: [-3, -14, 0], spine: [0, -12, 0], chest: [-2, -10, 0], neck: [-4, 18, 0], head: [-4, 18, 0] },
    { t: 0.077, back: [-3, -4, -2], spine: [0, -4, -3], chest: [-1, -2, -3], neck: [-5, 6, 2], head: [-5, 5, 2], armR: [8, 104, -68], elbowR: [80, -5], wristR: [-10, 0], armL: [44, 28, -12], elbowL: [85, 0] },
    { t: 0.155, back: [-1, 6, -6], spine: [2, 6, -6], chest: [0, 6, -6], neck: [-6, -8, 8], head: [-5, -8, 6], armR: [42, 98, -42], elbowR: [26, -25], wristR: [20, 0], gripR: 0.1,
      armL: [24, 26, -8], elbowL: [105, 0], clavR: [10, 12] },
    { t: 0.285, back: [2, 12, -4], spine: [1, 10, -3], chest: [2, 8, -2], neck: [-9, -13, 3], head: [-7, -12, 2], armR: [74, 40, -18], elbowR: [26, -55], wristR: [26, 0], gripR: 0.25, clavR: [2, 18] },
    { t: 0.38, armL: [RUN.armL[0], 14, -6], elbowL: [88, 0] },
    { t: 0.465, back: [2, 8, -2], spine: [1, 6, 0], chest: [1, 4, 0], armR: [22, 8, 20], elbowR: [72, -20], wristR: [14, 0], armL: [0, 18, 10], elbowL: [90, 0] },
    { t: 0.6, ...armsEnd, back: [1, 4, 0], spine: [0, 3, 0] },
    { t: 0.8, ...armsEnd },
  ],
};

// running to his left, the target off to his right: trunk and head wrung to the right, side-arm across the body
const throwAcrossArms = {
  name: 'throw_across_arms', duration: 0.8, ...WHIP, events: { release: 0.12 },
  keys: [
    { t: 0, ...RUN, ...COCKED, back: [-2, -24, 0], spine: [0, -22, 0], chest: [-2, -14, 0], neck: [-5, -4, 0], head: [-4, -4, 0],
      armR: [-14, 92, -62], elbowR: [92, 10], armL: [50, 14, 20], elbowL: [70, 0] },
    { t: 0.065, back: [-2, -21, 1], spine: [0, -20, 2], chest: [-1, -13, 2], neck: [-5, -5, -2], head: [-4, -5, -2], armR: [8, 98, -52], elbowR: [70, 0], wristR: [-10, 0] },
    { t: 0.13, back: [-1, -17, 3], spine: [0, -17, 4], chest: [0, -12, 4], neck: [-6, -9, -5], head: [-5, -9, -4], armR: [48, 92, -42], elbowR: [34, -30], wristR: [14, 0], gripR: 0.1,
      armL: [26, 18, 16], elbowL: [100, 0], clavR: [8, 10] },
    { t: 0.26, back: [2, -6, 2], spine: [1, -8, 2], chest: [2, -6, 2], neck: [-8, -18, -2], head: [-6, -18, -2], armR: [76, 50, 0], elbowR: [28, -60], wristR: [22, 0], gripR: 0.25, clavR: [2, 18],
      armL: [6, 24, 0], elbowL: [92, 0] },
    { t: 0.38, armL: [RUN.armL[0], 14, -6], elbowL: [88, 0] },
    { t: 0.46, back: [2, -2, 0], spine: [1, -2, 0], chest: [1, -2, 0], neck: [-7, -8, 0], head: [-5, -8, 0], armR: [22, 8, 20], elbowR: [72, -20], wristR: [12, 0] },
    { t: 0.6, ...armsEnd, back: [1, 4, 0], spine: [0, 3, 0] },
    { t: 0.8, ...armsEnd },
  ],
};

// running to his right, the target off to his left: the shoulders turned all the way round to it, the arm over the top
const throwOpenArms = {
  name: 'throw_open_arms', duration: 0.8, ...WHIP, events: { release: 0.11 },
  keys: [
    { t: 0, ...RUN, ...COCKED, back: [-3, 10, 0], spine: [0, 10, 0], chest: [-2, 6, 0], neck: [-4, 16, 0], head: [-4, 16, 0], armL: [62, 40, -20], elbowL: [66, 0] },
    { t: 0.077, elbowL: [88, 0], back: [-3, 17, -2], spine: [0, 17, -3], chest: [-1, 12, -3], neck: [-5, 8, 2], head: [-5, 8, 2], armR: [8, 104, -68], elbowR: [80, -5], wristR: [-10, 0] },
    { t: 0.155, back: [-1, 22, -6], spine: [2, 22, -6], chest: [0, 16, -6], neck: [-6, -2, 8], head: [-5, -2, 6], armR: [42, 96, -54], elbowR: [26, -25], wristR: [20, 0], gripR: 0.1,
      armL: [24, 34, -8], elbowL: [105, 0], clavR: [10, 12] },
    { t: 0.285, back: [2, 28, -4], spine: [1, 24, -3], chest: [2, 16, -2], neck: [-9, -9, 3], head: [-7, -9, 2], armR: [70, 52, -30], elbowR: [20, -55], wristR: [26, 0], gripR: 0.25, clavR: [2, 18],
      armL: [6, 30, 0], elbowL: [95, 0] },
    { t: 0.38, armL: [RUN.armL[0], 14, -6], elbowL: [88, 0] },
    { t: 0.485, back: [2, 20, -2], spine: [1, 16, 0], chest: [1, 10, 0], neck: [-6, -2, 0], head: [-5, -2, 0], armR: [22, 8, 20], elbowR: [72, -20], wristR: [14, 0] },
    { t: 0.6, ...armsEnd, back: [1, 4, 0], spine: [0, 3, 0] },
    { t: 0.8, ...armsEnd },
  ],
};

// ---------------------------------------------------------------- in the pocket

// waiting on the rush and the routes: tall, knees soft, the ball between the two hands at the chest (elbows down), the
// heels taking turns to bounce (the toes never leave their spots), the eyes scanning
const BALL_AT = [0, 1.29, 0.34], HALF = 0.095; // the ball's middle, and each wrist's side of it
const HANDS = (z = 0, y = 0) => ({ handL: [BALL_AT[0] + HALF, BALL_AT[1] + y, BALL_AT[2] + z], handR: [BALL_AT[0] - HALF, BALL_AT[1] + y, BALL_AT[2] + z] });
const ELBOWS = [0.25, -1, -0.2];
const SET_L = (lift) => ({ footL: plant(0.16, 0.1, lift, 12), soleL: [lift, 12, 1] });
const SET_R = (lift) => ({ footR: plant(-0.17, -0.12, lift, -22), soleR: [lift, -22, 1] });
const SET = { ...HANDS(), poleL: ELBOWS, poleR: [-ELBOWS[0], ELBOWS[1], ELBOWS[2]], gripL: 0.25, gripR: 0.35,
  palmL: [0.05, 0.6, 0.8, -1, 0, 0, 1], palmR: [-0.05, 0.6, 0.8, 1, 0, 0, 1],
  pelvis: [7, -12, 0], back: [3, -3, 0], spine: [0, -2, 0], chest: [0, 0, 0], legL: [14, 4, 10], legR: [14, 4, 18], kneeL: 30, kneeR: 30 };
const DOWN_Y = 0.906, UP_Y = 0.934, HEEL = -16; // the bounce: a heel 5 cm up, the hips 3 cm
const beat = (t, side, y, sway, extra) => ({ t, ...SET_L(side > 0 ? HEEL : -1), ...SET_R(side < 0 ? HEEL : -1), hips: [sway, y, -0.01], ...HANDS(0, y - 0.92), ...extra });
const qbSet = {
  name: 'qb_set', duration: 1.2, loop: true,
  keys: [
    { ...SET, ...beat(0, 0, DOWN_Y, 0, { neck: [-4, 16, 0], head: [-4, 10, 0] }) },
    beat(0.15, 1, UP_Y, -0.015),
    beat(0.3, 0, DOWN_Y, 0, { neck: [-4, 8, 0], head: [-5, -4, 0] }),
    beat(0.45, -1, UP_Y, 0.015),
    beat(0.6, 0, DOWN_Y, 0, { neck: [-4, 4, 0], head: [-5, -12, 0] }),
    beat(0.75, 1, UP_Y, -0.015),
    beat(0.9, 0, DOWN_Y, 0, { neck: [-4, 12, 0], head: [-4, 8, 0] }),
    beat(1.05, -1, UP_Y, 0.015),
    beat(1.2, 0, DOWN_Y, 0, { neck: [-4, 16, 0], head: [-4, 10, 0] }),
  ],
};

// one hitch up: gather, the back foot closes on the front one, the front foot steps out again, the back foot resets
const qbHitch = {
  name: 'qb_hitch', duration: 0.45,
  keys: [
    { t: 0, ...SET, ...SET_L(-1), ...SET_R(-1), hips: [0, DOWN_Y, -0.01], neck: [-4, 14, 0], head: [-4, 10, 0] },
    { t: 0.07, ...HANDS(0.03, -0.03), hips: [0.02, 0.88, 0.02], pelvis: [10, -12, 0], ...SET_R(-24) },
    { t: 0.13, ...HANDS(0.05, 0), footR: plant(-0.14, -0.04, -18, -20, 0.08), soleR: [-18, -20, 0.8], hips: [0.03, 0.925, 0.035] },
    { t: 0.19, footR: plant(-0.11, 0.0, 0, -18), soleR: [0, -18, 1], ...SET_L(-1), ...HANDS(0.05, -0.01), hips: [0.0, 0.912, 0.045] },
    { t: 0.26, footL: plant(0.17, 0.2, 6, 12, 0.09), soleL: [6, 12, 0.8], ...HANDS(0.06, 0.01), hips: [-0.03, 0.93, 0.055] },
    { t: 0.33, footL: plant(0.16, 0.1, 0, 12), soleL: [0, 12, 1], footR: plant(-0.11, 0.0, -10, -18), soleR: [-10, -18, 1], ...HANDS(0.04, -0.03), hips: [-0.01, 0.88, 0.04], pelvis: [9, -12, 0] },
    { t: 0.39, footR: plant(-0.15, -0.07, -12, -20, 0.05), soleR: [-12, -20, 0.8] },
    { t: 0.45, ...HANDS(), ...SET_L(-1), ...SET_R(-1), hips: [0, DOWN_Y, -0.01], pelvis: [7, -12, 0] },
  ],
};

// ---------------------------------------------------------------- catches

// on the sideline to his left: tall and stretched, the body one line leaning out over it, both hands at full reach at
// helmet height with the eyes on the ball, both feet left behind on their toes and dragging; then the tuck and a stumble
// out, back under his hips
const toes = (S, x, z, pitch, yaw, lift = 0) => ({ [`foot${S}`]: plant(x, z, pitch, yaw, lift), [`sole${S}`]: [pitch, yaw, 1] });
const REACH_L = [0.76, 1.72, 0.26], REACH_R = [0.62, 1.75, 0.36];
const toeTap = {
  name: 'toe_tap_l', duration: 0.95, events: { secure: 0.32, tuck: 0.68 }, lag: { neck: 0, head: 0, clavL: 0, clavR: 0, wristL: 0, wristR: 0 },
  keys: [
    { t: 0, ...RUN, hips: [-0.06, 0.92, 0], handL: [0.24, 1.3, 0.34], handR: [0.0, 1.3, 0.38], poleL: [0.2, -1, -0.2], poleR: [-0.4, -0.9, 0], girdle: 1,
      gripL: 0.3, gripR: 0.3, ankleL: [0, 0], ankleR: [0, 0], ...toes('L', -0.02, 0.14, -10, 30), ...toes('R', -0.34, -0.08, -30, 30) },
    { t: 0.16, hips: [0.0, 0.95, 0], pelvis: [2, 10, -12], back: [0, 6, -4], spine: [-2, 4, -2], chest: [-2, 2, -2], neck: [-10, 22, 6], head: [-12, 22, 6],
      handL: [0.56, 1.58, 0.34], handR: [0.34, 1.56, 0.46], armL: [77, 42, -30], armR: [42, -14, 0], gripL: 0.05, gripR: 0.05, ...toes('L', -0.14, 0.1, -42, 46, 0.012), ...toes('R', -0.42, -0.12, -48, 40, 0.012) },
    { t: 0.32, hips: [0.15, 0.975, 0.02], pelvis: [0, 14, -26], back: [-4, 6, -8], spine: [-4, 4, -3], chest: [-2, 2, -2], neck: [-20, 30, 14], head: [-24, 34, 12],
      handL: REACH_L, handR: REACH_R, armL: [110, 60, -30], armR: [60, -20, 0], poleL: [0.1, -1, -0.3], poleR: [0, -1, 0.1], gripL: 0.4, gripR: 0.4, ...toes('L', -0.2, 0.08, -52, 56, 0.012), ...toes('R', -0.46, -0.14, -54, 48, 0.012) },
    { t: 0.46, armL: [110, 60, -30], armR: [60, -20, 0], hips: [0.17, 0.945, 0.02], pelvis: [2, 16, -27], handL: [0.73, 1.62, 0.26], handR: [0.6, 1.66, 0.36], gripL: 0.7, gripR: 0.7,
      ...toes('L', -0.17, 0.08, -54, 56, 0.012), ...toes('R', -0.43, -0.14, -56, 48, 0.012) },
    { t: 0.62, hips: [0.14, 0.86, 0.02], pelvis: [10, 22, -18], back: [2, 8, -4], spine: [0, 6, -2], chest: [0, 4, 0], neck: [-12, 14, 8], head: [-10, 14, 8],
      handL: [0.54, 1.34, 0.36], handR: [0.38, 1.36, 0.46], poleL: HOLD.tuckPoleL, ...toes('L', -0.04, 0.12, -20, 46, 0.14) },
    { t: 0.74, hips: [0.12, 0.84, 0.03], pelvis: [16, 24, -8], back: [8, 4, -2], spine: [3, 2, 0], chest: [0, 0, 0], neck: [-12, 4, 2], head: [-10, 4, 2],
      handL: [0.23, 1.06, 0.37], handR: [0.1, 1.1, 0.45], gripL: 0.75, ...toes('L', 0.4, 0.16, 0, 36), ...toes('R', -0.43, -0.14, -50, 48, 0.012) },
    { t: 0.84, ...toes('R', -0.2, -0.04, -14, 30, 0.12), hips: [0.09, 0.87, 0.03], handR: [0.0, 1.04, 0.42], armR: [10, 16, 10], elbowR: [64, 0] },
    { t: 0.95, hips: [0.06, 0.91, 0.03], pelvis: [9, 18, 0], back: [5, 2, 0], spine: [2, 0, 0], neck: [-8, -4, 0], head: [-8, -4, 0],
      handL: [0.15, 1.08, 0.26], handR: [-0.2, 0.96, 0.32], gripR: 0.3, ...toes('R', -0.02, -0.04, 0, 20) },
  ],
};

// square to the passer, take it at the chest, tuck it, plant the right foot and turn up the field over the left shoulder:
// head first, then the shoulders, then the hips (the game turns the root; here they only get ahead of the feet and unwind)
const catchTurn = {
  name: 'catch_turn_l', duration: 0.75, events: { secure: 0.14 }, lag: { armL: 0.01, armR: 0.01, elbowL: 0.02, elbowR: 0.02 },
  keys: [
    { t: 0, hips: [0, 0.92, 0], pelvis: [10, 0, 0], back: [5, 0, 0], spine: [2, 0, 0], chest: [0, 0, 0], neck: [-8, 0, 0], head: [-6, 0, 0],
      handL: [0.135, 1.37, 0.45], handR: [-0.135, 1.37, 0.45], poleL: [0.6, -0.6, -0.1], poleR: [-0.6, -0.6, -0.1], gripL: 0.05, gripR: 0.05, ankleL: [0, 0], ankleR: [0, 0],
      footL: plant(0.16, 0.05, 0, 10), footR: plant(-0.16, -0.05, 0, -10), soleL: [0, 10, 1], soleR: [0, -10, 1], kneeL: 35, kneeR: 35 },
    { t: 0.1, armR: [50, 14, 30], elbowR: [80, 0], hips: [0, 0.91, 0], back: [8, 0, 0], neck: [-14, 0, 0], head: [-10, 0, 0], handL: [0.125, 1.3, 0.42], handR: [-0.125, 1.31, 0.42], gripL: 0.55, gripR: 0.55 },
    { t: 0.2, neck: [-8, 16, 0], head: [-6, 22, 0], hips: [-0.04, 0.87, 0], footL: plant(0.16, 0.05, -16, 10), soleL: [-16, 10, 1] },
    { t: 0.3, hips: [-0.04, 0.85, 0.01], pelvis: [14, 6, 0], back: [8, 10, 0], spine: [3, 8, 0], chest: [0, 8, 0], neck: [-10, 34, 0], head: [-8, 38, 0],
      handL: [0.18, 1.1, 0.35], poleL: HOLD.tuckPoleL, handR: [-0.05, 1.15, 0.45], armR: [38, 16, 30], elbowR: [85, 0], gripL: 0.75, footL: plant(0.22, 0.09, -4, 40, 0.11), soleL: [-4, 40, 0.8] },
    { t: 0.42, hips: [0.02, 0.85, 0.03], pelvis: [16, 16, -3], back: [10, 14, -2], spine: [4, 10, 0], chest: [1, 8, 0], neck: [-10, 22, 0], head: [-8, 24, 0],
      footL: plant(0.25, 0.13, 4, 60), soleL: [4, 60, 1], footR: plant(-0.16, -0.05, -28, -4), soleR: [-28, -4, 1], gripR: 0.4, handR: null, armR: [34, 18, 30], elbowR: [88, 0] },
    { t: 0.56, hips: [0.05, 0.87, 0.05], pelvis: [16, 12, -2], back: [9, 8, 0], spine: [3, 6, 0], chest: [0, 4, 0], neck: [-10, 6, 0], head: [-8, 6, 0],
      armR: [-14, 18, 6], elbowR: [78, 0], footR: plant(-0.16, -0.05, -40, 6), soleR: [-40, 6, 1] },
    { t: 0.65, footL: plant(0.19, 0.09, 0, 30, 0.07), soleL: [0, 30, 0.8] },
    { t: 0.75, hips: [0.01, 0.9, 0.02], pelvis: [12, 0, 0], back: [7, 0, 0], spine: [2, 0, 0], chest: [0, 0, 0], neck: [-9, 0, 0], head: [-7, 0, 0],
      armR: [20, 14, 8], elbowR: [80, 0], handL: [0.14, 1.09, 0.33], footL: plant(0.15, 0.05, 0, 10), soleL: [0, 10, 1], footR: plant(-0.16, -0.05, -20, -8), soleR: [-20, -8, 1] },
  ],
};

// left for right (body space): sides swap, x flips, turns and tilts change sign
const flip = (key) => Object.fromEntries(Object.entries(key).map(([n, v]) => {
  const m = n.replace(/[LR]$/, (c) => (c === 'L' ? 'R' : 'L'));
  if (!Array.isArray(v)) return [m, v];
  if (/^(hips|foot|hand|pole)/.test(n)) return [m, [-v[0], v[1], v[2]]];
  if (/^(pelvis|back|spine|chest|neck|head)$/.test(n)) return [m, [v[0], -v[1], -v[2]]];
  if (/^sole/.test(n)) return [m, [v[0], -v[1], v[2]]];
  return [m, v];
}));
const ARMS = /^(hand|pole|arm|elbow|wrist|grip)[LR]$/;
// a mirrored catch whose late keys (from `from` on) carry their own arms: `late[t]` replaces the mirrored ones
const catchRight = (k, name, from, late) => ({ ...k, name, keys: k.keys.map((key) => {
  const f = { ...flip(key), t: key.t };
  return key.t < from ? f : { ...Object.fromEntries(Object.entries(f).filter(([n]) => !ARMS.test(n))), ...late(key) };
}) });
const armsOf = (key) => Object.fromEntries(Object.entries(key).filter(([n]) => ARMS.test(n)));
// toe_tap_r: caught out to his right, then brought across the chest into the left arm
const ACROSS = {
  0.62: { handL: [0.04, 1.32, 0.46], handR: [-0.16, 1.34, 0.44], poleL: HOLD.tuckPoleL },
  0.74: { handL: [0.14, 1.09, 0.34], handR: [0.06, 1.1, 0.42], gripL: 0.75 },
  0.84: { handR: [-0.12, 1.05, 0.45] },
  0.95: { handL: [0.15, 1.08, 0.28], handR: [-0.22, 1.0, 0.38], gripR: 0.3 },
};
const toeTapR = catchRight(toeTap, 'toe_tap_r', 0.5, (key) => ACROSS[key.t] ?? armsOf(key));
// catch_turn_r: the same chest catch, tucked left while the head and shoulders lead round to the right
// The trunk turns away from the tuck here, so the left wrist rides further out to keep the elbow open, and the arms'
// joint angles sit under the targets so neither solve swings an arm through.
const TURN_R = {
  0.3: { handL: [0.18, 1.1, 0.4], handR: [-0.08, 1.15, 0.42], armR: [38, 30, 30] },
  0.42: { armR: [38, 30, 30] },
  0.56: { handL: [0.16, 1.13, 0.46] },
  0.75: { handL: [0.18, 1.1, 0.32] },
};
const catchTurnR = catchRight(catchTurn, 'catch_turn_r', 0.25, (key) => ({ ...armsOf(key), ...TURN_R[key.t], ...([0.3, 0.42, 0.56, 0.75].includes(key.t) ? { armL: [30, 14, 8], elbowL: [100, 0] } : {}) }));

/** Keyed one-shots and loops ({ name, duration, loop?, keys }). */
export const BALL_WORK = [throwSet, throwBack, throwRunArms, throwAcrossArms, throwOpenArms, qbSet, qbHitch, toeTap, toeTapR, catchTurn, catchTurnR];
/** Generated loops (gaitCycle(...) definitions). */
export const BALL_LOOPS = [...POCKET_LOOPS];

const at = (clip) => ({ release: clip.events.release / clip.duration });
const RUNNING = ['walk', 'jog', 'run', 'sprint'];
const CHEST = { hand: 'both', at: BALL_AT, width: HALF, pole: ELBOWS }; // the passer's hands on the two sides of the ball
const tap = { once: true, next: 'carry', fade: 0.08, events: { secure: toeTap.events.secure / toeTap.duration, tuck: toeTap.events.tuck / toeTap.duration } }; // tuck: the ball leaves both hands for the arm
const turn = { once: true, next: 'carry', fade: 0.08, events: { secure: catchTurn.events.secure / catchTurn.duration } };

/** Their actions (FOOTBALL_ACTIONS' shape). */
export const BALL_ACTIONS = {
  throw_set: { clip: 'throw_set', once: true, next: 'idle', fade: 0.06, events: at(throwSet) },
  throw_back: { clip: 'throw_back', once: true, next: 'idle', fade: 0.06, events: at(throwBack) },
  // the release event fires from the arms' own action, as the upper layer's events do
  throw_run: { blend: RUNNING, upper: 'throw_run_arms', next: 'run', fade: 0.06 },
  throw_run_arms: { clip: 'throw_run_arms', once: true, events: at(throwRunArms) },
  throw_across: { blend: RUNNING, upper: 'throw_across_arms', next: 'run', fade: 0.06 },
  throw_across_arms: { clip: 'throw_across_arms', once: true, events: at(throwAcrossArms) },
  throw_open: { blend: RUNNING, upper: 'throw_open_arms', next: 'run', fade: 0.06 },
  throw_open_arms: { clip: 'throw_open_arms', once: true, events: at(throwOpenArms) },
  qb_set: { clip: 'qb_set', fade: 0.15, ik: CHEST },
  qb_hitch: { clip: 'qb_hitch', once: true, next: 'qb_set', fade: 0.1, ik: { ...CHEST, from: 0, to: 0 } },
  // the pocket on the move, the ball in both hands: sliding across it, stepping up in it, and rolling out at a run
  ...pocketActions(CHEST),
  qb_step_up: { blend: ['walk', 'jog'], fade: 0.18, ik: CHEST },
  qb_roll: { blend: RUNNING, fade: 0.2, ik: CHEST },
  toe_tap_l: { clip: 'toe_tap_l', ...tap },
  toe_tap_r: { clip: 'toe_tap_r', ...tap },
  catch_turn_l: { clip: 'catch_turn_l', ...turn },
  catch_turn_r: { clip: 'catch_turn_r', ...turn },
};
