// More ways to bring a man down, beside the form tackles in contact.js: the big hit (he is knocked off his feet and
// carried back, or sideways), the wrap that drags (a tackler hanging on while the carrier drives on: loops), and the men
// who come in after the first (a second tackler riding him down, a man landing on the pile). Same conventions as
// contact.js: a is the man who arrives, b the carrier, align a's root in b's body space, hands solved on b at bake time.
// `on` names the tackle pair a joining man comes in on: he is moved clear of its tackler as well as of the carrier.
import { plantedAnkle as plant } from './gait.js';
import { POSES } from './keys.js';

const { RUN, CARRY, DOWN_BACK } = POSES;
const flat = { ankleL: [0, 0], ankleR: [0, 0] };
/** Shift a pose's body (hips and planted feet) over the turf. */
const at = (p, x, z) => ({ ...p, hips: [p.hips[0] + x, p.hips[1], p.hips[2] + z], ...Object.fromEntries(['footL', 'footR'].filter((n) => Array.isArray(p[n])).map((n) => [n, [p[n][0] + x, p[n][1], p[n][2] + z]])) });

// ---------------------------------------------------------------- the big hit

// hit square and hard: the chest stops and the hips fly on, both feet come off the turf, he travels back over a metre,
// lands on his shoulder blades with the legs still up, and they drop
const blownBack = {
  name: 'blown_back', duration: 1.2,
  keys: [
    { t: 0, ...CARRY, floor: 1 },
    { t: 0.1, hips: [0, 0.9, 0.06], pelvis: [12, 0, 0], back: [8, 0, 0], neck: [-8, 0, 0], armR: [40, 40, 0], elbowR: [70, 0],
      footL: plant(0.12, 0.22, 0, 8), footR: plant(-0.12, -0.12, -24, -8), soleL: [0, 8, 1], soleR: [-24, -8, 1], ...flat },
    // the shoulder lands: he folds round it, the head and arms still going his way
    { t: 0.18, hips: [0, 0.98, -0.16], pelvis: [2, 0, 0], back: [16, 0, 0], spine: [12, 0, 0], neck: [24, 0, 0], head: [14, 0, 0], armR: [72, 34, 0], elbowR: [30, 0],
      footL: null, footR: null, soleL: [0, 0, 0], soleR: [0, 0, 0], legL: [34, 8, 6], kneeL: 46, legR: [22, 8, 6], kneeR: 40, ankleL: [-16, 0], ankleR: [-20, 0] },
    // off the turf and going back, the legs trailing out in front
    { t: 0.32, hips: [0, 0.98, -0.62], pelvis: [-26, 0, 4], back: [14, 0, 0], spine: [8, 0, 0], neck: [26, 0, 0], armR: [84, 48, 0], elbowR: [24, 0], legL: [58, 12, 6], kneeL: 34, legR: [44, 10, 6], kneeR: 38 },
    { t: 0.46, hips: [0, 0.6, -1.04], pelvis: [-62, 0, 6], back: [4, 0, 0], spine: [2, 0, 0], neck: [28, 0, 0], head: [16, 0, 0], armR: [70, 70, 0], legL: [62, 14, 6], kneeL: 36, legR: [50, 12, 6], kneeR: 44 },
    // down on the shoulder blades, the legs still in the air
    { t: 0.56, hips: [0, 0.26, -1.24], pelvis: [-92, 0, 4], back: [0, 0, 0], spine: [0, 0, 0], neck: [16, 0, 0], head: [6, 0, 0], armR: [30, 84, 0], elbowR: [20, 0], legL: [70, 14, 8], kneeL: 44, legR: [58, 12, 8], kneeR: 56, ground: 0.9 },
    { t: 0.72, hips: [0, 0.2, -1.36], pelvis: [-90, 0, 0], neck: [6, 0, 0], head: [2, 0, 0], armR: [14, 76, 0], legL: [54, 14, 12], kneeL: 60, legR: [30, 10, 10], kneeR: 40, ground: 1 },
    { t: 0.92, ...at(DOWN_BACK, 0, -0.86), armL: [24, 12, 40], elbowL: [115, 0], armR: [8, 66, 0], elbowR: [30, 0], legL: [38, 12, 14], kneeL: 62, neck: [10, 8, 0] },
    { t: 1.2, ...at(DOWN_BACK, 0, -0.88), armL: [24, 12, 40], elbowL: [115, 0], armR: [6, 60, 0], elbowR: [34, 0], neck: [8, 14, 0] },
  ],
};

