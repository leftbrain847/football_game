// Takedowns (J, 2026-12-21): football's paired contact (kits/football/contact.js, kits/football/motion/contact.js) lifted
// into a game-agnostic motion set for anyone in street clothes or uniform: no ball, the victim's arms free.
//
//   const lib2 = withTakedowns(lib, figure.skeleton)    // adds the clips and actions below to a motion library (runtime bake)
//   const td = takedown(attacker, victim)                // attacker / victim: { x, z, heading }; o.kind forces one
//   setAction(attackerMotion, td.a.action); setAction(victimMotion, td.b.action)   // place attacker at td.a (x, z, heading)
//   pairPlace('drag', victim) / pairPlace('carry', carrier)   // where the partner's root goes for the held pairs
//   single clips: change_outfit, hide_body, untie (short, keyed, once; each returns to idle)
//
// Pairs: takedown_behind (arms round his chest from behind, he goes down forward), takedown_front (a low grab at the
// thighs, he goes over backwards), drag (under the arms, walking backwards; the victim on his back slides along),
// carry (over the shoulder; the victim draped, held at the legs). The victim's clip starts from a free-armed stand, so
// it cross-fades from idle or walk (the action's fade), not from a ball carry. Hands that grab the other body are
// solved against it at bake time (src/motion_author.js pairedClip), as in football.
//
// A tackle that fails: takedown_broken (a grab from the front; the two wrestle, he shoves the attacker off and both stay on
// their feet). Pick it with o.kind; the attacker reels back `reel` m while it plays (brokenReel(progress): the game moves him).
//
// Angles and spaces as kits/football/contact.js: a body's heading turns +z toward world +x; body space: +x the body's
// left, +y up, +z forward (m); angles in degrees in the keys. Football is untouched: its pairs and table are its own.
import { keyedClip, createPoser, bakeClips, pairedClip } from './motion_author.js';

export const TAKEDOWNS = {
  /** Where the attacker comes from, by |angle| (radians): under `front` head-on, otherwise from behind. */
  front: (90 * Math.PI) / 180,
  /** The kind takedown() picks for each side. */
  kinds: { front: 'takedown_front', behind: 'takedown_behind' },
  /** Cross-fade (s) into each clip from whatever was playing (idle, walk). */
  fade: 0.2,
  /** Where each held pair's partner stands (body space of the one named first in TAKEDOWN_PAIRS: the victim, or the carrier). */
  held: { drag: 'b', carry: 'a' },
  /** The failed tackle: how far (m) the attacker is thrown back, over which part of the clip (0..1). */
  broken: { reel: 0.9, from: 0.5, to: 0.86 },
};

const ankle = (x, z, lift = 0) => [x, 0.078 + lift, z];

