// Getting over, up and through things, as acts (src/acts.js): withActs(lib, skeleton, CLIMB_ACTS). Body space: +x his left,
// +y up, +z ahead (m). A clip plays in place: `goes` = [forward, up] is how far it ends from its start, and the game moves
// the root by that when the clip ends (as src/moves.js climbs do). Stairs and ladders are loops that travel: the game
// moves the root at `pace` (m/s, [forward, up]) and the feet stay on the treads and rungs.
import { ACT_STAND, foot, tool, touch } from './acts.js';
const palm = (f, p, w = 1) => [...f, ...p, w], G = 'Climb and traverse';
const smooth = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); }, mix = (a, b, k) => a + (b - a) * k;
const FREE = { handL: null, handR: null, palmL: ACT_STAND.palmL, palmR: ACT_STAND.palmR };
/** The stand, moved forward and up: how a climb ends. */
const landed = (z, y) => ({ ...FREE, pelvis: [0, 0, 0], back: [0, 0, 0], spine: [0, 0, 0], chest: [0, 0, 0], neck: [0, 0, 0], head: [2, 0, 0], hips: [0, 0.998 + y, z], footL: foot(0.13, z + 0.02, y), footR: foot(-0.13, z - 0.02, y), soleL: [0, 11, 1], soleR: [0, -11, 1], armL: ACT_STAND.armL, armR: ACT_STAND.armR, elbowL: ACT_STAND.elbowL, elbowR: ACT_STAND.elbowR, clavL: [0, 0], clavR: [0, 0] });

export const STAIR = { run: 0.28, rise: 0.17, up: 1.15, down: 1.0 };
export const RUNG = { gap: 0.3, up: 1.1, down: 1.0, z: 0.42 };