// he sinks, uncoils up through the chest, runs his feet and rides him all the way down
const tkHit = {
  name: 'tk_hit', duration: 1.15,
  keys: [
    { t: 0, ...RUN },
    { t: 0.1, hips: [0.05, 0.78, 0.1], pelvis: [42, 4, 0], back: [14, 4, 0], spine: [6, 0, 0], neck: [-40, 6, -8], head: [-24, 10, -8], clavL: [6, 26], clavR: [6, 26],
      armL: [50, 34, 0], armR: [50, 34, 0], elbowL: [80, 0], elbowR: [80, 0], gripL: 0.3, gripR: 0.3,
      footL: plant(0.16, 0.26, 0, 8), footR: plant(-0.16, -0.3, -34, -8), soleL: [0, 8, 1], soleR: [-34, -8, 1], ...flat },
    // the hips fire: up and through
    { t: 0.2, hips: [0.06, 0.9, 0.42], pelvis: [30, 6, 0], back: [8, 4, 0], neck: [-28, 8, -8], armL: [80, 26, 0], armR: [80, 26, 0], elbowL: [50, 0], elbowR: [50, 0], gripL: 0.8, gripR: 0.8,
      footL: plant(0.16, 0.26, -44, 8), soleL: [-44, 8, 1], footR: plant(-0.16, 0.5, 0, -8, 0.05), soleR: [0, -8, 0.6] },
    { t: 0.34, hips: [0.06, 0.88, 0.94], pelvis: [42, 4, 0], back: [8, 0, 0], footR: plant(-0.16, 0.56, -44, -8), soleR: [-44, -8, 1], footL: null, soleL: [0, 0, 0], legL: [30, 6, 0], kneeL: 60, ankleL: [-24, 0] },
    { t: 0.48, hips: [0.06, 0.68, 1.3], pelvis: [66, 2, 0], footR: null, soleR: [0, 0, 0], legR: [0, 6, 0], kneeR: 40, ankleR: [-34, 0], legL: [36, 8, 0], kneeL: 70 },
    { t: 0.6, hips: [0.06, 0.5, 1.5], pelvis: [82, 0, 0], back: [4, 0, 0], neck: [-40, 10, -8], legL: [40, 18, 8], kneeL: 74, legR: [30, 16, 8], kneeR: 64, ankleL: [-40, 0], ankleR: [-40, 0] },
    { t: 0.8, hips: [0.06, 0.44, 1.58], pelvis: [88, 0, 0], neck: [-34, 16, -8], legL: [44, 20, 8], kneeL: 44, legR: [36, 18, 8], kneeR: 36 },
    { t: 1.15, hips: [0.06, 0.44, 1.6], pelvis: [88, 0, 0], neck: [-26, 20, -6] },
  ],
};

// caught from his left by a man at full tilt: the hips go out from under him to his right, both feet up, he lands on the
// far shoulder and hip and rolls on to his back
const blownRight = {
  name: 'blown_right', duration: 1.2,
  keys: [
    { t: 0, ...CARRY, floor: 1 },
    { t: 0.1, hips: [-0.04, 0.9, 0.06], pelvis: [12, 0, 4], back: [8, 0, 0], footL: plant(0.12, 0.2, 0, 8), footR: plant(-0.14, -0.1, -24, -8), soleL: [0, 8, 1], soleR: [-24, -8, 1], ...flat, armR: [40, 50, 0], elbowR: [60, 0] },
    // folded sideways round the shoulder: the head whips back to his left
    { t: 0.2, hips: [-0.28, 0.94, 0.1], pelvis: [8, -8, 10], back: [6, 6, -16], spine: [2, 4, -12], neck: [-4, 10, -26], head: [-2, 6, -16], armR: [60, 90, 0], elbowR: [20, 0],
      footL: null, footR: null, soleL: [0, 0, 0], soleR: [0, 0, 0], legL: [30, 0, 6], kneeL: 50, legR: [20, 24, 6], kneeR: 34, ankleL: [-16, 0], ankleR: [-16, 0] },
    { t: 0.34, hips: [-0.78, 0.84, 0.14], pelvis: [0, -20, -30], back: [2, 8, -8], spine: [0, 4, -6], neck: [-8, 14, 6], armR: [80, 100, 0], legL: [50, -4, 6], kneeL: 48, legR: [30, 26, 6], kneeR: 40 },
    { t: 0.48, hips: [-1.16, 0.44, 0.14], pelvis: [-20, -36, -66], back: [0, 8, 6], spine: [0, 4, 4], neck: [-14, 16, 18], armR: [100, 80, -10], elbowR: [30, 0], legL: [60, 14, 6], kneeL: 60, legR: [30, 16, 6], kneeR: 50, ground: 0.5 },
    { t: 0.6, hips: [-1.32, 0.2, 0.12], pelvis: [-46, -46, -74], back: [0, 6, 6], neck: [-16, 14, 14], legL: [54, 24, 10], kneeL: 70, legR: [28, 12, 6], kneeR: 46, ground: 1 },
    { t: 0.82, hips: [-1.46, 0.2, 0.1], pelvis: [-76, -36, -48], back: [0, 2, 2], neck: [4, 10, 8], armR: [40, 60, 0], elbowR: [40, 0], legL: [40, 16, 10], kneeL: 62, legR: [12, 8, 8], kneeR: 26 },
    { t: 1.2, hips: [-1.5, 0.2, 0.1], pelvis: [-85, -28, -30], back: [2, 0, 0], neck: [8, 6, 4], armR: [22, 40, 0], elbowR: [50, 0], legL: [32, 10, 14], kneeL: 55, legR: [6, 6, 10], kneeR: 14 },
  ],
};
const blownLeft = { name: 'blown_left', mirrorOf: 'blown_right' };