/** The free-armed stand every victim clip starts from (cross-fades from idle and walk). */
export const FREE_STAND = {
  hips: [0, 0.975, 0], pelvis: [3, 0, 0], back: [2, 0, 0], spine: [0, 0, 0], chest: [0, 0, 0], neck: [-2, 0, 0], head: [-2, 0, 0],
  clavL: [0, 0], clavR: [0, 0], armL: [4, 8, 8], armR: [4, 8, 8], elbowL: [14, 0], elbowR: [14, 0], wristL: [6, 0], wristR: [6, 0], gripL: 0.3, gripR: 0.3,
  legL: [10, 0, 6], legR: [10, 0, 6], kneeL: 20, kneeR: 20, ankleL: [0, 0], ankleR: [0, 0], toeL: 0, toeR: 0,
  footL: ankle(0.13, 0.02), footR: ankle(-0.13, -0.02), soleL: [0, 8, 1], soleR: [0, -8, 1],
  handL: null, handR: null, poleL: [0.6, -0.2, -0.75], poleR: [-0.6, -0.2, -0.75], ground: 0,
};
// a walking step, for the attacker's approach
const STEP = { ...FREE_STAND, hips: [0, 0.95, 0.04], pelvis: [8, 0, 0], footL: ankle(0.12, 0.3), footR: ankle(-0.12, -0.24, 0.02), soleR: [-20, -6, 1], armL: [-10, 8, 8], armR: [20, 8, 8] };
// lying face down (feet at the root) and on the back (head toward -z)
const DOWN = {
  hips: [0, 0.2, 0.9], pelvis: [92, 0, 0], back: [-6, 0, 0], spine: [-4, 0, 0], chest: [-6, 0, 0], neck: [-28, 0, 0], head: [-20, 12, 0],
  armL: [150, 40, -20], armR: [150, 40, -20], elbowL: [95, 0], elbowR: [95, 0], wristL: [-10, 0], wristR: [-10, 0], clavL: [8, 0], clavR: [8, 0],
  legL: [0, 8, 10], legR: [0, 8, 10], kneeL: 12, kneeR: 18, ankleL: [-40, 0], ankleR: [-40, 0], footL: null, footR: null, soleL: [0, 0, 0], soleR: [0, 0, 0],
  handL: null, handR: null, ground: 1,
};
const DOWN_BACK = {
  hips: [0, 0.2, -0.55], pelvis: [-88, 0, 0], back: [2, 0, 0], spine: [2, 0, 0], chest: [0, 0, 0], neck: [8, 0, 0], head: [4, 0, 0],
  armL: [20, 30, 0], armR: [20, 30, 0], elbowL: [60, 0], elbowR: [60, 0], legL: [20, 8, 10], legR: [6, 6, 10], kneeL: 30, kneeR: 10,
  ankleL: [10, 0], ankleR: [10, 0], footL: null, footR: null, soleL: [0, 0, 0], soleR: [0, 0, 0], handL: null, handR: null, ground: 1,
};

// ---------------------------------------------------------------- the victims (free arms)

const fallForward = {
  name: 'td_fall_forward', duration: 1.1,
  keys: [
    { t: 0, ...FREE_STAND },
    { t: 0.2, hips: [0, 0.9, 0.1], pelvis: [14, 0, 0], back: [-10, 0, 0], neck: [-20, 0, 0], head: [-14, 0, 0], armL: [30, 40, 0], armR: [30, 40, 0], elbowL: [30, 0], elbowR: [30, 0],
      footL: ankle(0.12, 0.2), footR: ankle(-0.12, -0.2), soleR: [-30, -6, 1] },
    { t: 0.42, hips: [0, 0.62, 0.38], pelvis: [50, 0, 0], footL: null, footR: null, legL: [30, 10, 10], kneeL: 50, legR: [10, 6, 6], kneeR: 60, armL: [90, 30, -10], armR: [90, 30, -10], elbowL: [20, 0], elbowR: [20, 0] },
    { t: 0.66, hips: [0, 0.36, 0.66], pelvis: [76, 0, 0], handL: [0.3, 0.06, 1.2], handR: [-0.3, 0.06, 1.2], poleL: [0.6, 0.2, -0.3], poleR: [-0.6, 0.2, -0.3], ground: 0.5 },
    { t: 0.84, hips: [0, 0.24, 0.84], pelvis: [88, 0, 0], handL: [0.32, 0.05, 1.3], handR: [-0.32, 0.05, 1.3], ground: 1 },
    { t: 1.1, ...DOWN },
  ],
};
const fallBack = {
  name: 'td_fall_back', duration: 1.1,
  keys: [
    { t: 0, ...FREE_STAND },
    { t: 0.2, hips: [0, 0.9, -0.12], pelvis: [-10, 0, 0], back: [-10, 0, 0], neck: [20, 0, 0], head: [10, 0, 0], armL: [50, 50, 0], armR: [50, 50, 0], elbowL: [30, 0], elbowR: [30, 0],
      footL: ankle(0.13, 0.08), footR: ankle(-0.13, 0.04) },
    { t: 0.45, hips: [0, 0.6, -0.4], pelvis: [-40, 0, 0], footL: ankle(0.14, 0.12, 0.1), footR: ankle(-0.14, 0.1, 0.12), armL: [80, 60, 0], armR: [80, 60, 0], ground: 0.3 },
    { t: 0.7, hips: [0, 0.3, -0.55], pelvis: [-70, 0, 0], footL: null, footR: null, legL: [40, 10, 10], kneeL: 60, legR: [30, 8, 10], kneeR: 50, ground: 1 },
    { t: 1.1, ...DOWN_BACK },
  ],
};

