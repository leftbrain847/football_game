// Contact: paired clips, two players playing matching halves of one collision, placed against each other so the hit
// lands where it should. The carrier's falls and the trucked defender are motion capture where a take fits (fall: CMU
// 90_18, stumble: 104_13); what no take covers (the tacklers, a fall to the side, the forward fall, the trucked
// defender, the blocks) is keyed here, and every hand that grabs the other body is solved against that body at bake time
// (src/motion_author.js pairedClip): the wrap closes on the carrier's thighs wherever his fall takes them.
//
// A pair: { a, b, align, contacts, contact, end }. a is the player who initiates (tackler, trucked defender, winning
// blocker), b the other; both clips start together. align is a's root in b's body space ({ x, z, yaw }: b at the
// origin facing +z; a's yaw turns his +z toward b's +x) and holds while the pair plays; contacts are a's hands (or hips)
// solved onto b's bones; contact is the clip time the bodies meet. Body space: +x the body's left, +y up, +z forward (m).
import { plantedAnkle as plant } from './gait.js';
import { KEYED, POSES } from './keys.js';
import { BLOCK_KEYED, BLOCK_PAIRS } from './contact_blocks.js';
import { TACKLE_KEYED, TACKLE_PAIRS } from './contact_tackles.js';

const { RUN, CARRY, DOWN, DOWN_BACK } = POSES;
const keyed = (name) => KEYED.find((k) => k.name === name);

// ---------------------------------------------------------------- the carrier's falls (hit-reactive)

/** Hit from behind (or tripped): forward onto the hands and the belly; the keyed fall the capture replaced, kept for this. */
const fallForward = { ...keyed('fall'), name: 'fall_forward' };

// hit from his left: the hips are knocked out to the right, he twists away from the hit and lands on the right hip,
// then the shoulder, rolling onto the back (the ball stays tucked in the left arm)
const fallRight = {
  name: 'fall_right', duration: 1.1,
  keys: [
    { t: 0, ...CARRY },
    { t: 0.12, hips: [-0.08, 0.9, 0.04], pelvis: [12, -8, -10], back: [6, 10, 8], neck: [-10, 14, 6], head: [-6, 10, 4],
      footL: plant(0.16, 0.1, 0, 8), footR: plant(-0.2, -0.05, -20, -12), soleL: [0, 8, 1], soleR: [-20, -12, 1], ankleL: [0, 0], ankleR: [0, 0],
      armR: [40, 50, 0], elbowR: [50, 0], handR: null, handL: null, armL: [24, 12, 40], elbowL: [115, 0], gripL: 0.8 },
    { t: 0.26, hips: [-0.22, 0.74, 0.04], pelvis: [6, -22, -34], back: [2, 14, 10], spine: [0, 6, 6], neck: [-14, 18, 14], head: [-8, 14, 10],
      footL: null, footR: plant(-0.3, -0.04, -10, -20, 0.02), soleL: [0, 0, 0], soleR: [-10, -20, 0.6], legL: [80, 20, 10], kneeL: 110,
      armR: [70, 70, 0], elbowR: [30, 0] },
    { t: 0.42, hips: [-0.42, 0.52, 0.02], pelvis: [-10, -40, -66], back: [-4, 10, 10], spine: [-4, 6, 6], neck: [-20, 20, 20], head: [-12, 14, 14],
      footR: null, legL: [70, 24, 10], kneeL: 100, legR: [30, 14, 6], kneeR: 60, ankleL: [-20, 0], ankleR: [-20, 0],
      armR: [80, 60, -10], elbowR: [40, 0], ground: 0.8 },
    { t: 0.58, hips: [-0.55, 0.2, 0.0], pelvis: [-30, -50, -84], back: [-6, 6, 6], neck: [-24, 20, 16], head: [-14, 14, 10], legL: [44, 20, 10], kneeL: 70,
      legR: [26, 10, 6], kneeR: 50, armR: [110, 70, -10], elbowR: [30, 0], ground: 1 },
    { t: 0.8, hips: [-0.62, 0.2, -0.02], pelvis: [-70, -40, -60], back: [0, 4, 4], spine: [0, 2, 2], neck: [6, 10, 8], head: [4, 8, 6], legL: [36, 14, 10], kneeL: 60,
      legR: [12, 8, 6], kneeR: 26, armR: [40, 50, 0], elbowR: [50, 0], ground: 1 },
    { t: 1.1, hips: [-0.64, 0.2, -0.02], pelvis: [-84, -30, -36], back: [2, 0, 0], spine: [2, 0, 0], neck: [8, 6, 4], head: [4, 6, 4], legL: [32, 10, 14], kneeL: 55,
      legR: [6, 6, 10], kneeR: 14, armR: [24, 34, 0], elbowR: [50, 0], ground: 1 },
  ],
};
// mirrored clips are data here ({ name, mirrorOf }); the bake mirrors them (src/motion_author.js mirrorKeyed)
const fallLeft = { name: 'fall_left', mirrorOf: 'fall_right' };