const tkHitL = {
  name: 'tk_hit_l', duration: 1.15,
  keys: [
    { t: 0, ...RUN },
    { t: 0.1, hips: [0.06, 0.78, 0.12], pelvis: [42, 0, 0], back: [14, 0, 0], neck: [-38, 0, 0], head: [-24, -8, 0], clavL: [6, 26], clavR: [6, 26],
      armL: [56, 34, 0], armR: [56, 34, 0], elbowL: [74, 0], elbowR: [74, 0], gripL: 0.3, gripR: 0.3,
      footL: plant(0.2, 0.28, 0, 8), footR: plant(-0.1, -0.28, -34, -8), soleL: [0, 8, 1], soleR: [-34, -8, 1], ...flat },
    { t: 0.2, hips: [0.1, 0.88, 0.44], pelvis: [36, 0, -4], back: [10, 0, 0], neck: [-32, 0, 0], armL: [80, 26, 0], armR: [80, 26, 0], elbowL: [50, 0], elbowR: [50, 0], gripL: 0.8, gripR: 0.8,
      footL: plant(0.2, 0.28, -44, 8), soleL: [-44, 8, 1], footR: plant(-0.1, 0.56, 0, -8, 0.05), soleR: [0, -8, 0.6] },
    { t: 0.34, hips: [0.2, 0.8, 0.84], pelvis: [50, 0, -8], footR: plant(-0.1, 0.62, -44, -8), soleR: [-44, -8, 1], footL: null, soleL: [0, 0, 0], legL: [34, 8, 0], kneeL: 60, ankleL: [-24, 0] },
    { t: 0.48, hips: [0.18, 0.7, 1.2], pelvis: [70, 0, -6], footR: null, soleR: [0, 0, 0], legR: [4, 8, 0], kneeR: 44, ankleR: [-34, 0], legL: [40, 14, 0], kneeL: 74 },
    { t: 0.62, hips: [0.12, 0.61, 1.41], pelvis: [80, 0, -4], neck: [-38, 0, 0], armR: [130, 50, 0], elbowR: [60, 0], armL: [80, 60, 0], elbowL: [60, 0], legL: [46, 24, 8], kneeL: 74, legR: [40, 24, 8], kneeR: 70, ankleL: [-40, 0], ankleR: [-40, 0] },
    { t: 0.82, hips: [0.12, 0.52, 1.62], pelvis: [86, 0, -2], neck: [-30, -14, 0], legL: [46, 22, 8], kneeL: 46, legR: [40, 22, 8], kneeR: 40 },
    { t: 1.15, hips: [0.12, 0.48, 1.68], neck: [-24, -18, 0] },
  ],
};
const tkHitR = { name: 'tk_hit_r', mirrorOf: 'tk_hit_l' };

// ---------------------------------------------------------------- wrapped and dragging (loops, one cycle of the carrier's stride)

