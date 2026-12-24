// Blocking, paired (spread into contact.js CONTACT_KEYED / CONTACT_PAIRS): a sustained drive block (a loop that travels),
// a shed (the defender throws the blocker off, to either side) and a pancake (the blocker drives a man onto his back
// and finishes on top of him). a is the blocker, b the man across from him. The trunk and arms are keyed; the feet are
// a footwork schedule (`feet`: where and when each foot steps), so a planted foot holds its spot on the turf exactly; the
// bake writes both out as dense keys (src/motion_author.js withFeet), the same data every other clip is. a's hands are solved onto b's chest plate at bake time.
import { plantedAnkle as plant } from './gait.js';

export const BLOCKS = {
  /** Key rate of the written-out clips (per second). */
  rate: 30,
  /** How far apart (m) a block's two roots start. */
  gap: 1.1,
  /** The drive's: the blocker's flat back reaches further. */
  driveGap: 1.13,
  /** The drive loop: ground speed along the blocker's facing (m/s), one cycle (s), stance share, swing lift (m). */
  drive: { speed: 1.2, period: 0.6, duty: 0.62, lift: 0.09,
    /** The cycle share at which each foot lands ([left, right]), the blocker's and the driven man's. */
    lands: { bk_drive: [0, 0.5], bk_driven: [0.3, 0.8] } },
};

const mix = (a, b, k) => a + (b - a) * k;
const ease = (k) => { k = Math.min(1, Math.max(0, k)); return k * k * (3 - 2 * k); };

/** One foot through a one-shot: start { x, z, yaw, pitch }, then steps { t: [lift, land], x, z, yaw, pitch, lift } or
 *  pivots { t: [from, to], pitch } (the heel comes up, the contact point stays). -> t -> { foot, sole }. */
function footwork(start, steps) {
  return (time) => {
    let cur = { yaw: 0, pitch: 0, x: 0, z: 0, ...start }, lift = 0;
    for (const s of steps) {
      const [t0, t1] = s.t; if (time <= t0) break;
      const next = { ...cur, ...s }, u = (time - t0) / (t1 - t0);
      if (u >= 1) { cur = next; continue; }
      const k = ease(u), pivot = next.x === cur.x && next.z === cur.z;
      cur = { x: mix(cur.x, next.x, k), z: mix(cur.z, next.z, k), yaw: mix(cur.yaw, next.yaw, k), pitch: mix(cur.pitch, next.pitch, k) };
      lift = pivot ? 0 : (s.lift ?? 0.1) * Math.sin(Math.PI * u);
      break;
    }
    return { foot: plant(cur.x, cur.z, cur.pitch, cur.yaw, lift), sole: [cur.pitch, cur.yaw, 1] };
  };
}

/** A foot in the drive loop: planted while the ground runs under it (dir -1: he goes forward, 1: backward), then swung
 *  back to where it lands. land: where it touches down (z); phase: the cycle share at which it does. */
function driveFoot({ x, land, yaw, phase, dir, pitch }) {
  const { speed, period, duty, lift } = BLOCKS.drive, L = speed * period, travel = L * duty, off = land + dir * travel;
  return (time) => {
    const q = (((time / period - phase) % 1) + 1) % 1;
    if (q < duty) {
      const c = q / duty, p = mix(pitch[0], pitch[1], ease((c - 0.45) / 0.55));
      return { foot: plant(x, land + dir * L * q, p, yaw), sole: [p, yaw, 1] };
    }
    const u = (q - duty) / (1 - duty), p = mix(pitch[1], pitch[0], ease(u));
    // leaves and lands moving with the ground, so there is no hitch at either end
    const m = dir * L * (1 - duty), u2 = u * u, u3 = u2 * u;
    const z = (2 * u3 - 3 * u2 + 1) * off + (u3 - 2 * u2 + u) * m + (-2 * u3 + 3 * u2) * land + (u3 - u2) * m;
    return { foot: plant(x, z, p, yaw, lift * Math.sin(Math.PI * u) ** 2), sole: [p, yaw, 1] };
  };
}

/** A clip from sparse body keys and two feet (each t -> { foot, sole }). */
const blockClip = ({ name, duration, loop, speed, keys, feet }) => ({ name, duration, ...(loop ? { loop: true } : {}), ...(speed ? { speed } : {}), lag: false, rate: BLOCKS.rate, keys, feet });

// ---------------------------------------------------------------- the drive block

// fingers up and in, palms on the man: hands inside, thumbs up
const PALM_L = [-0.15, 1, 0.45, 0, -0.35, 1], PALM_R = [0.15, 1, 0.45, 0, -0.35, 1];