/** One stride of stairs (two steps): up 1 or down -1. The root rides the line through the middles of the treads. */
function stairs(dir, C = STAIR) {
  const N = 20, L = 2 * C.run, slope = C.rise / C.run, stance = 0.62, front = dir > 0 ? 0.25 : 0.2, T = dir > 0 ? C.up : C.down;
  const leg = (p) => { // p: 0 the foot lands
    if (p < stance) { const z = front - p * L, late = smooth((p - stance * 0.7) / (stance * 0.3)); return { z: z + late * 0.02, y: (z * slope) * dir + (dir > 0 ? late * 0.05 : late * 0.07), pitch: -late * (dir > 0 ? 28 : 34) }; }
    const q = (p - stance) / (1 - stance), z0 = front - stance * L, k = smooth(q), z = mix(z0 + 0.02, front, k), y0 = z0 * slope * dir + (dir > 0 ? 0.05 : 0.07), y1 = front * slope * dir;
    // up: the knee lifts the foot over the next edge; down: it swings clear and reaches with the toes
    return { z: z - (dir > 0 ? Math.sin(q * Math.PI) * 0.05 : 0), y: mix(y0, y1, dir > 0 ? smooth(q * 1.25) : smooth(q * 1.05 - 0.05)) + Math.sin(Math.min(1, q * 1.1) * Math.PI) * (dir > 0 ? 0.09 : 0.06), pitch: mix(dir > 0 ? -28 : -34, dir > 0 ? 6 : -16, smooth(q * 1.3)) * (1 - smooth((q - 0.85) / 0.15) * (dir > 0 ? 1 : 0.35)) };
  };
  const loop = []; for (let i = 0; i < N; i++) {
    const p = i / N, l = leg(p), r = leg((p + 0.5) % 1), w = Math.sin(2 * Math.PI * p), c = Math.cos(4 * Math.PI * (p - (dir > 0 ? 0.34 : 0.05)));
    loop.push([p * T, { hips: [0.028 * Math.sin(2 * Math.PI * (p + 0.02)), (dir > 0 ? 0.992 : 0.94) + (dir > 0 ? 0.03 : 0.036) * c, dir > 0 ? 0.045 : -0.04], pelvis: [dir > 0 ? 7 : 3, -5 * Math.cos(2 * Math.PI * p), 2.5 * w], back: [dir > 0 ? 4 : 3, 3 * Math.cos(2 * Math.PI * p), -2 * w], chest: [0, 4 * Math.cos(2 * Math.PI * p), -1 * w], neck: [dir > 0 ? 0 : 7, -2 * Math.cos(2 * Math.PI * p), 0], head: [dir > 0 ? 6 : 12, 0, 0],
      footL: [0.09, 0.078 + l.y, l.z], footR: [-0.09, 0.078 + r.y, r.z], soleL: [l.pitch, 7, 1], soleR: [r.pitch, -7, 1],
      armL: [-3 - (dir > 0 ? 25 : 16) * Math.cos(2 * Math.PI * p), 7, 8], armR: [-3 + (dir > 0 ? 25 : 16) * Math.cos(2 * Math.PI * p), 7, 8], elbowL: [34 - 18 * Math.cos(2 * Math.PI * p), 6], elbowR: [34 + 18 * Math.cos(2 * Math.PI * p), 6] }]);
  }
  return { seconds: T, loop, pace: [L / T, (dir * 2 * C.rise) / T] };
}
/** One cycle of a ladder (two rungs): the hand and the foot of opposite sides move together, so three points always hold. */
function ladder(dir, C = RUNG) {
  const N = 20, L = 2 * C.gap, T = dir > 0 ? C.up : C.down, hold = 0.64;
  // height on the ladder relative to the root, for a limb that takes hold at `top` (going up) and is carried down by the climb
  const limb = (p, top) => { p = ((p % 1) + 1) % 1; const at = (q) => (dir > 0 ? top - q * L : top - C.gap + q * L); if (p < hold) return { y: at(p), off: 0 }; const q = (p - hold) / (1 - hold); return { y: mix(at(hold), at(0), smooth(q)), off: Math.sin(q * Math.PI) }; };
  const loop = []; for (let i = 0; i < N; i++) {
    const p = i / N, a = limb(p, 0.5), b = limb(p + 0.5, 0.5), hA = limb(p, 2.0), hB = limb(p + 0.5, 2.0), w = Math.sin(2 * Math.PI * p), y0 = -0.02;
    const grip = (side, h) => { const s = side === 'left' ? 1 : -1; return tool(side, 'handle', { at: [s * 0.17, h.y - 0.014 + h.off * 0.03, C.z - h.off * 0.07], along: [-s, 0, 0], palm: [0, -0.35, 1] }); };
    loop.push([p * T, { hips: [0.045 * w, 1.055 + y0 + 0.028 * Math.cos(4 * Math.PI * (p - 0.3)), 0.095], pelvis: [2, 4 * w, 7 * w], back: [2, -4 * w, -5 * w], legL: [60, -6, -6], legR: [60, -6, -6], chest: [-2, -4 * w, -4 * w], neck: [dir > 0 ? -16 : 6, 0, 0], head: [dir > 0 ? -12 : 18, dir > 0 ? 0 : 26, 0],
      footL: [0.085, 0.078 + a.y, C.z - 0.115 - a.off * 0.1], footR: [-0.085, 0.078 + b.y, C.z - 0.115 - b.off * 0.1], soleL: [4 - a.off * 14, 8, 1], soleR: [4 - b.off * 14, -8, 1], ...grip('left', hB), ...grip('right', hA), poleL: [0.3, -1, -0.25], poleR: [-0.3, -1, -0.25] }]);
  }
  // on and off it: both hands on their rungs with a foot still on the ground
  const { handL, handR, palmL, palmR, poleL, poleR } = loop[0][1];
  return { seconds: T, loop, pace: [0, (dir * L) / T], via: { handL, handR, palmL, palmR, poleL, poleR, hips: [0, 0.985, 0.06], footL: [0.1, 0.078, 0.1], footR: loop[0][1].footR, soleR: loop[0][1].soleR } };
}
const up = stairs(1), down = stairs(-1), lup = ladder(1), ldown = ladder(-1);
const flight = (dir) => [...Array(9)].map((_, i) => { const k = i - 4; return [1.1, STAIR.rise, STAIR.run - 0.004, 0, dir * k * STAIR.rise - STAIR.rise / 2, (k + 0.5) * STAIR.run, 'white']; });
const treads = (dir) => ({ run: STAIR.run, rise: STAIR.rise, at: dir > 0 ? 0.21 : 0.085, front: dir > 0 ? 0.25 : 0.2 }); // the edge of the tread the leading foot lands on, and that foot's ankle (m ahead)