/** Ground speed (m/s) the drag loops are drawn at: a game plays them at speed / this. */
export const DRAG_SPEED = 1.8;
const DRAG_S = 0.7, STEP = (DRAG_SPEED * DRAG_S) / 4;   // a foot is down for half the cycle and passes back under him by two of these

// the carrier: bent over his run, knees high, short heavy steps under a man's weight, the free arm pumping
const lowRun = { ...CARRY, pelvis: [30, 0, 0], back: [14, 0, 0], spine: [6, 0, 0], neck: [-26, 0, 0], head: [-14, 0, 0], armR: [30, 24, 0], elbowR: [85, 0], ankleL: [0, 0], ankleR: [0, 0] };
const dragCarry = {
  name: 'drag_carry', duration: DRAG_S, loop: true, speed: DRAG_SPEED,
  keys: [0, 1, 2, 3, 4].map((i) => {
    // quarter cycles: the left foot is down from 0 to 1/2, the right from 1/2 to 1
    const L = [[STEP, 0, 0], [0, 0, 0], [-STEP, -34, 0], [0.02, -20, 0.2], [STEP, 0, 0]][i], R = [[-STEP, -34, 0], [0.02, -20, 0.2], [STEP, 0, 0], [0, 0, 0], [-STEP, -34, 0]][i];
    const sway = [0.02, 0.04, -0.02, -0.04, 0.02][i], bob = [0.82, 0.85, 0.82, 0.85, 0.82][i];
    return { t: (i / 4) * DRAG_S, ...lowRun, hips: [sway, bob, 0.06], pelvis: [30, [8, 0, -8, 0, 8][i], sway * 60],
      footL: plant(0.16, L[0], L[1], 8, L[2]), soleL: [L[1], 8, 1], footR: plant(-0.16, R[0], R[1], -8, R[2]), soleR: [R[1], -8, 1],
      armR: [[44, 28, 8, 28, 44][i], 36, 0] };
  }),
};

// hanging on from behind: both arms locked round the waist, the body slung out low, the feet towed along the turf
const slung = { pelvis: [50, 0, 0], back: [6, 0, 0], spine: [2, 0, 0], neck: [-30, 0, 0], head: [-12, 18, 0], clavL: [6, 28], clavR: [6, 28], armL: [96, 18, 0], armR: [96, 18, 0], elbowL: [40, 0], elbowR: [40, 0], gripL: 0.9, gripR: 0.9,
  footL: null, footR: null, soleL: [0, 0, 0], soleR: [0, 0, 0], floor: 1 };
const tkDragB = {
  name: 'tk_drag_b', duration: DRAG_S, loop: true, speed: DRAG_SPEED,
  keys: [0, 1, 2, 3, 4].map((i) => {
    const s = [1, 0, -1, 0, 1][i], b = [0, 0.03, 0, 0.03, 0][i];
    return { t: (i / 4) * DRAG_S, ...slung, hips: [0.03 * s, 0.67 + b, 0], pelvis: [50 - 60 * b, 6 * s, 5 * s],
      legL: [-4 + 4 * s, 9, 4], kneeL: 10 - 6 * s, ankleL: [-46, 0], legR: [-4 - 4 * s, 9, 4], kneeR: 10 + 6 * s, ankleR: [-46, 0] };
  }),
};
// from his left side: the near shoulder in his ribs, both arms round him, the legs swung out behind
const tkDragL = {
  name: 'tk_drag_l', duration: DRAG_S, loop: true, speed: DRAG_SPEED,
  keys: [0, 1, 2, 3, 4].map((i) => {
    const s = [1, 0, -1, 0, 1][i], b = [0, 0.03, 0, 0.03, 0][i];
    return { t: (i / 4) * DRAG_S, ...slung, hips: [0.02 * s, 0.75 + b, 0], pelvis: [44, 4 * s, 4 * s], head: [-12, -16, 0],
      legL: [-4 + 5 * s, 10, 4], kneeL: 12 - 7 * s, ankleL: [-46, 0], legR: [-4 - 5 * s, 10, 4], kneeR: 12 + 7 * s, ankleR: [-46, 0] };
  }),
};
const tkDragR = { name: 'tk_drag_r', mirrorOf: 'tk_drag_l' };
// head-on: chest to chest, driven backward on short back-pedalling steps, sitting into it
const tkDragF = {
  name: 'tk_drag_f', duration: DRAG_S, loop: true, speed: DRAG_SPEED,
  keys: [0, 1, 2, 3, 4].map((i) => {
    const L = [[-STEP, -20, 0], [0, 0, 0], [STEP, 0, 0], [0, -16, 0.1], [-STEP, -20, 0]][i], R = [[STEP, 0, 0], [0, -16, 0.1], [-STEP, -20, 0], [0, 0, 0], [STEP, 0, 0]][i], s = [1, 0, -1, 0, 1][i];
    return { t: (i / 4) * DRAG_S, ...slung, hips: [0.02 * s, 0.7, 0], pelvis: [62, 4 * s, 3 * s], back: [12, 0, 0], neck: [-30, 8, -4], head: [-14, 12, -4], legL: [66, 10, 8], kneeL: 70, legR: [66, 10, 8], kneeR: 70, legs: 1,
      footL: plant(0.24, L[0] - 0.06, L[1], 14, L[2]), soleL: [L[1], 14, 1], footR: plant(-0.24, R[0] - 0.06, R[1], -14, R[2]), soleR: [R[1], -14, 1], ankleL: [0, 0], ankleR: [0, 0] };
  }),
};