const D = BLOCKS.drive;
// the blocker: hips low under a flat back, head up, a slight roll over whichever foot is pushing
const driver = { pelvis: [42, 0, 0], back: [10, 0, 0], spine: [6, 0, 0], chest: [0, 0, 0], neck: [-36, 0, 0], head: [-24, 0, 0], clavL: [2, 16], clavR: [2, 16],
  armL: [55, 12, 10], armR: [55, 12, 10], elbowL: [80, 0], elbowR: [80, 0], gripL: 0.35, gripR: 0.35, palmL: PALM_L, palmR: PALM_R, legL: [40, 8, 8], legR: [40, 8, 8], kneeL: 60, kneeR: 60 };
const driveClip = blockClip({
  name: 'bk_drive', duration: D.period, loop: true, speed: D.speed,
  keys: [
    { t: 0, ...driver, hips: [0.02, 0.73, -0.02] },
    { t: D.period * 0.25, hips: [0.028, 0.75, -0.02], pelvis: [40, 3, 2] },
    { t: D.period * 0.5, hips: [-0.02, 0.73, -0.02], pelvis: [40, 0, 0] },
    { t: D.period * 0.75, hips: [-0.028, 0.75, -0.02], pelvis: [40, -3, -2] },
    { t: D.period, ...driver, hips: [0.02, 0.73, -0.02] },
  ],
  feet: [driveFoot({ x: 0.23, land: 0.04, yaw: 12, phase: D.lands.bk_drive[0], dir: -1, pitch: [-10, -42] }), driveFoot({ x: -0.23, land: 0.04, yaw: -12, phase: D.lands.bk_drive[1], dir: -1, pitch: [-10, -42] })],
});
// the man being driven: taller, leaning into it, his hands on the blocker's shoulders, walked backward
const giving = { pelvis: [20, 0, 0], back: [6, 0, 0], spine: [2, 0, 0], chest: [0, 0, 0], neck: [-14, 0, 0], head: [-6, 0, 0], clavL: [4, 14], clavR: [4, 14],
  armL: [70, 30, 0], armR: [70, 30, 0], elbowL: [50, 0], elbowR: [50, 0], gripL: 0.7, gripR: 0.7, legL: [26, 6, 8], legR: [26, 6, 8], kneeL: 40, kneeR: 40,
  handL: [0.29, 1.13, 0.56], handR: [-0.29, 1.13, 0.56], poleL: [0.9, -0.5, -0.1], poleR: [-0.9, -0.5, -0.1] };
const drivenClip = blockClip({
  name: 'bk_driven', duration: D.period, loop: true, speed: D.speed,
  keys: [
    { t: 0, ...giving, hips: [0.012, 0.86, -0.04] },
    { t: D.period * 0.25, hips: [0.02, 0.875, -0.05], pelvis: [19, -2, -1] },
    { t: D.period * 0.5, hips: [-0.012, 0.86, -0.04], pelvis: [21, 0, 0] },
    { t: D.period * 0.75, hips: [-0.02, 0.875, -0.05], pelvis: [19, 2, 1] },
    { t: D.period, ...giving, hips: [0.012, 0.86, -0.04] },
  ],
  feet: [driveFoot({ x: 0.17, land: -0.3, yaw: 8, phase: D.lands.bk_driven[0], dir: 1, pitch: [-22, -4] }), driveFoot({ x: -0.17, land: -0.3, yaw: -8, phase: D.lands.bk_driven[1], dir: 1, pitch: [-22, -4] })],
});

// ---------------------------------------------------------------- the shed (to the defender's left; _r is its mirror)