const LEDGE = 0.17; // a ledge to shuffle along, his back to the wall
const slide = (x, l, r, more = {}) => ({ hips: [x, 0.985, 0.0], footL: foot(0.17 + l, 0.05), footR: foot(-0.17 + r, 0.05), soleL: [0, 62, 1], soleR: [0, -62, 1],
  ...touch('left', { at: [0.71 + x * 0.6 + l * 0.6, 1.22, -0.125], fingers: [1, 0.12, 0], palm: [0, 0, -1] }), ...touch('right', { at: [-0.7 + x * 0.6 + r * 0.6, 1.18, -0.125], fingers: [-1, 0.05, 0], palm: [0, 0, -1] }), ...more });
const SILL = { y: 0.8, z: 0.4, top: 1.95 };
const sill = (side, x, z = SILL.z) => touch(side, { at: [x, SILL.y + 0.01, z], fingers: [side === 'left' ? -0.2 : 0.2, -0.1, 1], palm: [0, -1, 0] });

export const CLIMB_ACTS = [
  { name: 'step_up', group: G, seconds: 1.3, goes: [0.55, 0.4], blocks: [[0.7, 0.4, 0.5, 0, 0.2, 0.6, 'wood']],
    once: [[0, {}], [0.4, { hips: [0.03, 0.975, 0.07], pelvis: [12, 0, 0], back: [8, 0, 0], neck: [6, 0, 0], footR: [-0.12, 0.56, 0.36], soleR: [6, -8, 1], armL: [22, 6, 8], armR: [-22, 8, 8], elbowL: [35, 6], elbowR: [30, 6] }], [0.55, { footR: foot(-0.11, 0.5, 0.4), soleR: [0, -8, 1], hips: [0, 0.98, 0.17], pelvis: [18, 0, 0], back: [12, 0, 0] }], [0.8, { hips: [-0.035, 1.17, 0.4], pelvis: [16, 0, 0], back: [9, 0, 0], footL: [0.12, 0.2, 0.04], soleL: [-48, 8, 1], armL: [-14, 8, 8], armR: [20, 7, 8] }], [1.02, { hips: [-0.03, 1.36, 0.51], pelvis: [6, 0, 0], back: [4, 0, 0], footL: [0.12, 0.6, 0.36], soleL: [-14, 8, 1], armL: [2, 6, 8], armR: [6, 6, 8] }], [1.3, landed(0.55, 0.4)]] },
  { name: 'climb_table', group: G, seconds: 2.4, goes: [0.7, 0.76], table: 0.76, grips: { left: 'relaxed', right: 'relaxed' },
    // hands down on the top, a knee up, the other foot, and stand
    once: [[0, {}], [0.45, { hips: [0, 0.93, -0.02], pelvis: [34, 0, 0], back: [16, 0, 0], neck: [-14, 0, 0], ...touch('left', { at: [0.24, 0.775, 0.42], fingers: [-0.2, 0, 1], palm: [0, -1, 0] }), ...touch('right', { at: [-0.24, 0.775, 0.42], fingers: [0.2, 0, 1], palm: [0, -1, 0] }) }], [0.62, { hips: [0, 0.86, -0.02], footL: foot(0.13, 0.04), footR: foot(-0.13, 0.0) }],
      [0.95, { hips: [0.03, 1.17, 0.14], pelvis: [44, 0, 0], back: [18, 0, 0], footR: [-0.13, 0.86, 0.02], soleR: [-60, -6, 1], footL: [0.13, 0.36, 0.0], soleL: [-50, 6, 1] }], [1.2, { hips: [-0.03, 1.2, 0.3], pelvis: [48, 0, 0], back: [18, 0, 0], footR: [-0.14, 0.86, 0.12], soleR: [-88, -6, 1], footL: [0.15, 0.95, 0.12], soleL: [-20, 8, 1] }], [1.42, { hips: [-0.03, 1.21, 0.36], pelvis: [46, 0, 0], footL: foot(0.14, 0.56, 0.76), soleL: [0, 8, 1] }],
      [1.7, { hips: [0.05, 1.36, 0.48], pelvis: [42, 0, 0], back: [18, 0, 0], neck: [-12, 0, 0], ...FREE, armL: [38, 10, 8], armR: [40, 10, 8], elbowL: [30, 6], elbowR: [30, 6], footR: [-0.13, 0.93, 0.36], soleR: [-40, -8, 1] }], [1.95, { hips: [0.01, 1.6, 0.62], pelvis: [22, 0, 0], back: [10, 0, 0], neck: [-6, 0, 0], footR: foot(-0.13, 0.64, 0.76), soleR: [0, -8, 1], armL: [12, 8, 8], armR: [12, 8, 8] }], [2.4, landed(0.7, 0.76)]] },
  { name: 'drop_down', group: G, seconds: 1.35, goes: [0.55, -0.9], blocks: [[0.9, 0.9, 0.6, 0, -0.45, -0.17, 'wood']], stage: 0.9,
    // off an edge 0.9 m up: steps out, falls, and the knees take it
    once: [[0, {}], [0.3, { hips: [0, 0.8, 0.12], pelvis: [30, 0, 0], back: [14, 0, 0], neck: [6, 0, 0], armL: [-25, 14, 8], armR: [-25, 14, 8], elbowL: [30, 6], elbowR: [30, 6] }], [0.45, { hips: [0, 0.84, 0.33], pelvis: [18, 0, 0], footL: [0.12, 0.1, 0.2], soleL: [-30, 6, 1], footR: [-0.12, 0.1, 0.18], soleR: [-30, -6, 1], armL: [20, 28, 8], armR: [20, 28, 8] }], [0.62, { hips: [0, 0.35, 0.47], pelvis: [12, 0, 0], back: [8, 0, 0], footL: [0.13, -0.5, 0.5], soleL: [-22, 8, 1], footR: [-0.13, -0.52, 0.46], soleR: [-22, -8, 1], armL: [40, 38, 8], armR: [40, 38, 8] }],
      [0.7, { hips: [0, 0.03, 0.5], footL: foot(0.15, 0.57, -0.9), soleL: [0, 12, 1], footR: foot(-0.15, 0.53, -0.9), soleR: [0, -12, 1], armL: [36, 34, 8], armR: [36, 34, 8] }], [0.86, { hips: [0, -0.36, 0.42], pelvis: [44, 0, 0], back: [20, 0, 0], neck: [-24, 0, 0], armL: [44, 22, 8], armR: [44, 22, 8], elbowL: [40, 6], elbowR: [40, 6] }], [1.35, { ...landed(0.55, -0.9), footL: foot(0.15, 0.57, -0.9), footR: foot(-0.15, 0.53, -0.9), soleL: [0, 12, 1], soleR: [0, -12, 1] }]] },
  { name: 'climb_stairs', group: G, in: 0.4, out: 0.4, seconds: up.seconds, pace: up.pace, treads: treads(1), slope: 1, view: 1.35, blocks: flight(1), pose: {}, loop: up.loop },
  { name: 'descend_stairs', group: G, in: 0.4, out: 0.4, seconds: down.seconds, pace: down.pace, treads: treads(-1), slope: -1, view: 1.35, blocks: flight(-1), pose: {}, loop: down.loop },
  { name: 'ladder_up', group: G, in: 0.95, out: 0.95, via: lup.via, seconds: lup.seconds, pace: lup.pace, view: 1.2, rungs: RUNG, grips: { left: 'handle', right: 'handle' }, pose: {}, loop: lup.loop },
  { name: 'ladder_down', group: G, in: 0.95, out: 0.95, via: ldown.via, seconds: ldown.seconds, pace: ldown.pace, view: 1.2, rungs: RUNG, grips: { left: 'handle', right: 'handle' }, pose: {}, loop: ldown.loop },
  { name: 'climb_window', group: G, seconds: 3.4, goes: [0.85, 0], grips: { left: 'relaxed', right: 'relaxed' }, blocks: [[1.4, SILL.y, 0.16, 0, SILL.y / 2, SILL.z + 0.02, 'white'], [0.25, 2.3, 0.16, 0.58, 1.15, SILL.z + 0.02, 'white'], [0.25, 2.3, 0.16, -0.58, 1.15, SILL.z + 0.02, 'white'], [1.4, 0.35, 0.16, 0, 2.12, SILL.z + 0.02, 'white']],
    // hands on the sill, one leg over and astride it, duck under the sash, the other leg, and down
    once: [[0, {}], [0.5, { hips: [0, 0.93, 0.0], pelvis: [26, 0, 0], back: [14, 0, 0], neck: [-4, 0, 0], ...sill('left', 0.2), ...sill('right', -0.24) }], [0.75, { hips: [0.05, 0.96, 0.05], footR: [-0.26, 0.5, 0.2], soleR: [-10, -15, 1] }], [0.95, { hips: [0.05, 0.99, 0.1], pelvis: [14, 20, 12], back: [20, 0, 0], footR: [-0.27, 0.9, 0.36], soleR: [-4, -15, 1], footL: [0.12, 0.09, 0.03], soleL: [-14, 10, 1] }], [1.2, { hips: [0.02, 1.02, 0.26], pelvis: [22, 42, 6], back: [30, 0, 0], spine: [12, 0, 0], neck: [6, 0, 0], footR: [-0.2, 0.74, 0.74], soleR: [-14, -8, 1], footL: [0.14, 0.16, 0.05], soleL: [-46, 20, 1] }],
      [1.55, { hips: [0, 0.99, 0.4], pelvis: [30, 52, 4], back: [36, 0, 0], spine: [16, 0, 0], neck: [10, 0, 0], footR: [-0.12, 0.26, 0.76], soleR: [-24, 10, 1], footL: [0.18, 0.28, 0.06], soleL: [-46, 40, 1], ...sill('left', 0.24, SILL.z + 0.02), handR: null, palmR: palm([0, -1, 0.1], [1, 0, 0], 0), armR: [46, 20, 8], elbowR: [40, 6] }], [1.95, { hips: [-0.05, 0.98, 0.62], pelvis: [30, 40, -6], back: [32, 0, 0], footR: foot(-0.12, 0.8), soleR: [0, 0, 1], footL: [0.36, 0.86, 0.14], soleL: [-20, 50, 1], handL: null, palmL: palm([0, -1, 0.1], [-1, 0, 0], 0), armL: [40, 34, 8], elbowL: [40, 6] }], [2.3, { hips: [-0.08, 0.98, 0.76], pelvis: [22, 14, -8], back: [18, 0, 0], neck: [4, 0, 0], footL: [0.34, 0.93, 0.58], soleL: [-10, 30, 1], armL: [22, 30, 8], armR: [14, 28, 8] }],
      [2.75, { hips: [-0.03, 0.97, 0.83], pelvis: [12, 4, 0], back: [8, 0, 0], footL: [0.17, 0.3, 0.86], soleL: [-14, 14, 1], armL: [6, 12, 8], armR: [4, 12, 8] }], [3.0, { hips: [0.01, 0.97, 0.85], footL: foot(0.13, 0.87), soleL: [0, 11, 1] }], [3.4, landed(0.85, 0)]] },
  { name: 'ledge_shuffle', group: G, seconds: 1.5, in: 1, out: 0.9, pace: [0, 0], side: 0.2 / 1.5, grips: { left: 'flat', right: 'flat' }, blocks: [[3, 2.6, 0.1, 0, 1.3, -0.19, 'white'], [3, 0.1, 0.36, 0, -0.05, 0.04, 'white']],
    // his back flat to the wall, going to his left 0.2 m a cycle; he watches where he goes, then the drop
    pose: { pelvis: [-2, 0, 0], back: [-2, 0, 0], chest: [-4, 0, 0], clavL: [3, -3], clavR: [3, -3], neck: [2, 30, 0], head: [6, 24, 0], poleL: [0.1, -1, 0.25], poleR: [-0.1, -1, 0.25] },
    loop: [[0, slide(0.02, 0, 0)], [0.35, slide(-0.02, 0.06, -0.05, { footL: foot(0.25, 0.06, 0.025) })], [0.65, slide(0.03, 0.115, -0.087, { head: [10, 16, 0] })], [1.0, slide(0.06, 0.07, -0.03, { footR: foot(-0.17 - 0.02, 0.06, 0.025), head: [22, 2, 0], neck: [10, 8, 0] })], [1.3, slide(0.03, 0.027, 0.027)]] },
  { name: 'duck_under', group: G, seconds: 2, goes: [0.9, 0], blocks: [[1.8, 0.09, 0.09, 0, 1.12, 0.45, 'red'], [0.09, 1.2, 0.09, 0.85, 0.6, 0.45, 'wood'], [0.09, 1.2, 0.09, -0.85, 0.6, 0.45, 'wood']], grips: { left: 'relaxed', right: 'relaxed' },
    once: [[0, {}], [0.4, { hips: [0.02, 0.86, 0.04], pelvis: [32, 0, 0], back: [26, 0, 0], spine: [10, 0, 0], neck: [8, 0, 0], footR: foot(-0.13, 0.32, 0.03), soleR: [4, -8, 1], armL: [30, 8, 8], elbowL: [40, 6], armR: [38, 8, 8], elbowR: [40, 6] }], [0.75, { hips: [-0.01, 0.62, 0.24], pelvis: [48, 0, 0], back: [34, 0, 0], spine: [16, 0, 0], neck: [-8, 0, 0], head: [-6, 0, 0], footR: foot(-0.13, 0.42), soleR: [0, -8, 1], footL: [0.13, 0.13, 0.05], soleL: [-34, 8, 1], armR: [50, 8, 8] }],
      [1.05, { hips: [-0.03, 0.57, 0.5], pelvis: [48, 0, 0], back: [34, 0, 0], footL: foot(0.13, 0.5, 0.05), soleL: [-6, 8, 1], armL: [44, 8, 8], elbowL: [44, 6] }], [1.3, { hips: [0.01, 0.63, 0.76], pelvis: [44, 0, 0], back: [28, 0, 0], neck: [-16, 0, 0], footL: foot(0.13, 0.92), soleL: [0, 8, 1], footR: [-0.13, 0.14, 0.48], soleR: [-38, -8, 1] }], [1.6, { hips: [0.02, 0.86, 0.88], pelvis: [22, 0, 0], back: [14, 0, 0], neck: [-6, 0, 0], footR: foot(-0.13, 0.76, 0.04), soleR: [-4, -8, 1], armL: [10, 8, 8], armR: [16, 8, 8] }], [2, landed(0.9, 0)]] },
];