// ---------------------------------------------------------------- the attackers

const tdBehind = {
  name: 'td_behind', duration: 1.1,
  keys: [
    { t: 0, ...STEP },
    { t: 0.16, hips: [0, 0.92, 0.18], pelvis: [14, 0, 0], back: [8, 0, 0], neck: [-14, 0, 0], head: [-8, 12, 0], clavL: [6, 20], clavR: [6, 20],
      armL: [80, 20, 0], armR: [80, 20, 0], elbowL: [60, 0], elbowR: [60, 0], gripL: 0.6, gripR: 0.6, footL: ankle(0.13, 0.32), footR: ankle(-0.13, -0.1), soleR: [-20, -6, 1] },
    { t: 0.4, hips: [0, 0.78, 0.4], pelvis: [34, 0, 0], footR: ankle(-0.18, 0.5), soleR: [0, -6, 1] },
    { t: 0.66, hips: [0, 0.52, 0.62], pelvis: [64, 0, 0], footL: null, footR: null, legL: [10, 10, 0], kneeL: 90, legR: [10, 10, 0], kneeR: 90, ankleL: [-30, 0], ankleR: [-30, 0], ground: 0.5 },
    { t: 1.1, hips: [0, 0.42, 0.78], pelvis: [80, 0, 0], legL: [40, 14, 10], kneeL: 80, legR: [40, 14, 10], kneeR: 80, ground: 1 },
  ],
};
const tdFront = {
  name: 'td_front', duration: 1.1,
  keys: [
    { t: 0, ...STEP },
    { t: 0.16, hips: [0, 0.8, 0.2], pelvis: [40, 0, 0], back: [14, 0, 0], neck: [-30, 0, 0], head: [-20, 20, 0], armL: [70, 30, 0], armR: [70, 30, 0], elbowL: [50, 0], elbowR: [50, 0],
      gripL: 0.7, gripR: 0.7, footL: ankle(0.14, 0.4), footR: ankle(-0.14, -0.2), soleR: [-30, -6, 1] },
    { t: 0.45, hips: [0, 0.62, 0.5], pelvis: [60, 0, 0], footR: ankle(-0.18, 0.4), soleR: [0, -6, 1] },
    { t: 0.75, hips: [0, 0.45, 0.8], pelvis: [74, 0, 0], footL: null, footR: null, legL: [20, 10, 0], kneeL: 100, legR: [20, 10, 0], kneeR: 100, ground: 0.6 },
    { t: 1.1, hips: [0, 0.42, 0.9], pelvis: [80, 0, 0], ground: 1 },
  ],
};

// ---------------------------------------------------------------- the tackle that fails: he grabs, they wrestle, he is shoved off