// the defender: locks him out, loads to his right, rips across and throws him past his left hip, then bursts upfield
const shedderClip = blockClip({
  name: 'bk_shedder_l', duration: 0.85,
  keys: [
    { t: 0, ...giving, hips: [0, 0.83, -0.02], pelvis: [28, 0, 0] },
    // lockout: the hips sink, the arms straighten into him
    { t: 0.14, hips: [0, 0.82, 0.0], pelvis: [18, 0, 0], back: [0, 0, 0], spine: [0, 0, 0], neck: [-8, 0, 0], handL: [0.2, 1.3, 0.76], handR: [-0.2, 1.3, 0.76] },
    // load: wound to his right, gripping
    { t: 0.26, hips: [-0.07, 0.8, -0.04], pelvis: [22, -24, -4], back: [4, -14, 0], neck: [-10, 18, 0], head: [-6, 12, 0], handL: [0.1, 1.14, 0.64], handR: [-0.3, 1.16, 0.62], gripL: 0.9, gripR: 0.9 },
    { t: 0.33, handL: [0.34, 1.1, 0.46], handR: [-0.04, 1.14, 0.66], poleR: [-0.6, -0.6, -0.2] },
    // the throw: everything turns left, the right arm rips up and across, the left yanks him past
    { t: 0.4, hips: [0.02, 0.83, 0.1], pelvis: [20, 38, 10], back: [6, 26, 6], spine: [2, 10, 0], neck: [-12, -22, 0], head: [-8, -16, 0],
      handL: [0.66, 1.1, 0.06], handR: [0.34, 1.62, 0.44], poleL: [0.6, -0.5, -0.6], poleR: [-0.5, -0.5, -0.2] },
    { t: 0.47, handL: [0.55, 0.98, 0.14], handR: [0.56, 1.46, 0.58] },
    // off the block, the hands come away into a run
    { t: 0.54, hips: [-0.1, 0.86, 0.46], pelvis: [30, 4, 0], back: [8, 0, 0], spine: [4, 0, 0], neck: [-20, 0, 0], head: [-14, 0, 0], handL: null, handR: null,
      armL: [-45, 14, 0], armR: [75, 10, 10], elbowL: [85, 0], elbowR: [100, 0], gripL: 0.5, gripR: 0.5 },
    { t: 0.7, hips: [-0.16, 0.9, 0.98], pelvis: [24, -6, 0], back: [8, 4, 0], armL: [68, 8, 10], armR: [-46, 14, 0], elbowL: [90, 0], elbowR: [80, 0] },
    { t: 0.85, hips: [-0.18, 0.92, 1.46], pelvis: [20, 6, 0], back: [8, -4, 0], neck: [-14, 0, 0], head: [-10, 0, 0], armL: [-40, 12, 0], armR: [66, 8, 10], elbowL: [85, 0], elbowR: [100, 0] },
  ],
  feet: [
    footwork({ x: 0.2, z: 0.1, yaw: 8, pitch: -6 }, [{ t: [0.4, 0.56], x: -0.02, z: 0.78, yaw: 0, pitch: -8, lift: 0.14 }, { t: [0.62, 0.7], pitch: -45 }, { t: [0.7, 0.85], z: 1.4, pitch: -55, lift: 0.34 }]),
    footwork({ x: -0.22, z: -0.22, yaw: -12, pitch: -18 }, [{ t: [0.24, 0.38], x: -0.36, z: 0.18, yaw: -4, pitch: -6 }, { t: [0.46, 0.54], pitch: -42 }, { t: [0.55, 0.74], x: -0.24, z: 1.55, yaw: 0, pitch: -4, lift: 0.28 }, { t: [0.78, 0.85], pitch: -30 }]),
  ],
});
// the blocker who loses (the defender's left is the blocker's right, -x): stood up, yanked off balance, three staggering
// steps off to the side, still on his feet
const shedClip = blockClip({
  name: 'bk_shed_l', duration: 0.85,
  keys: [
    { t: 0, ...driver, hips: [0, 0.77, -0.02], pelvis: [34, 0, 0] },
    { t: 0.14, hips: [0, 0.82, -0.08], pelvis: [24, 0, 0], back: [4, 0, 0], neck: [-24, 0, 0] },
    { t: 0.28, hips: [-0.04, 0.8, -0.02], pelvis: [36, 8, 4] },
    // ripped loose: the shoulders are dragged round and down, the arms grab at air
    { t: 0.42, hips: [-0.34, 0.76, 0.04], pelvis: [32, -34, -18], back: [8, -10, -8], neck: [-20, 24, 6], head: [-12, 18, 0], palmL: null, palmR: null,
      armL: [80, 40, 0], armR: [30, 85, 0], elbowL: [35, 0], elbowR: [30, 0], gripL: 0.15, gripR: 0.15 },
    { t: 0.58, hips: [-0.72, 0.7, 0.14], pelvis: [34, -60, -12], back: [8, -8, -4], armL: [55, 70, 0], armR: [10, 90, 0] },
    { t: 0.72, hips: [-0.96, 0.74, 0.18], pelvis: [26, -66, 6], back: [8, 4, 4], neck: [-22, 34, 0], head: [-14, 26, 0], armL: [30, 75, 0], armR: [20, 65, 0] },
    { t: 0.85, hips: [-1.04, 0.8, 0.18], pelvis: [18, -62, 0], back: [6, 8, 0], spine: [2, 0, 0], armL: [24, 36, 0], armR: [26, 40, 0], elbowL: [55, 0], elbowR: [55, 0], gripL: 0.3, gripR: 0.3 },
  ],
  feet: [
    footwork({ x: 0.22, z: 0.12, yaw: 10, pitch: -8 }, [{ t: [0.36, 0.56], x: -0.72, z: 0.46, yaw: -55, pitch: -6, lift: 0.14 }]),
    footwork({ x: -0.22, z: -0.2, yaw: -12, pitch: -22 }, [{ t: [0.26, 0.4], x: -0.56, z: -0.06, yaw: -50, pitch: -6, lift: 0.1 }, { t: [0.54, 0.72], x: -1.3, z: 0.08, yaw: -70, pitch: -8, lift: 0.12 }]),
  ],
});