// ---------------------------------------------------------------- trucked

// run over: the carrier's shoulder lands in his chest; the chest snaps back and the head whips forward, the arms fling
// out ahead of him, he gives ground in two stumbling steps back, the hips drop and he sits down hard, then rolls onto
// his back. The feet stay on or near the turf throughout (never above the hips).
const truckedSit = {
  hips: [0, 0.17, -0.98], pelvis: [-52, 0, 0], back: [-6, 0, 0], spine: [-4, 0, 0], neck: [24, 0, 0], head: [10, 0, 0],
  armL: [6, 50, 0], armR: [6, 50, 0], elbowL: [30, 0], elbowR: [30, 0],
  footL: plant(0.2, -0.52, 24, 8), footR: plant(-0.2, -0.38, 30, -8), soleL: [24, 8, 1], soleR: [30, -8, 1], ground: 1,
};
const knockedBack = {
  name: 'knocked_back', duration: 1.3,
  keys: [
    { t: 0, hips: [0, 0.84, 0], pelvis: [30, 0, 0], back: [12, 0, 0], spine: [4, 0, 0], neck: [-30, 0, 0], head: [-18, 0, 0], clavL: [4, 20], clavR: [4, 20],
      armL: [60, 30, 0], armR: [60, 30, 0], elbowL: [60, 0], elbowR: [60, 0], gripL: 0.3, gripR: 0.3,
      footL: plant(0.16, 0.2, 0, 6), footR: plant(-0.16, -0.2, -20, -6), soleL: [0, 6, 1], soleR: [-20, -6, 1], ankleL: [0, 0], ankleR: [0, 0] },
    { t: 0.12, hips: [0, 0.82, 0.04], pelvis: [32, 0, 0], armL: [68, 32, 0], armR: [68, 32, 0], elbowL: [45, 0], elbowR: [45, 0] },
    // the hit: the chest goes back, the head whips forward, the arms fly out ahead
    { t: 0.22, hips: [0, 0.86, -0.1], pelvis: [8, 0, 0], back: [-14, 0, 0], spine: [-8, 0, 0], neck: [24, 0, 0], head: [12, 0, 0], clavL: [0, 10], clavR: [0, 10],
      armL: [62, 30, 0], armR: [62, 30, 0], elbowL: [24, 0], elbowR: [24, 0], gripL: 0.1, gripR: 0.1,
      footR: plant(-0.17, -0.36, 0, -6, 0.06), soleR: [0, -6, 0.5] },
    // a step back on the right, the left foot coming off the turf
    { t: 0.36, hips: [0, 0.82, -0.36], pelvis: [-2, 0, -4], back: [-18, 0, 0], neck: [20, 0, 0], head: [8, 0, 0], armL: [70, 38, 0], armR: [66, 34, 0],
      footR: plant(-0.17, -0.52, 10, -6), soleR: [10, -6, 1], footL: plant(0.16, -0.3, 0, 6, 0.07), soleL: [0, 6, 0.5] },
    // a second step back on the left, the knees giving
    { t: 0.5, hips: [0, 0.66, -0.62], pelvis: [-8, 0, 4], back: [-20, 0, 0], spine: [-6, 0, 0], neck: [24, 0, 0], head: [10, 0, 0],
      armL: [74, 44, 0], armR: [76, 46, 0], elbowL: [20, 0], elbowR: [20, 0],
      footL: plant(0.18, -0.8, 10, 6), soleL: [10, 6, 1] },
    // the hips drop
    { t: 0.62, hips: [0, 0.4, -0.84], pelvis: [-26, 0, 0], back: [-14, 0, 0], neck: [28, 0, 0], head: [12, 0, 0], armL: [58, 50, 0], armR: [58, 50, 0],
      footL: plant(0.2, -0.62, 16, 8), soleL: [16, 8, 1], footR: plant(-0.2, -0.46, 20, -8), soleR: [20, -8, 1] },
    // sits down hard
    { t: 0.74, ...truckedSit },
    // and rolls onto the back, the knees up, the feet on the turf
    { t: 0.95, hips: [0, 0.2, -1.02], pelvis: [-80, 0, 0], back: [0, 0, 0], spine: [0, 0, 0], neck: [18, 0, 0], head: [8, 0, 0],
      armL: [-8, 44, 0], armR: [-8, 44, 0], elbowL: [30, 0], elbowR: [30, 0],
      footL: plant(0.2, -0.4, 0, 8), footR: plant(-0.21, -0.3, 0, -8), soleL: [0, 0, 0], soleR: [0, 0, 0], ground: 1 },
    { t: 1.3, ...DOWN_BACK, armL: [-10, 36, 0], armR: [-10, 36, 0], elbowL: [30, 0], elbowR: [30, 0], hips: [0, 0.2, -1.05], footL: [0.2, 0.07, -0.23], footR: [-0.21, 0.1, -0.13] },
  ],
};