const FISTS = { armL: [48, 14, 12], armR: [40, 14, 12], elbowL: [100, 0], elbowR: [108, 0], gripL: 1, gripR: 1 };
const tdBroken = {
  name: 'td_broken', duration: 1.8,
  keys: [
    { t: 0, ...STEP },
    { t: 0.2, hips: [0, 0.86, 0.12], pelvis: [22, 0, 0], back: [8, 0, 0], neck: [-18, 0, 0], head: [-8, 0, 0], armL: [78, 16, 0], armR: [78, 16, 0], elbowL: [40, 0], elbowR: [40, 0],
      gripL: 0.8, gripR: 0.8, footL: ankle(0.15, 0.3), footR: ankle(-0.15, -0.3, 0.02), soleR: [-24, -6, 1] },
    { t: 0.45, hips: [0.06, 0.84, 0.16], pelvis: [22, 14, 6], back: [8, 8, 0], head: [-8, -14, 0] },               // wrestling one way,
    { t: 0.7, hips: [-0.06, 0.85, 0.12], pelvis: [18, -14, -6], back: [6, -8, 0], head: [-6, 14, 0] },             // and the other
    { t: 0.86, hips: [0, 0.88, 0.06], pelvis: [10, 0, 0], back: [2, 0, 0], head: [0, 0, 0] },
    { t: 1.0, hips: [0, 0.9, -0.08], pelvis: [-14, 0, 0], back: [-12, 0, 0], neck: [18, 0, 0], head: [10, 0, 0], armL: [70, 46, 0], armR: [66, 50, 0], elbowL: [26, 0], elbowR: [30, 0], gripL: 0.1, gripR: 0.1,
      footL: ankle(0.14, 0.34, 0.06), footR: ankle(-0.15, -0.12), soleL: [22, 8, 1], soleR: [0, -8, 1] },          // thrown back on his heels
    { t: 1.24, hips: [0.03, 0.86, -0.12], pelvis: [-8, 6, 6], back: [2, 0, 0], neck: [6, 0, 0], armL: [30, 64, 0], armR: [20, 70, 0],
      footL: ankle(0.18, -0.2), footR: ankle(-0.15, 0.16, 0.05), soleL: [0, 8, 1], soleR: [14, -8, 1] },            // arms out for balance
    { t: 1.48, hips: [0, 0.84, -0.04], pelvis: [14, 0, 0], back: [10, 0, 0], neck: [-12, 0, 0], head: [-6, 0, 0], armL: [30, 34, 0], armR: [26, 36, 0], elbowL: [50, 0], elbowR: [50, 0], gripL: 0.5, gripR: 0.5,
      footL: ankle(0.18, 0.12), footR: ankle(-0.18, -0.26), soleR: [-14, -8, 1] },                                 // caught it
    { t: 1.8, ...FREE_STAND },
  ],
};
const tdBreakFree = {
  name: 'td_break_free', duration: 1.8,
  keys: [
    { t: 0, ...FREE_STAND },
    { t: 0.2, hips: [0, 0.94, -0.06], pelvis: [-6, 0, 0], back: [-6, 0, 0], neck: [10, 0, 0], head: [4, 0, 0], armL: [56, 30, 0], armR: [56, 30, 0], elbowL: [70, 0], elbowR: [70, 0], gripL: 0.7, gripR: 0.7,
      footL: ankle(0.14, 0.14), footR: ankle(-0.15, -0.22, 0.02) },                                                // taken by surprise: hands up to his arms
    { t: 0.45, hips: [-0.05, 0.9, -0.06], pelvis: [8, 14, -6], back: [4, 8, 0], neck: [0, 0, 0], head: [0, -10, 0] },
    { t: 0.7, hips: [0.05, 0.9, -0.04], pelvis: [8, -14, 6], back: [4, -8, 0], head: [0, 10, 0] },
    { t: 0.86, hips: [0, 0.88, -0.1], pelvis: [6, 0, 0], back: [6, 0, 0], head: [0, 0, 0], handL: [0.14, 1.26, 0.2], handR: [-0.14, 1.26, 0.2], wristL: [-50, 0], wristR: [-50, 0], gripL: 0.1, gripR: 0.1 }, // hands to his chest
    { t: 1.0, hips: [0, 0.92, 0.12], pelvis: [16, 0, 0], back: [6, 0, 0], neck: [-14, 0, 0], head: [-6, 0, 0], handL: [0.16, 1.34, 0.66], handR: [-0.16, 1.34, 0.66], footL: ankle(0.14, 0.36), footR: ankle(-0.15, -0.26, 0.02), soleR: [-24, -6, 1] }, // and shoves
    { t: 1.3, hips: [0, 0.93, 0.06], pelvis: [8, 0, 0], back: [6, 0, 0], neck: [-8, 0, 0], head: [-4, 0, 0], handL: null, handR: null, wristL: [6, 0], wristR: [6, 0], ...FISTS },   // fists up
    { t: 1.55, hips: [0, 0.93, 0.04] },
    { t: 1.8, ...FREE_STAND },
  ],
};