// ---------------------------------------------------------------- the pancake

// the blocker: sinks, fires his hips, runs his feet through the man and rides him to the turf; finishes astride him on
// his knees, both hands still on the chest
const pancakeClip = blockClip({
  name: 'bk_pancake', duration: 1.2,
  keys: [
    { t: 0, ...driver, hips: [0, 0.76, -0.02] },
    { t: 0.14, hips: [0, 0.7, 0.08], pelvis: [44, 0, 0] },
    { t: 0.3, hips: [0, 0.86, 0.36], pelvis: [28, 0, 0], back: [6, 0, 0], spine: [2, 0, 0], neck: [-24, 0, 0] },
    { t: 0.46, hips: [0, 0.83, 0.74], pelvis: [34, 0, 0], legL: [40, 26, 18], legR: [40, 26, 18] },
    { t: 0.62, hips: [0, 0.74, 1.14], pelvis: [44, 0, 0], back: [10, 0, 0], legL: [50, 34, 24], legR: [50, 34, 24] },
    { t: 0.78, hips: [0, 0.6, 1.48], pelvis: [54, 0, 0], legL: [60, 40, 24], legR: [60, 40, 24] },
    { t: 0.94, hips: [0, 0.47, 1.68], pelvis: [62, 0, 0], back: [10, 0, 0], spine: [6, 0, 0], neck: [-40, 0, 0], head: [-26, 0, 0], legL: [60, 46, 36], legR: [60, 46, 36], kneeL: 120, kneeR: 120 },
    { t: 1.2, hips: [0, 0.46, 1.7], pelvis: [60, 0, 0] },
  ],
  feet: [
    footwork({ x: 0.22, z: 0.1, yaw: 12, pitch: -10 }, [{ t: [0.12, 0.27], x: 0.23, z: 0.5, pitch: -22 }, { t: [0.4, 0.55], x: 0.4, z: 0.98, yaw: 16, pitch: -20 },
      { t: [0.68, 0.84], x: 0.42, z: 1.4, yaw: 20, pitch: -30, lift: 0.12 }, { t: [0.84, 1.0], pitch: -68 }]),
    footwork({ x: -0.22, z: -0.2, yaw: -12, pitch: -28 }, [{ t: [0.26, 0.41], x: -0.36, z: 0.74, pitch: -20 }, { t: [0.54, 0.69], x: -0.46, z: 1.34, yaw: -20, pitch: -30, lift: 0.14 },
      { t: [0.84, 1.0], pitch: -68 }]),
  ],
});
// the man: stood up, driven onto his heels, two steps back that can't keep up, over onto his back, arms thrown wide
const flat = (x, y, z) => ({ foot: [x, y, z], sole: [0, 0, 0] });
/** Footwork until he leaves his feet (at `from`), then the leg goes out along the turf to where it lies. */
const thrown = (steps, from, to, end) => (t) => {
  const s = steps(Math.min(t, from)); if (t <= from) return s;
  const u = Math.min(1, (t - from) / (to - from)), k = ease(u), p = s.foot.map((v, i) => mix(v, end[i], k));
  p[1] += 0.12 * Math.sin(Math.PI * u);
  return { foot: p, sole: [s.sole[0] * (1 - k), s.sole[1], 1 - k] };
};
const pancakedClip = blockClip({
  name: 'bk_pancaked', duration: 1.2,
  keys: [
    { t: 0, ...giving, hips: [0, 0.86, -0.02], ground: 0 },
    { t: 0.14, hips: [0, 0.87, -0.06], pelvis: [8, 0, 0], back: [-4, 0, 0], neck: [0, 0, 0], handL: null, handR: null, armL: [30, 70, 0], armR: [30, 70, 0], elbowL: [50, 0], elbowR: [50, 0] },
    { t: 0.3, hips: [0, 0.85, -0.2], pelvis: [-10, 0, 0], back: [-10, 0, 0], spine: [-6, 0, 0], neck: [18, 0, 0], head: [10, 0, 0],
      armL: [8, 92, 0], armR: [8, 92, 0], elbowL: [30, 0], elbowR: [30, 0], gripL: 0.1, gripR: 0.1 },
    { t: 0.46, hips: [0, 0.68, -0.4], pelvis: [-30, 0, 0], legL: [30, -6, -8], legR: [30, -6, -8], neck: [28, 0, 0], head: [14, 0, 0], armL: [6, 100, 0], armR: [6, 100, 0] },
    { t: 0.62, hips: [0, 0.42, -0.58], pelvis: [-56, 0, 0], back: [-6, 0, 0], ground: 0 },
    // lands flat on his back
    { t: 0.76, hips: [0, 0.17, -0.72], pelvis: [-86, 0, 0], back: [0, 0, 0], spine: [0, 0, 0], neck: [20, 0, 0], head: [8, 0, 0], armL: [8, 80, 0], armR: [8, 80, 0],
      elbowL: [30, 0], elbowR: [30, 0], legL: [4, 8, 10], legR: [4, 8, 10], kneeL: 8, kneeR: 8, ground: 1 },
    // the weight comes down on him: the head bounces and settles
    { t: 0.94, neck: [32, 0, 0], head: [12, 0, 0], armL: [-6, 74, 0], armR: [-6, 74, 0] },
    { t: 1.2, hips: [0, 0.17, -0.73], neck: [6, 10, 0], head: [2, 8, 0] },
  ],
  feet: [
    thrown(footwork({ x: 0.19, z: 0.08, yaw: 8, pitch: 0 }, [{ t: [0.32, 0.46], x: 0.2, z: -0.34, pitch: -10 }]), 0.56, 0.82, flat(0.16, 0.09, 0.2).foot),
    thrown(footwork({ x: -0.19, z: -0.2, yaw: -10, pitch: -10 }, [{ t: [0.16, 0.3], x: -0.2, z: -0.54, pitch: -4 }]), 0.54, 0.78, flat(-0.17, 0.09, 0.18).foot),
  ],
});