// ---------------------------------------------------------------- tacklers

// head-on form tackle: sink the hips, eyes up, the near shoulder into his belly, both arms shoot round the backs of his
// thighs and squeeze, drive the legs, lift and finish on top of him
const tkFront = {
  name: 'tk_front', duration: 1.15,
  keys: [
    { t: 0, ...RUN },
    { t: 0.1, hips: [0.04, 0.84, 0.14], pelvis: [34, 6, 0], back: [14, 4, 0], spine: [6, 4, 0], neck: [-34, 10, -10], head: [-22, 16, -10], clavL: [4, 22], clavR: [4, 22],
      armL: [70, 30, 0], armR: [70, 30, 0], elbowL: [60, 0], elbowR: [60, 0], gripL: 0.2, gripR: 0.2,
      footL: plant(0.15, 0.32, 0, 6), footR: plant(-0.15, -0.28, -34, -6), soleL: [0, 6, 1], soleR: [-34, -6, 1], ankleL: [0, 0], ankleR: [0, 0] },
    { t: 0.22, hips: [0.12, 0.78, 0.36], pelvis: [46, 10, 0], back: [14, 6, 0], neck: [-40, 14, -14], head: [-26, 20, -12], gripL: 0.8, gripR: 0.8,
      footR: plant(-0.2, 0.5, 0, -6, 0.04), soleR: [0, -6, 0.6], legR: [40, 16, 0], footL: plant(0.15, 0.32, -30, 6), soleL: [-30, 6, 1] },
    { t: 0.36, hips: [0.14, 0.68, 0.5], pelvis: [62, 10, 0], back: [10, 6, 0], footR: plant(-0.2, 0.52, -20, -6), soleR: [-20, -6, 1],
      footL: null, legL: [-10, 6, 0], kneeL: 60, ankleL: [-30, 0] },
    { t: 0.5, hips: [0.14, 0.56, 0.52], pelvis: [76, 8, 0], back: [6, 4, 0], footR: null, legR: [20, 4, 0], kneeR: 80, ankleR: [-30, 0], legL: [30, 4, 0], kneeL: 90 },
    { t: 0.66, hips: [0.14, 0.5, 0.5], pelvis: [84, 6, 0], back: [4, 2, 0], spine: [2, 0, 0], neck: [-46, 16, -10], head: [-24, 22, -10], legL: [34, 22, 10], kneeL: 60, legR: [34, 22, 10], kneeR: 60, ankleL: [-40, 0], ankleR: [-40, 0] },
    { t: 0.85, hips: [0.14, 0.5, 0.5], pelvis: [86, 6, 0] },
    { t: 1.15, hips: [0.14, 0.5, 0.5] },
  ],
};