// ---------------------------------------------------------------- the second man

/** Coming in high on a man already going down: arms round the chest, then his weight on top. dx, dz: how far his body goes with the fall (his own body space). */
const ride = (name, { dx = 0, dz = 0.6, y = 0.5, turn = 0 } = {}) => ({
  name, duration: 1.15,
  keys: [
    { t: 0, ...RUN },
    { t: 0.12, hips: [0.05 * dx, 0.86, 0.1], pelvis: [28, 0, 0], back: [12, 0, 0], neck: [-28, 0, 0], head: [-14, 0, 0], clavL: [6, 24], clavR: [6, 24], armL: [84, 30, 0], armR: [84, 30, 0], elbowL: [44, 0], elbowR: [44, 0], gripL: 0.3, gripR: 0.3,
      footL: plant(0.16, 0.3, 0, 8), footR: plant(-0.16, -0.26, -30, -8), soleL: [0, 8, 1], soleR: [-30, -8, 1], ...flat },
    { t: 0.28, hips: [0.3 * dx, 0.82, 0.1 + 0.4 * dz], pelvis: [40, turn * 0.3, 0], back: [14, 0, 0], neck: [-34, 0, 0], gripL: 0.85, gripR: 0.85, footR: plant(-0.16 + 0.3 * dx, 0.44, 0, -8, 0.04), soleR: [0, -8, 0.6], footL: plant(0.16, 0.3, -36, 8), soleL: [-36, 8, 1], legR: [50, 8, 0], kneeR: 60, legL: [30, 8, 0], kneeL: 50 },
    { t: 0.46, hips: [0.65 * dx, 0.68, 0.1 + 0.75 * dz], pelvis: [60, turn * 0.7, 0], back: [10, 0, 0], footL: null, soleL: [0, 0, 0], legL: [16, 8, 0], kneeL: 60, ankleL: [-30, 0], footR: plant(-0.16 + 0.3 * dx, 0.44, -36, -8), soleR: [-36, -8, 1] },
    { t: 0.64, hips: [0.92 * dx, y + 0.06, dz], pelvis: [78, turn, 0], back: [6, 0, 0], neck: [-38, 0, 0], footR: null, soleR: [0, 0, 0], legR: [34, 16, 6], kneeR: 74, ankleR: [-38, 0], legL: [40, 18, 6], kneeL: 80, ankleL: [-38, 0] },
    { t: 0.84, hips: [dx, y, dz + 0.04], pelvis: [86, turn, 0], back: [4, 0, 0], neck: [-32, 10, 0], legL: [46, 20, 8], kneeL: 48, legR: [40, 18, 8], kneeR: 40 },
    { t: 1.15, hips: [dx, y, dz + 0.05], pelvis: [87, turn, 0], neck: [-24, 16, 0] },
  ],
});
const jnFrontL = ride('jn_front_l', { dx: -0.6, dz: 0.62, y: 0.5 }), jnFrontR = ride('jn_front_r', { dx: 0.62, dz: 0.55 });   // the head-on tackler's head is on this side: he goes in higher up the chest
const jnBehindL = ride('jn_behind_l', { dx: 0.75, dz: 0.5, y: 0.56 }), jnBehindR = ride('jn_behind_r', { dx: -0.95, dz: 0.5, y: 0.54 });
const jnSideL = ride('jn_side_l', { dx: 0.3, dz: 0.5, y: 0.58 }), jnSideR = { name: 'jn_side_r', mirrorOf: 'jn_side_l' };