// ---------------------------------------------------------------- held pairs (loops)

// drag: the dragger bent over behind the victim's head, hands under his arms, stepping backwards
const drag = {
  name: 'drag', duration: 1.2, loop: true, speed: 0.67,
  keys: [
    { t: 0, ...FREE_STAND, hips: [0, 0.8, 0.02], pelvis: [40, 0, 0], back: [16, 0, 0], neck: [-24, 0, 0], head: [-14, 0, 0], kneeL: 40, kneeR: 40,
      armL: [70, 10, 0], armR: [70, 10, 0], elbowL: [20, 0], elbowR: [20, 0], gripL: 0.8, gripR: 0.8, footL: ankle(0.15, -0.14), footR: ankle(-0.15, 0.26) },
    // walking backwards for real (J's UAT #16): each foot is planted while the body goes back over it (it slides forward
    // in body space at the drag's speed: 0.4 m in its 0.6 s stance, 0.67 m/s) and swings back lifted; the feet half a cycle apart
    { t: 0.3, hips: [0, 0.78, 0], footL: ankle(0.15, 0.06), footR: ankle(-0.15, 0.06, 0.08) },
    { t: 0.6, hips: [0, 0.8, -0.02], footL: ankle(0.15, 0.26), footR: ankle(-0.15, -0.14) },
    { t: 0.9, hips: [0, 0.78, 0], footL: ankle(0.15, 0.06, 0.08), footR: ankle(-0.15, 0.06) },
    { t: 1.2, hips: [0, 0.8, 0.02], footL: ankle(0.15, -0.14), footR: ankle(-0.15, 0.26) },
  ],
};
const dragged = { name: 'dragged', duration: 1.2, loop: true, speed: 0.8, keys: [{ t: 0, ...DOWN_BACK, armL: [150, 20, 0], armR: [150, 20, 0], elbowL: [20, 0], elbowR: [20, 0], head: [10, 0, 6] }, { t: 1.2 }] };
// carry: over the right shoulder, the right arm round the backs of his knees, walking
const carry = {
  name: 'carry', duration: 1.1, loop: true, speed: 1.1,
  keys: [
    { t: 0, ...FREE_STAND, hips: [0, 0.95, 0], pelvis: [6, 0, 0], back: [6, 0, 0], neck: [-6, 0, 0], armR: [60, 30, -40], elbowR: [100, 0], gripR: 0.8, armL: [10, 10, 0],
      footL: ankle(0.12, 0.28), footR: ankle(-0.12, -0.26, 0.02) },
    { t: 0.55, footL: ankle(0.12, -0.26, 0.02), footR: ankle(-0.12, 0.28), armL: [-10, 10, 0] },
    { t: 1.1, footL: ankle(0.12, 0.28), footR: ankle(-0.12, -0.26, 0.02), armL: [10, 10, 0] },
  ],
};
// carried: folded at the hips over the carrier's shoulder, head and arms hanging down his back, legs in front
const carried = {
  name: 'carried', duration: 1.1, loop: true, speed: 1.1,
  keys: [
    { t: 0, ...FREE_STAND, hips: [0, 1.5, 0], pelvis: [135, 0, 0], back: [10, 0, 0], spine: [10, 0, 0], neck: [20, 0, 0], head: [10, 0, 0],
      armL: [160, 10, 0], armR: [160, 10, 0], elbowL: [10, 0], elbowR: [10, 0], gripL: 0.1, gripR: 0.1,
      footL: null, footR: null, legL: [120, 6, 0], legR: [120, 6, 0], kneeL: 60, kneeR: 60, ankleL: [-30, 0], ankleR: [-30, 0], ground: 0 },
    { t: 0.55, armL: [150, 14, 0], armR: [165, 8, 0] },
    { t: 1.1, armL: [160, 10, 0], armR: [160, 10, 0] },
  ],
};