/** Every block clip (the _r shed is its _l mirrored). */
export const BLOCK_KEYED = [driveClip, drivenClip, shedClip, { name: 'bk_shed_r', mirrorOf: 'bk_shed_l' }, shedderClip, { name: 'bk_shedder_r', mirrorOf: 'bk_shedder_l' }, pancakeClip, pancakedClip];

/** Clips that leave a man off his feet: no foot contact windows. */
export const BLOCK_NO_CONTACT = ['bk_pancaked'];

// hands inside on the chest plate (b's anatomical frame: +x his left), elbows down and in
const hands = (o) => [
  { hand: 'L', on: 'Spine1', at: [-0.09, 0.02, 0.16], pole: [0.3, -0.9, -0.3], from: 0, ...o },
  { hand: 'R', on: 'Spine1', at: [0.09, -0.02, 0.16], pole: [-0.3, -0.9, -0.3], from: 0, ...o },
];
const align = { x: 0, z: BLOCKS.gap, yaw: Math.PI };
const shedHands = hands({ until: 0.2, out: 0.14 });
const swap = (cs) => cs.map((c) => ({ ...c, hand: c.hand === 'L' ? 'R' : 'L', at: [-c.at[0], c.at[1], c.at[2]], pole: [-c.pole[0], c.pole[1], c.pole[2]] }));

/** The block pairs. `speed` (m/s): the pair travels along a's facing at it (contact.js placeAt). The bake's push-apart
 *  (clear) is off: it would slide planted feet; these are placed by hand. */
export const BLOCK_PAIRS = {
  block_drive: { a: 'bk_drive', b: 'bk_driven', align: { ...align, z: BLOCKS.driveGap }, contact: 0, contacts: hands(), loop: true, speed: D.speed },
  block_shed_l: { a: 'bk_shed_l', b: 'bk_shedder_l', align, contact: 0.14, contacts: shedHands, clear: false },
  block_shed_r: { a: 'bk_shed_r', b: 'bk_shedder_r', align, contact: 0.14, contacts: swap(shedHands), mirror: 'block_shed_l', clear: false },
  block_pancake: { a: 'bk_pancake', b: 'bk_pancaked', align, contact: 0.14, contacts: hands(), clear: false },
};