// late to it: he leaves his feet and drops across the men on the turf, arms out to break it, then lies there
const pileOn = {
  name: 'pile_on', duration: 0.95,
  keys: [
    { t: 0, ...RUN, floor: 1 },
    { t: 0.14, hips: [0, 0.86, 0.12], pelvis: [30, 0, 0], back: [10, 0, 0], neck: [-24, 0, 0], armL: [70, 30, 0], armR: [70, 30, 0], elbowL: [50, 0], elbowR: [50, 0], footL: plant(0.14, 0.2, -10, 8), footR: plant(-0.14, -0.2, -36, -8), soleL: [-10, 8, 1], soleR: [-36, -8, 1], ...flat },
    { t: 0.28, hips: [0, 0.92, 0.5], pelvis: [56, 0, 4], neck: [-34, 0, 0], armL: [110, 40, 0], armR: [110, 40, 0], elbowL: [30, 0], elbowR: [30, 0], footL: plant(0.14, 0.2, -62, 8, 0.03), soleL: [-62, 8, 1], footR: null, soleR: [0, 0, 0], legR: [30, 8, 0], kneeR: 60, ankleR: [-30, 0] },
    { t: 0.42, hips: [0, 0.82, 0.92], pelvis: [80, 0, 6], footL: null, soleL: [0, 0, 0], legL: [6, 10, 0], kneeL: 36, legR: [14, 12, 0], kneeR: 46, ankleL: [-36, 0], armL: [120, 54, 0], armR: [120, 54, 0] },
    { t: 0.54, hips: [0, 0.6, 1.14], pelvis: [90, 0, 4], back: [8, 0, 0], neck: [-22, 0, 0], armL: [100, 60, 0], armR: [100, 60, 0], elbowL: [50, 0], elbowR: [50, 0] },
    { t: 0.7, hips: [0, 0.54, 1.2], pelvis: [94, 0, 2], back: [12, 0, 0], neck: [-14, 14, 0], legL: [18, 14, 6], kneeL: 34, legR: [26, 14, 6], kneeR: 48, armL: [84, 56, 0], armR: [84, 56, 0] },
    { t: 0.95, hips: [0, 0.53, 1.21], neck: [-10, 20, 0] },
  ],
};

/** The keyed clips. */
export const TACKLE_KEYED = [blownBack, tkHit, blownRight, blownLeft, tkHitL, tkHitR, dragCarry, tkDragB, tkDragL, tkDragR, tkDragF, jnFrontL, jnFrontR, jnBehindL, jnBehindR, jnSideL, jnSideR, pileOn];

const swap = (s) => s.replace(/^(Left|Right)/, (x) => (x === 'Left' ? 'Right' : 'Left'));
const mirrored = (cs) => cs.map((c) => ({ ...c, hand: c.hand === 'L' ? 'R' : 'L', on: swap(c.on), at: [-c.at[0], c.at[1], c.at[2]], ...(c.pole ? { pole: [-c.pole[0], c.pole[1], c.pole[2]] } : {}) }));
const mirrorPair = (p, name, a, b) => ({ ...p, a, b, align: { x: -p.align.x, z: p.align.z, yaw: -p.align.yaw }, contacts: mirrored(p.contacts), ...(name ? { mirror: name } : {}) });   // name: the pair whose solved clip is reflected; null: solved on its own (the tackle he joins isn't symmetrical)

const hitSide = { a: 'tk_hit_l', b: 'blown_right', align: { x: 0.95, z: 0, yaw: -Math.PI / 2 }, contact: 0.14,
  contacts: [{ hand: 'L', on: 'LowerBack', at: [0.02, 0.02, 0.16], pole: [0.4, -0.6, -0.4], from: 0.08, to: 0.2, until: 0.44, out: 0.2 }, { hand: 'R', on: 'LowerBack', at: [0.08, 0.02, -0.16], pole: [-0.5, 0.2, -0.4], from: 0.08, to: 0.22, until: 0.4, out: 0.2 }] };