// ---------------------------------------------------------------- short keyed actions (once)

const changeOutfit = {
  name: 'change_outfit', duration: 1.6,
  keys: [
    { t: 0, ...FREE_STAND },
    { t: 0.3, handL: [0.12, 1.25, 0.2], handR: [-0.12, 1.25, 0.2], gripL: 0.8, gripR: 0.8, neck: [6, 0, 0] },  // hands to the collar
    { t: 0.7, handL: [0.1, 1.85, 0.05], handR: [-0.1, 1.85, 0.05], neck: [20, 0, 0], head: [10, 0, 0] },        // over the head
    { t: 1.0, handL: [0.3, 1.1, 0.35], handR: [-0.3, 1.1, 0.35], neck: [-6, 0, 0], head: [-4, 0, 0] },          // shake it out
    { t: 1.3, handL: [0.14, 1.3, 0.18], handR: [-0.14, 1.3, 0.18] },                                            // straighten
    { t: 1.6, handL: null, handR: null, neck: [-2, 0, 0], head: [-2, 0, 0], gripL: 0.3, gripR: 0.3 },
  ],
};
const hideBody = {
  name: 'hide_body', duration: 1.4,
  keys: [
    { t: 0, ...FREE_STAND },
    { t: 0.4, hips: [0, 0.6, 0.1], pelvis: [50, 0, 0], back: [16, 0, 0], kneeL: 90, kneeR: 90, legL: [70, 10, 6], legR: [70, 10, 6],
      handL: [0.2, 0.3, 0.7], handR: [-0.2, 0.3, 0.7], gripL: 0.8, gripR: 0.8, footL: ankle(0.16, 0.1), footR: ankle(-0.16, -0.1) },
    { t: 0.8, hips: [0, 0.62, 0.22], handL: [0.2, 0.25, 1.0], handR: [-0.2, 0.25, 1.0] },                      // push it under / behind
    { t: 1.4, ...FREE_STAND },
  ],
};
const untie = {
  name: 'untie', duration: 2.0,
  keys: [
    { t: 0, ...FREE_STAND },
    { t: 0.4, hips: [0, 0.5, 0], pelvis: [20, 0, 0], legL: [80, 10, 6], kneeL: 100, legR: [0, 6, 6], kneeR: 110, footL: ankle(0.15, 0.3), footR: null, ankleR: [-30, 0],
      handL: [0.06, 0.5, 0.5], handR: [-0.06, 0.5, 0.5], gripL: 0.6, gripR: 0.6, neck: [-20, 0, 0], head: [-16, 0, 0] },       // kneel at the knot
    { t: 0.8, handL: [0.12, 0.52, 0.48], handR: [-0.02, 0.48, 0.52], gripL: 0.9, gripR: 0.4 },
    { t: 1.2, handL: [0.02, 0.48, 0.52], handR: [-0.12, 0.52, 0.48], gripL: 0.4, gripR: 0.9 },
    { t: 1.5, handL: [0.2, 0.6, 0.4], handR: [-0.2, 0.6, 0.4], gripL: 0.2, gripR: 0.2 },                        // pull it free
    { t: 2.0, ...FREE_STAND },
  ],
};

export const TAKEDOWN_KEYED = [fallForward, fallBack, tdBehind, tdFront, tdBroken, tdBreakFree, drag, dragged, carry, carried, changeOutfit, hideBody, untie];

/**
 * The pairs: a initiates; align is a's root in b's body space ({ x, z, yaw }); contacts: a's hands solved onto b's bones.
 * carry is the other way round: a is the carrier, b the one carried, his root on the carrier's (align: b in a's space).
 */