// from his left: the near shoulder across his body, the near arm (left) round his belly, the far arm (right) round his
// back, the hips roll him away and the tackler finishes across him
const tkSideL = {
  name: 'tk_side_l', duration: 1.1,
  keys: [
    { t: 0, ...RUN },
    { t: 0.1, hips: [0.1, 0.84, 0.12], pelvis: [32, 0, 0], back: [14, 0, 0], neck: [-32, 0, 0], head: [-22, -14, 0], clavL: [4, 22], clavR: [4, 22],
      armL: [70, 30, 0], armR: [70, 30, 0], elbowL: [60, 0], elbowR: [60, 0], gripL: 0.2, gripR: 0.2,
      footL: plant(0.30, 0.34, 0, 6), footR: plant(0.00, -0.26, -34, -6), soleL: [0, 6, 1], soleR: [-34, -6, 1], ankleL: [0, 0], ankleR: [0, 0] },
    { t: 0.24, hips: [0.2, 0.8, 0.32], pelvis: [44, 0, -6], back: [12, 0, -4], gripL: 0.8, gripR: 0.8,
      footR: plant(0.00, 0.52, 0, -6, 0.04), soleR: [0, -6, 0.6], legR: [40, 10, 0], footL: plant(0.30, 0.34, -30, 6), soleL: [-30, 6, 1] },
    { t: 0.4, hips: [0.2, 0.7, 0.48], pelvis: [60, 0, -10], footR: plant(0.00, 0.6, -20, -6), soleR: [-20, -6, 1], footL: null, legL: [-10, 6, 0], kneeL: 60, ankleL: [-30, 0] },
    { t: 0.58, hips: [0.16, 0.58, 0.8], pelvis: [76, 0, -10], footR: null, legR: [10, 10, 0], kneeR: 80, ankleR: [-30, 0], legL: [20, 14, 0], kneeL: 90 },
    { t: 0.78, hips: [0.2, 0.54, 1.04], pelvis: [84, 0, -8], neck: [-40, 0, 0], head: [-20, -20, 0], legL: [50, 26, 10], kneeL: 70, legR: [50, 30, 0], kneeR: 70, ankleL: [-40, 0], ankleR: [-40, 0] },
    { t: 1.1, hips: [0.2, 0.54, 1.06] },
  ],
};
const tkSideR = { name: 'tk_side_r', mirrorOf: 'tk_side_l' };

// from behind: chase him down, both arms round his waist, the weight drops and drags him forward to the turf, landing
// on the backs of his legs
const tkBehind = {
  name: 'tk_behind', duration: 1.1,
  keys: [
    { t: 0, ...RUN },
    { t: 0.12, hips: [0, 0.86, 0.22], pelvis: [26, 0, 0], back: [12, 0, 0], neck: [-26, 0, 0], head: [-18, 14, 0], clavL: [6, 24], clavR: [6, 24],
      armL: [90, 20, 0], armR: [90, 20, 0], elbowL: [40, 0], elbowR: [40, 0], gripL: 0.2, gripR: 0.2,
      footL: plant(0.14, 0.36, 0, 6), footR: plant(-0.14, -0.2, -34, -6), soleL: [0, 6, 1], soleR: [-34, -6, 1], ankleL: [0, 0], ankleR: [0, 0] },
    { t: 0.26, hips: [0, 0.8, 0.5], pelvis: [36, 0, 0], gripL: 0.85, gripR: 0.85, footR: plant(-0.24, 0.56, 0, -6, 0.04), soleR: [0, -6, 0.6], legR: [40, 14, 0] },
    { t: 0.42, hips: [0, 0.66, 0.62], pelvis: [56, 0, 0], footR: plant(-0.24, 0.58, -10, -6), soleR: [-10, -6, 1], footL: null, legL: [0, 8, 0], kneeL: 80, ankleL: [-30, 0] },
    { t: 0.6, hips: [0, 0.46, 0.72], pelvis: [76, 0, 0], footR: null, legR: [10, 10, 0], kneeR: 90, ankleR: [-30, 0], legL: [20, 14, 0], kneeL: 100 },
    { t: 0.8, hips: [0, 0.4, 0.78], pelvis: [86, 0, 0], neck: [-40, 0, 0], head: [-20, 20, 0], legL: [48, 16, 10], kneeL: 70, legR: [48, 16, 10], kneeR: 70, ankleL: [-40, 0], ankleR: [-40, 0] },
    { t: 1.1, hips: [0, 0.4, 0.78] },
  ],
};