const dragSide = { a: 'tk_drag_l', b: 'drag_carry', align: { x: 0.62, z: -0.34, yaw: -1.0 }, contact: 0, loop: true,
  contacts: [{ hand: 'L', on: 'LowerBack', at: [0.07, 0, 0.14], pole: [0.5, -0.4, 0.2], from: 0 }, { hand: 'R', on: 'LowerBack', at: [0.05, 0, -0.15], pole: [-0.5, -0.4, -0.2], from: 0 }] };
const chest = (o = {}) => [{ hand: 'L', on: 'Spine1', at: [0.1, 0, 0.14], pole: [0.5, -0.5, -0.3], from: 0.08, to: 0.24, until: 0.5, out: 0.2, ...o }, { hand: 'R', on: 'Spine1', at: [0.1, 0, -0.14], pole: [-0.5, -0.5, -0.3], from: 0.08, to: 0.24, until: 0.4, out: 0.2, ...o }];
const joinFront = { a: 'jn_front_l', b: 'fall', align: { x: 0.98, z: -0.2, yaw: -Math.PI / 2 }, contact: 0.18, contacts: chest(), on: 'tackle_front' };
const joinBehind = { a: 'jn_behind_l', b: 'fall_forward', align: { x: 0.98, z: 0, yaw: -Math.PI / 2 }, contact: 0.18, contacts: chest(), on: 'tackle_behind' };
const joinSide = { a: 'jn_side_l', b: 'fall_right', align: { x: -0.1, z: -1.0, yaw: 0 }, contact: 0.18, on: 'tackle_side_l',
  contacts: [{ hand: 'L', on: 'Spine1', at: [0.12, 0, 0.08], pole: [0.5, -0.5, -0.3], from: 0.08, to: 0.24, until: 0.42, out: 0.2 }, { hand: 'R', on: 'Spine1', at: [-0.12, 0, 0.08], pole: [-0.5, -0.5, -0.3], from: 0.08, to: 0.24, until: 0.42, out: 0.2 }] };
/** Clips a man plays on his own at the end of a contact (contact.js pileContact places him): baked with where they end, as the pairs' are. */
export const SOLO_CONTACT = ['pile_on'];

/** The pairs (contact.js CONTACT_PAIRS has the conventions). */
export const TACKLE_PAIRS = {
  hit_front: { a: 'tk_hit', b: 'blown_back', align: { x: 0, z: 0.98, yaw: Math.PI }, contact: 0.14,
    contacts: [{ hand: 'L', on: 'LowerBack', at: [-0.17, 0, 0.0], pole: [0.6, 0.1, -0.3], from: 0.08, to: 0.2, until: 0.42, out: 0.2 }, { hand: 'R', on: 'LowerBack', at: [0.17, 0, -0.05], pole: [-0.6, 0.1, -0.3], from: 0.08, to: 0.2, until: 0.42, out: 0.2 }] },
  hit_side_l: hitSide,
  hit_side_r: mirrorPair(hitSide, 'hit_side_l', 'tk_hit_r', 'blown_left'),
  drag_behind: { a: 'tk_drag_b', b: 'drag_carry', align: { x: 0.16, z: -0.55, yaw: 0 }, contact: 0, loop: true,
    contacts: [{ hand: 'L', on: 'LowerBack', at: [0.15, 0, 0.08], pole: [0.7, -0.3, -0.2], from: 0 }, { hand: 'R', on: 'LowerBack', at: [-0.16, 0, 0.0], pole: [-0.7, -0.3, -0.2], from: 0 }] },
  drag_side_l: dragSide,
  drag_side_r: mirrorPair(dragSide, null, 'tk_drag_r', 'drag_carry'),
  drag_front: { a: 'tk_drag_f', b: 'drag_carry', align: { x: 0, z: 1.05, yaw: Math.PI }, contact: 0, loop: true,
    contacts: [{ hand: 'L', on: 'LowerBack', at: [-0.12, 0, 0.12], pole: [0.6, -0.1, -0.3], from: 0 }, { hand: 'R', on: 'LowerBack', at: [0.16, 0, 0.04], pole: [-0.6, -0.1, -0.3], from: 0 }] },
  join_front_l: joinFront,
  join_front_r: mirrorPair(joinFront, null, 'jn_front_r', 'fall'),
  join_behind_l: joinBehind,
  join_behind_r: mirrorPair(joinBehind, null, 'jn_behind_r', 'fall_forward'),
  join_side_l: joinSide,
  join_side_r: { ...mirrorPair(joinSide, 'join_side_l', 'jn_side_r', 'fall_left'), on: 'tackle_side_r' },
};