export const TAKEDOWN_PAIRS = {
  takedown_behind: { a: 'td_behind', b: 'td_fall_forward', align: { x: 0, z: -0.6, yaw: 0 }, contact: 0.16,
    contacts: [{ hand: 'L', on: 'Spine1', at: [0.1, 0, 0.12], pole: [0.6, -0.2, -0.3], from: 0.08, to: 0.22, until: 0.6, out: 0.2 },
      { hand: 'R', on: 'Spine1', at: [-0.1, 0, 0.12], pole: [-0.6, -0.2, -0.3], from: 0.08, to: 0.22, until: 0.6, out: 0.2 }] },
  takedown_front: { a: 'td_front', b: 'td_fall_back', align: { x: 0, z: 0.75, yaw: Math.PI }, contact: 0.16,
    contacts: [{ hand: 'L', on: 'RightUpLeg', at: [-0.04, -0.14, -0.12], pole: [0.6, 0.2, -0.3], from: 0.06, to: 0.2, until: 0.6, out: 0.2 },
      { hand: 'R', on: 'LeftUpLeg', at: [0.04, -0.14, -0.12], pole: [-0.6, 0.2, -0.3], from: 0.06, to: 0.2, until: 0.6, out: 0.2 }] },
  takedown_broken: { a: 'td_broken', b: 'td_break_free', align: { x: 0, z: 0.8, yaw: Math.PI }, contact: 0.2,
    contacts: [{ hand: 'L', on: 'RightArm', at: [0, 0, 0], pole: [0.8, -0.5, -0.1], from: 0.1, to: 0.22, until: 0.88, out: 0.12 },
      { hand: 'R', on: 'LeftArm', at: [0, 0, 0], pole: [-0.8, -0.5, -0.1], from: 0.1, to: 0.22, until: 0.88, out: 0.12 }] },
  drag: { a: 'drag', b: 'dragged', align: { x: 0, z: -1.75, yaw: 0 }, contact: 0, loop: true,
    contacts: [{ hand: 'L', on: 'RightArm', at: [0, 0, 0], pole: [0.6, -0.4, -0.2], from: 0, to: 0 }, { hand: 'R', on: 'LeftArm', at: [0, 0, 0], pole: [-0.6, -0.4, -0.2], from: 0, to: 0 }] },
  carry: { a: 'carry', b: 'carried', align: { x: -0.1, z: 0.05, yaw: Math.PI }, contact: 0, loop: true, partnerIs: 'b', contacts: [] },
};

/** Actions for src/motion_state.js (merged into a library's table by withTakedowns). */
export const TAKEDOWN_ACTIONS = {
  td_behind: { clip: 'td_behind', once: true, fade: TAKEDOWNS.fade, turn: false },
  td_front: { clip: 'td_front', once: true, fade: TAKEDOWNS.fade, turn: false },
  td_fall_forward: { clip: 'td_fall_forward', once: true, fade: TAKEDOWNS.fade, turn: false },
  td_fall_back: { clip: 'td_fall_back', once: true, fade: TAKEDOWNS.fade, turn: false },
  td_broken: { clip: 'td_broken', once: true, next: 'idle', fade: TAKEDOWNS.fade, turn: false },
  td_break_free: { clip: 'td_break_free', once: true, next: 'idle', fade: TAKEDOWNS.fade, turn: false },
  drag: { clip: 'drag', fade: 0.3, turn: false },
  dragged: { clip: 'dragged', fade: 0.3, turn: false },
  carry: { clip: 'carry', fade: 0.3 },
  carried: { clip: 'carried', fade: 0.3, turn: false },
  change_outfit: { clip: 'change_outfit', once: true, next: 'idle', fade: 0.2 },
  hide_body: { clip: 'hide_body', once: true, next: 'idle', fade: 0.2 },
  untie: { clip: 'untie', once: true, next: 'idle', fade: 0.2 },
};

const wrap = (a) => { a = (a + Math.PI) % (2 * Math.PI); if (a < 0) a += 2 * Math.PI; return a - Math.PI; };

/** The angle (radians) of `from` ({ x, z }) seen from a body at `on` ({ x, z, heading }): 0 ahead, +pi/2 his left, pi behind. */
export function approachAngle(from, on) {
  const dx = from.x - on.x, dz = from.z - on.z, c = Math.cos(on.heading ?? 0), s = Math.sin(on.heading ?? 0);
  return Math.atan2(c * dx - s * dz, s * dx + c * dz);
}