// the shoestring: a low dive at his feet from behind, the hands close on his ankles and trip him. Low and short: the
// knees come down under him as the hands reach (on the turf about 0.25 s after the take-off), then he slides on the belly
const tkDive = {
  name: 'tk_dive', duration: 1.0,
  keys: [
    { t: 0, ...RUN },
    { t: 0.14, hips: [0, 0.82, 0.05], pelvis: [32, 0, 0], back: [12, 0, 0], spine: [6, 0, 0], neck: [-30, 0, 0], head: [-20, 0, 0], armL: [30, 18, 0], armR: [30, 18, 0], elbowL: [70, 0], elbowR: [70, 0],
      footL: plant(0.12, 0.14, 0, 6), footR: plant(-0.12, -0.2, -30, -6), soleL: [0, 6, 1], soleR: [-30, -6, 1], ankleL: [0, 0], ankleR: [0, 0] },
    // take-off from the left foot, low, the right knee driving forward and down
    { t: 0.3, hips: [0, 0.72, 0.4], pelvis: [60, 0, 0], back: [6, 0, 0], neck: [-40, 0, 0], head: [-26, 0, 0], armL: [110, 20, 0], armR: [110, 20, 0], elbowL: [20, 0], elbowR: [20, 0], gripL: 0.1, gripR: 0.1,
      footL: plant(0.12, 0.14, -60, 6, 0.03), soleL: [-60, 6, 1], footR: null, legR: [40, 4, 0], kneeR: 90, ankleR: [-30, 0] },
    // in the air only briefly: both thighs swing down under him
    { t: 0.42, hips: [0, 0.52, 0.64], pelvis: [72, 0, 0], footL: null, legL: [62, 6, 0], kneeL: 95, ankleL: [-40, 0], legR: [66, 4, 0], kneeR: 100, ground: 0.3 },
    // knees and thighs on the turf, the chest going down after the hands
    { t: 0.55, hips: [0, 0.4, 0.82], pelvis: [84, 0, 0], legL: [50, 6, 0], kneeL: 85, legR: [52, 4, 0], kneeR: 90, armL: [150, 26, 0], armR: [150, 26, 0], elbowL: [40, 0], elbowR: [40, 0], ground: 1 },
    { t: 0.72, hips: [0, 0.26, 0.94], pelvis: [92, 0, 0], legL: [10, 6, 0], kneeL: 16, legR: [12, 4, 0], kneeR: 20, armL: [130, 40, -10], armR: [130, 40, -10], elbowL: [60, 0], elbowR: [60, 0], ground: 1 },
    { t: 1.0, ...DOWN },
  ],
};

// the miss: he gets a hand on him, can't hold on, and goes down on his own (a broken tackle's other half)
const tkMiss = { ...keyed('fall'), name: 'tk_miss' };

// ---------------------------------------------------------------- blocking

// engaged: two linemen chest to chest, hands inside on the breastplate, knees bent, short choppy steps (a loop; each
// lineman plays it, facing the other)
const lockBase = {
  hips: [0, 0.84, 0], pelvis: [26, 0, 0], back: [8, 0, -6], spine: [2, 0, -4], neck: [-26, 0, -16], head: [-14, 0, -10], clavL: [4, 20], clavR: [4, 20],
  armL: [60, 24, 10], armR: [60, 24, 10], elbowL: [60, 0], elbowR: [60, 0], gripL: 0.6, gripR: 0.6,
  footL: plant(0.24, 0.12, 0, 10), footR: plant(-0.24, -0.16, -12, -10), soleL: [0, 10, 1], soleR: [-12, -10, 1], ankleL: [0, 0], ankleR: [0, 0], kneeL: 60, kneeR: 60,
};
const blockLock = {
  name: 'block_lock', duration: 1.0, loop: true,
  keys: [
    { t: 0, ...lockBase },
    { t: 0.25, hips: [0.03, 0.83, 0.01], pelvis: [27, 3, 2], footR: plant(-0.24, -0.08, -6, -10, 0.05), soleR: [-6, -10, 0.5] },
    { t: 0.5, hips: [0, 0.84, 0.02], pelvis: [26, 0, 0], footR: plant(-0.24, -0.1, -12, -10), soleR: [-12, -10, 1] },
    { t: 0.75, hips: [-0.03, 0.83, 0.01], pelvis: [27, -3, -2], footL: plant(0.24, 0.18, 0, 10, 0.05), soleL: [0, 10, 0.5] },
    { t: 1.0, ...lockBase },
  ],
};
// the shove: the winner fires his hips and locks his arms out; the man gives ground in two stumbling steps, his chest
// knocked back and his arms flung up
const blockShove = {
  name: 'block_shove', duration: 0.9,
  keys: [
    { t: 0, ...lockBase },
    { t: 0.1, hips: [0, 0.8, -0.02], pelvis: [30, 0, 0], kneeL: 70, kneeR: 70 },
    { t: 0.24, hips: [0, 0.9, 0.2], pelvis: [20, 0, 0], back: [4, 0, 0], footR: plant(-0.24, 0.12, -30, -10, 0.04), soleR: [-30, -10, 0.6] },
    { t: 0.4, hips: [0, 0.92, 0.34], pelvis: [14, 0, 0], footR: plant(-0.24, 0.42, 0, -10), soleR: [0, -10, 1], footL: plant(0.24, 0.12, -30, 10), soleL: [-30, 10, 1],
      armL: [80, 20, 10], armR: [80, 20, 10], elbowL: [10, 0], elbowR: [10, 0] },
    { t: 0.6, hips: [0, 0.9, 0.38], pelvis: [14, 0, 0], footL: plant(0.24, 0.4, 0, 10), soleL: [0, 10, 1], armL: [40, 20, 10], armR: [40, 20, 10], elbowL: [50, 0], elbowR: [50, 0] },
    { t: 0.9, ...lockBase, hips: [0, 0.86, 0.4], footL: plant(0.24, 0.52, 0, 10), footR: plant(-0.24, 0.24, -12, -10) },
  ],
};
const blockShoved = {
  name: 'block_shoved', duration: 0.9,
  keys: [
    { t: 0, ...lockBase },
    { t: 0.14, hips: [0, 0.86, -0.06], pelvis: [16, 0, 0], back: [0, 0, 0], neck: [-12, 0, 0], head: [-4, 0, 0] },
    { t: 0.28, hips: [0, 0.9, -0.22], pelvis: [2, 0, 0], back: [-10, 0, 0], spine: [-6, 0, 0], neck: [6, 0, 0], head: [8, 0, 0],
      armL: [90, 50, 0], armR: [90, 50, 0], elbowL: [30, 0], elbowR: [30, 0], gripL: 0.2, gripR: 0.2,
      footL: plant(0.24, -0.34, -20, 10, 0.06), soleL: [-20, 10, 0.5] },
    { t: 0.44, hips: [0, 0.88, -0.42], pelvis: [6, 0, 0], back: [-4, 0, 0], footL: plant(0.24, -0.5, -10, 10), soleL: [-10, 10, 1],
      footR: plant(-0.24, -0.6, -20, -10, 0.06), soleR: [-20, -10, 0.5], armL: [60, 40, 0], armR: [60, 40, 0] },
    { t: 0.62, hips: [0, 0.86, -0.56], pelvis: [16, 0, 0], back: [4, 0, 0], footR: plant(-0.24, -0.76, -12, -10), soleR: [-12, -10, 1] },
    { t: 0.9, ...lockBase, hips: [0, 0.84, -0.58], footL: plant(0.24, -0.46, 0, 10), footR: plant(-0.24, -0.74, -12, -10) },
  ],
};

/** Every keyed contact clip (the captured halves are in motion/index.js CAPTURED). */
export const CONTACT_KEYED = [fallForward, fallRight, fallLeft, knockedBack, tkFront, tkSideL, tkSideR, tkBehind, tkDive, tkMiss, blockLock, blockShove, blockShoved, ...TACKLE_KEYED, ...BLOCK_KEYED];

const mirrorContacts = (cs) => cs.map((c) => ({ ...c, hand: c.hand === 'L' ? 'R' : c.hand === 'R' ? 'L' : c.hand, on: c.on.replace(/^(Left|Right)/, (s) => (s === 'Left' ? 'Right' : 'Left')),
  at: [-c.at[0], c.at[1], c.at[2]], pole: c.pole && [-c.pole[0], c.pole[1], c.pole[2]] }));