/** Where a partner's root goes: align (its root in `on`'s body space) placed on `on` ({ x, z, heading }) -> { x, z, heading }. */
export function placeOn(align, on) {
  const c = Math.cos(on.heading ?? 0), s = Math.sin(on.heading ?? 0);
  return { x: on.x + c * align.x + s * align.z, z: on.z - s * align.x + c * align.z, heading: wrap((on.heading ?? 0) + align.yaw) };
}

/**
 * A takedown: attacker a and victim b ({ x, z, heading }). o: { kind ('takedown_front' | 'takedown_behind' | 'takedown_broken'; default by
 * where a comes from), cfg }. -> { kind, angle, a: { action, x, z, heading }, b: { action, x, z, heading }, contactAt }:
 * b stays where he is; a is placed in the pair.
 */
export function takedown(a, b, o = {}) {
  const cfg = o.cfg || TAKEDOWNS, angle = approachAngle(a, b);
  const kind = o.kind || (Math.abs(angle) < cfg.front ? cfg.kinds.front : cfg.kinds.behind);
  const p = TAKEDOWN_PAIRS[kind]; if (!p) throw new Error(`no takedown "${kind}"`);
  return { kind, angle, contactAt: p.contact, a: { action: p.a, ...placeOn(p.align, b) }, b: { action: p.b, x: b.x, z: b.z, heading: b.heading ?? 0 } };
}

/** How far (m) the attacker has been thrown back, `progress` (0..1) through a takedown_broken: add it to his distance from the victim. */
export function brokenReel(progress, C = TAKEDOWNS.broken) {
  const k = Math.min(1, Math.max(0, (progress - C.from) / (C.to - C.from))); return C.reel * (1 - (1 - k) * (1 - k));
}

/** A held pair ('drag' | 'carry'): who leads ({ x, z, heading }: the victim for drag, the carrier for carry) -> { a, b } placed. */
export function pairPlace(kind, lead) {
  const p = TAKEDOWN_PAIRS[kind]; if (!p) throw new Error(`no pair "${kind}"`);
  const other = { ...placeOn(p.align, lead) }, me = { x: lead.x, z: lead.z, heading: lead.heading ?? 0 };
  return p.partnerIs === 'b' ? { a: { action: p.a, ...me }, b: { action: p.b, ...other } } : { a: { action: p.a, ...other }, b: { action: p.b, ...me } };
}

/** The clip definitions (for bakeClips), paired hands solved against their partner on this poser. */
export function takedownClipDefs(poser) {
  const defs = Object.fromEntries(TAKEDOWN_KEYED.map((k) => [k.name, keyedClip(k)]));
  for (const p of Object.values(TAKEDOWN_PAIRS)) {
    if (!p.contacts?.length) continue;
    defs[p.a] = pairedClip(defs[p.a], { partner: defs[p.b], align: p.align, contacts: p.contacts, delay: p.delay }, poser);
  }
  return Object.values(defs);
}

/**
 * A motion library (src/motion.js motionLibrary) with the takedown set added, baked at runtime on this skeleton (the
 * figure's, or the library's rig). Additive: the library's own clips and actions are kept (a name it already has wins).
 */
export function withTakedowns(lib, skeleton) {
  const poser = createPoser(skeleton), { clips, meta } = bakeClips(takedownClipDefs(poser), poser);
  const tableClips = { ...lib.table.clips }, out = { ...lib.clips };
  for (const [n, c] of Object.entries(clips)) {
    if (out[n]) continue;
    out[n] = c; const m = meta.clips[n];
    tableClips[n] = { duration: m.frames / m.fps, speed: m.speed, loop: m.loop };
  }
  return { ...lib, clips: out, table: { ...lib.table, clips: tableClips, actions: { ...TAKEDOWN_ACTIONS, ...lib.table.actions } } };
}