const sideContacts = [
  { hand: 'L', on: 'LowerBack', at: [0.02, 0.02, 0.16], pole: [0.4, -0.6, -0.4], from: 0.06, to: 0.2 },  // the near arm round his belly
  { hand: 'R', on: 'LowerBack', at: [0.08, 0.02, -0.16], pole: [-0.5, 0.2, -0.4], from: 0.08, to: 0.24, until: 0.55, out: 0.3 }, // the far arm round his back, out as he lands on it
];
const lockHands = [{ hand: 'L', on: 'Spine1', at: [-0.13, 0.06, 0.15], pole: [0.5, -0.8, -0.1], from: 0 }, { hand: 'R', on: 'Spine1', at: [0.12, -0.1, 0.15], pole: [-0.3, -0.9, -0.1], from: 0 }]; // one hand high, one low: two linemen's arms don't meet elbow to elbow

/**
 * The pairs. a: the initiator's clip, b: the other's; align: a's root in b's body space; contacts: a's hands solved on
 * b; contact: when they meet (s). Mirrored pairs (side) are the same pair left for right (mirror: the pair whose solved
 * clip is reflected). At bake time a is also moved out of b's body (src/motion_contact_check.js clearedClip; clear: false
 * skips it; loops are never moved).
 */
export const CONTACT_PAIRS = {
  tackle_front: { a: 'tk_front', b: 'fall', align: { x: 0, z: 0.95, yaw: Math.PI }, contact: 0.12,
    contacts: [{ hand: 'L', on: 'RightUpLeg', at: [-0.04, -0.14, -0.12], pole: [0.6, 0.2, -0.3], from: 0.04, to: 0.18 },
      { hand: 'R', on: 'LeftUpLeg', at: [0.04, -0.14, -0.12], pole: [-0.6, 0.2, -0.3], from: 0.04, to: 0.18 }] },
  tackle_side_l: { a: 'tk_side_l', b: 'fall_right', align: { x: 0.95, z: 0, yaw: -Math.PI / 2 }, contact: 0.12, contacts: sideContacts },
  tackle_side_r: { a: 'tk_side_r', b: 'fall_left', align: { x: -0.95, z: 0, yaw: Math.PI / 2 }, contact: 0.12, contacts: mirrorContacts(sideContacts), mirror: 'tackle_side_l' },
  tackle_behind: { a: 'tk_behind', b: 'fall_forward', align: { x: 0, z: -0.9, yaw: 0 }, contact: 0.14,
    contacts: [{ hand: 'L', on: 'LowerBack', at: [0.08, 0, 0.16], pole: [0.6, -0.2, -0.3], from: 0.06, to: 0.2 },
      { hand: 'R', on: 'LowerBack', at: [-0.08, 0, 0.16], pole: [-0.6, -0.2, -0.3], from: 0.06, to: 0.2 }] },
  tackle_dive: { a: 'tk_dive', b: 'fall_forward', align: { x: 0.12, z: -1.6, yaw: 0 }, contact: 0.42, delay: 0.3,
    contacts: [{ hand: 'L', on: 'LeftFoot', at: [0, 0.06, 0], from: 0.36, to: 0.52, until: 0.54, out: 0.1 }, { hand: 'R', on: 'RightFoot', at: [0, 0.06, 0], from: 0.34, to: 0.5, until: 0.52, out: 0.1 }] },
  truck: { a: 'knocked_back', b: 'truck', align: { x: -0.14, z: 0.92, yaw: Math.PI }, contact: 0.2, contacts: [] },
  broken: { a: 'tk_miss', b: 'stumble', align: { x: 0.9, z: 0.15, yaw: -Math.PI / 2 - 0.55 }, contact: 0.12,
    contacts: [{ hand: 'L', on: 'LowerBack', at: [0, 0, 0.16], from: 0.04, to: 0.14, until: 0.26, out: 0.2 }, { hand: 'R', on: 'LowerBack', at: [0.06, 0, -0.14], from: 0.06, to: 0.16, until: 0.22, out: 0.2 }] },
  block: { a: 'block_lock', b: 'block_lock', align: { x: 0, z: 1.1, yaw: Math.PI }, contact: 0, contacts: lockHands, loop: true },
  block_shove: { a: 'block_shove', b: 'block_shoved', align: { x: 0, z: 1.1, yaw: Math.PI }, contact: 0.1,
    contacts: lockHands.map((c) => ({ ...c, until: 0.42, out: 0.2 })) },
  ...BLOCK_PAIRS,
  ...TACKLE_PAIRS,
};
