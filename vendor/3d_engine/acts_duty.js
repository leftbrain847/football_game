// Soldiers and office work, as acts (src/acts.js): withActs(lib, skeleton, DUTY_ACTS). Desk acts start and end in the seat
// of src/acts_table.js. The rifle stands 1.1 m long: `rifle_shoulder` carries it on the left shoulder, `present_arms` holds
// it upright in front. Body space: +x his left, +y up, +z ahead (m).
import { LET_GO, ACT_STAND, foot, tool, touch } from './acts.js';
import { SEAT } from './acts_table.js';
const palm = (f, p, w = 1) => [...f, ...p, w], G = 'Military and office';
const look = (down, side = 0) => ({ neck: [down * 0.5, side * 0.5, 0], head: [down * 0.6 + 1, side * 0.5, 0] });
const HEELS = { footL: foot(0.055, 0.0), footR: foot(-0.055, 0.0), soleL: [0, 22, 1], soleR: [0, -22, 1], hips: [0, 1.004, 0.005] };
/** At attention: heels together, chest up, chin level, thumbs on the trouser seams. */
export const ATTENTION = { ...HEELS, pelvis: [1, 0, 0], back: [-2, 0, 0], chest: [-5, 0, 0], neck: [3, 0, 0], head: [2, 0, 0], clavL: [-1, -6], clavR: [-1, -6], handL: [0.24, 0.93, 0.0], handR: [-0.24, 0.93, 0.0], palmL: palm([0, -1, 0.05], [-1, 0, 0]), palmR: palm([0, -1, 0.05], [1, 0, 0]), poleL: [0.6, 0, -1], poleR: [-0.6, 0, -1] };
const SEAT_BACK = { ...SEAT }; delete SEAT_BACK.legL; delete SEAT_BACK.legR;
const desk = { from: SEAT, group: G, seat: 0.46, table: 0.76, next: 'seated_loop', outfit: 'officer' };
const REST_L = { handL: [0.16, 0.81, 0.38], palmL: palm([-0.5, -0.05, 0.85], [0, -1, 0]) };

const pen = (x, y = 0.773, z = 0.4) => tool('right', 'pen', { at: [x, y, z], reach: -0.06, along: [-0.4, 0.75, -0.5], palm: [0.55, -0.75, -0.2] });
/** One hand in the other in the small of the back. */
const BACK_HANDS = { handL: [0.045, 0.98, -0.165], handR: [-0.045, 1.0, -0.18], palmL: palm([-0.8, -0.6, 0], [0, 0, -1]), palmR: palm([0.8, -0.6, 0], [0, 0, -1]), poleL: [0.9, -0.1, -0.5], poleR: [-0.9, -0.1, -0.5] };
const stamp = (x, y, z) => tool('right', 'handle', { at: [x, y, z], reach: -0.058, along: [0, 1, 0], palm: [0.9, 0, -0.35] });
/** A gavel held across him, palm down as it lands, so the forearm stays behind the hand. up: 0 on the block, 1 raised. */
const gavel = (at, up = 0) => tool('right', 'handle', { at, reach: 0.19, along: [0.9 - 0.35 * up, -0.03 + 0.83 * up, 0.42 - 0.52 * up], palm: [0.1 + 0.5 * up, -1 + 0.67 * up, 0.67 * up] });
const arms = (dy = 0) => ({ ...tool('left', 'fore', { at: [0, 1.38 + dy, 0.27], along: [0, 1, 0], palm: [-0.8, 0, -0.6] }), ...tool('right', 'rifle', { at: [0, 1.06 + dy, 0.27], along: [0, 1, 0], palm: [0.95, 0, -0.15] }) });
const slope = (dy = 0) => tool('left', 'fore', { at: [0.165, 1.03 + dy, 0.23], along: [-0.03, 0.88, -0.47], palm: [-0.9, 0.1, 0.1] });
const frisk = (y, x, z = 0.5, tip = 0.1) => ({ ...touch('left', { at: [x, y, z], fingers: [-0.1, tip, 1], palm: [-1, 0, 0] }), ...touch('right', { at: [-x, y, z], fingers: [0.1, tip, 1], palm: [1, 0, 0] }) });
const key = (turn, z = 0.535) => tool('right', 'page', { at: [-0.1, 1.05, z], reach: 0.085, along: [0.02, 0, 1], palm: [Math.cos(turn), -Math.sin(turn), 0] });
const lapels = (x, y, z = 0.4) => ({ ...touch('left', { at: [x, y, z], fingers: [-0.45, 0.25, 0.85], palm: [-0.55, -0.75, 0.1] }), ...touch('right', { at: [-x, y, z], fingers: [0.45, 0.25, 0.85], palm: [0.55, -0.75, 0.1] }) });
/** Where he pats: height, half the width there, his own hip height and bend. */
const PATS = [[1.34, 0.185, 0.965, 9], [1.14, 0.17, 0.95, 13], [0.98, 0.195, 0.88, 19], [0.76, 0.21, 0.67, 36], [0.52, 0.2, 0.52, 46]];
export const DUTY_ACTS = [
  { name: 'attention', group: G, seconds: 4, in: 0.45, out: 0.6, pose: ATTENTION, grips: { left: 'fist', right: 'fist' }, loop: [[0, {}], [2, { chest: [-6, 0, 0] }]] },
  { name: 'salute_hold', group: G, seconds: 3, in: 0.55, out: 0.55, grips: { left: 'fist', right: 'salute' }, from: ATTENTION, to: ATTENTION, next: 'attention_loop',
    via: { handR: [-0.29, 1.27, 0.3], palmR: palm([0.4, 0.15, 0.9], [0.7, -0.7, -0.15]), poleR: [-1, -0.4, -0.2] },
    pose: { ...ATTENTION, handR: [-0.25, 1.725, 0.11], palmR: palm([0.9, 0.32, 0.0], [0.25, -0.75, 0.6]), poleR: [-1, -0.15, 0.1] }, loop: [[0, {}], [1.5, { chest: [-5.6, 0, 0] }]] },
  { name: 'at_ease', group: G, seconds: 7, in: 0.6, out: 0.6, grips: { left: 'relaxed', right: 'relaxed' },
    pose: { footL: foot(0.2, 0), footR: foot(-0.2, 0), hips: [0, 0.98, 0], chest: [-5, 0, 0], neck: [3, 0, 0], clavL: [0, -9], clavR: [0, -9], ...touch('left', { at: [0.0, 0.97, -0.165], fingers: [-0.75, -0.65, 0], palm: [0, 0.05, -1] }), ...touch('right', { at: [0.0, 0.98, -0.205], fingers: [0.8, -0.6, 0], palm: [0, 0.05, -1] }), poleL: [0.95, -0.1, -0.5], poleR: [-0.95, -0.1, -0.5] },
    loop: [[0, {}], [2, { ...look(1, 24) }], [3.3, { ...look(1, 24), chest: [-6, 0, 0] }], [5.2, { ...look(1, -22) }]] },
  { name: 'rifle_shoulder', group: G, seconds: 4, carry: true, outfit: 'field', held: { left: 'rifle_up' }, grips: { left: 'fore', right: 'fist' },
    pose: { ...ATTENTION, ...slope(), poleL: [0.5, -0.6, -0.8] }, loop: [[0, {}], [2, { chest: [-6, 0, 0], ...slope(0.005) }]] },
  { name: 'present_arms', group: G, seconds: 4, in: 0.8, out: 0.8, outfit: 'field', held: { both: 'rifle' }, grips: { left: 'fore', right: 'rifle' }, from: ATTENTION, to: ATTENTION, next: 'attention_loop',
    pose: { ...ATTENTION, ...arms(), poleL: [0.8, -0.6, -0.1], poleR: [-0.8, -0.5, -0.4] }, loop: [[0, {}], [2, { chest: [-6, 0, 0], ...arms(0.003) }]] },
  { name: 'inspect', group: G, seconds: 5.6, outfit: 'officer', prop: 'post', view: 1.75, grips: { left: 'relaxed', right: 'relaxed' },
    // he sets a man's collar straight with both hands, stands back with them behind him, looks him down to his boots and up again, and nods
    pose: { footL: foot(0.13, 0.06), footR: foot(-0.13, -0.05), poleL: [0.8, -0.7, -0.2], poleR: [-0.8, -0.7, -0.2] },
    loop: [[0, { ...lapels(0.075, 1.5, 0.43), pelvis: [6, 0, 0], ...look(5) }], [0.35, { ...lapels(0.105, 1.47, 0.43), pelvis: [6, 0, 0], ...look(8) }], [0.7, { ...lapels(0.075, 1.5, 0.43), pelvis: [6, 0, 0], ...look(8, 4) }], [1.1, { ...lapels(0.12, 1.36, 0.43), pelvis: [6, 0, 0], ...look(14) }],
      [1.65, { handL: [0.36, 1.05, 0.08], handR: [-0.36, 1.05, 0.08], palmL: palm([0.1, -0.6, 0.6], [-1, 0, 0]), palmR: palm([-0.1, -0.6, 0.6], [1, 0, 0]), pelvis: [0, 0, 0], ...look(6), poleL: [0.9, 0, -0.7], poleR: [-0.9, 0, -0.7] }], [2.2, { ...BACK_HANDS, pelvis: [-2, 0, 0], chest: [-3, 0, 0], ...look(8) }],
      [2.9, { ...BACK_HANDS, handL: [0.045, 1.02, -0.145], handR: [-0.045, 1.04, -0.16], pelvis: [9, 0, 0], back: [4, 0, 0], ...look(34) }], [3.5, { ...BACK_HANDS, handL: [0.045, 1.02, -0.145], handR: [-0.045, 1.04, -0.16], pelvis: [9, 4, 0], back: [4, 0, 0], ...look(30, 12) }], [4.1, { ...BACK_HANDS, pelvis: [-2, 0, 0], chest: [-4, 0, 0], ...look(-3) }], [4.4, { ...BACK_HANDS, pelvis: [-2, 0, 0], chest: [-3, 0, 0], ...look(13) }], [4.65, { ...BACK_HANDS, chest: [-3, 0, 0], ...look(-1) }], [5.1, { handL: [0.36, 1.08, 0.1], handR: [-0.36, 1.08, 0.1], palmL: palm([0.1, -0.4, 0.8], [-1, 0, 0]), palmR: palm([-0.1, -0.4, 0.8], [1, 0, 0]), ...look(3), poleL: [0.9, 0, -0.7], poleR: [-0.9, 0, -0.7] }]] },
  { name: 'about_turn', group: G, seconds: 1.6, outfit: 'field', grips: { left: 'fist', right: 'fist' }, turns: 180, from: ATTENTION, next: 'attention_loop', events: { turned: 0.7 },
    // right foot back, round on both feet to his right through half a circle, then the left closes to it. The game turns
    // the root by 180 degrees at the clip's end (it ends facing -z)
    once: [[0, {}], [0.35, { footR: foot(-0.06, -0.2, 0), soleR: [0, -30, 1], hips: [0, 0.985, -0.05], ...pivot(0.03, -0.05) }], ...[0.25, 0.5, 0.75, 1].map((k, i) => [0.35 + 0.18 * (i + 1), { pelvis: [1, -180 * k, 0], hips: [0, 0.988 + k * 0.01, -0.05 - k * 0.07], footR: foot(-0.06 + k * 0.03, -0.2), soleR: [0, -30 - 172 * k, 1], footL: foot(0.055 - k * 0.02, 0.0, 0.02 * Math.sin(k * Math.PI)), soleL: [-8 * Math.sin(k * Math.PI), 22 - 180 * k, 1], ...pivot(k, -0.05 - k * 0.07) }]),
      [1.3, { pelvis: [1, -180, 0], footL: foot(0.0, -0.1, 0.05), soleL: [0, -158, 1], footR: foot(-0.01, -0.2), soleR: [0, -202, 1], hips: [0, 1.0, -0.17], ...pivot(1, -0.17) }], [1.6, { pelvis: [1, -180, 0], hips: [-0.01, 1.004, -0.205], footL: foot(-0.12, -0.2), soleL: [0, -158, 1], footR: foot(-0.01, -0.2), soleR: [0, -202, 1], ...pivot(1, -0.205) }]] },
  { name: 'write', ...desk, seconds: 2.7, prop: 'papers', grips: { left: 'relaxed', right: 'pen' }, held: { right: 'pen' }, follow: { hands: ['right'], anchor: [-0.02, 0.77, 0.42] },
    pose: { ...touch('left', { at: [0.13, 0.8, 0.42], fingers: [-0.75, -0.05, 0.7], palm: [0, -1, 0] }), pelvis: [3, 0, 0], back: [11, 0, 0], ...look(26, 4) },
    loop: [...Array(9)].map((_, i) => [i * 0.25, { ...pen(-0.13 + i * 0.013, 0.773 + (i % 2) * 0.004, 0.42 + (i % 2) * 0.01), head: [17 + (i % 3) * 0.5, 2 + i * 0.3, 0] }]).concat([[2.45, { ...pen(-0.09, 0.79, 0.41) }]]) },
  { name: 'stamp_papers', ...desk, seconds: 1.5, prop: 'papers', grips: { left: 'relaxed', right: 'handle' }, held: { right: 'stamp' }, follow: { hands: ['right'], anchor: [-0.08, 0.77, 0.44] },
    pose: { ...touch('left', { at: [0.13, 0.8, 0.42], fingers: [-0.5, -0.05, 0.85], palm: [0, -1, 0] }), back: [9, 0, 0], ...look(20, -4) },
    loop: [[0, { ...stamp(-0.25, 0.79, 0.44) }], [0.38, { ...stamp(-0.15, 1.0, 0.41), chest: [-3, -4, 0], back: [5, 0, 0] }], [0.5, { ...stamp(-0.08, 0.774, 0.44), chest: [6, 0, 0] }], [0.68, { ...stamp(-0.08, 0.774, 0.44), chest: [6, 0, 0] }], [1.0, { ...stamp(-0.16, 0.9, 0.43) }], [1.25, { ...stamp(-0.25, 0.785, 0.44) }]] },
  { name: 'telegraph_key', ...desk, seconds: 1.8, prop: 'key_set', grips: { left: 'relaxed', right: 'pinch' }, follow: { hands: ['right'], anchor: [-0.1, 0.8, 0.45] },
    pose: { ...REST_L, back: [8, 0, 0], ...look(16, -6) },
    loop: (() => { const down = { handR: [-0.13, 0.836, 0.37], palmR: palm([0.25, -0.3, 0.92], [0.15, -0.95, -0.3]) }, up = { handR: [-0.13, 0.85, 0.368], palmR: palm([0.25, -0.16, 0.95], [0.12, -0.98, -0.18]) }, o = []; // dot dash dot dot, dash dot
      let t = 0; for (const [d, gap] of [[0.09, 0.1], [0.26, 0.1], [0.09, 0.1], [0.09, 0.26], [0.26, 0.1], [0.09, 0.26]]) { o.push([t, up], [t + 0.04, down], [t + 0.04 + d, down]); t += 0.04 + d + gap; } return o; })() },
  { name: 'telephone', group: G, seconds: 6, in: 0.95, out: 0.85, outfit: 'officer', via: { handR: [-0.27, 1.36, 0.27], palmR: palm([0.25, 0.75, 0.6], [0.75, -0.2, 0.3]), handL: [0.16, 1.3, 0.3] }, grips: { left: 'handle', right: 'handle' }, held: { left: 'phone', right: 'receiver' },
    pose: { footL: foot(0.14, 0.05), footR: foot(-0.12, -0.03), ...tool('left', 'handle', { at: [0.01, 1.61, 0.23], reach: 0.12, along: [0, 1, -0.08], palm: [-0.8, 0, -0.6] }), poleL: [0.7, -1, 0], ...tool('right', 'handle', { at: [-0.1, 1.7, 0.045], reach: 0.09, along: [0.9, 0.12, -0.42], palm: [0.42, 0.48, 0.64] }), poleR: [-0.7, -0.9, 0.3], neck: [4, 0, 3], head: [4, 0, 5] },
    // he listens, nods twice, says his piece leaning to the mouthpiece, and shifts his weight
    loop: [[0, {}], [0.9, { head: [6, -4, 6] }], [1.3, { neck: [9, 0, 3], head: [12, 0, 5] }], [1.6, {}], [1.9, { neck: [9, 0, 3], head: [12, 0, 5] }], [2.3, { hips: [0.02, 0.994, 0] }],
      [3.0, { hips: [0.05, 0.99, 0], pelvis: [2, 5, 4], back: [4, 2, -3], neck: [5, 6, 3], head: [5, 7, 4] }], [3.7, { hips: [0.055, 0.988, 0.01], pelvis: [4, 7, 4], back: [6, 3, -3], neck: [7, 6, 3], head: [9, 7, 4] }], [4.6, { hips: [0.05, 0.99, 0], pelvis: [1, 3, 4], back: [2, 0, -3], neck: [2, -4, 3], head: [2, -8, 6] }], [5.4, { hips: [0.01, 0.995, 0] }]] },
  { name: 'bang_gavel', ...desk, seconds: 2.6, prop: 'block', grips: { left: 'fist', right: 'handle' }, held: { right: 'gavel' }, roll: { right: 90 }, rest: [-0.271, 0.841, 0.42], lies: [0.9, -0.03, 0.42],
    // it stands on its block: he takes it, two blows with the back behind them, and leaves it there
    once: [[0, {}], [0.42, { ...REST_L, ...gavel([-0.1, 0.835, 0.5]), chest: [3, 0, 0], ...look(8, -4) }], [0.86, { back: [2, 0, 0], ...gavel([-0.12, 1.36, 0.34], 1), chest: [-7, -10, 0], ...look(0, 4) }], [1.02, { ...gavel([-0.1, 0.835, 0.5]), back: [7, 0, 0], chest: [8, 4, 0], ...look(4) }], [1.08, { ...gavel([-0.1, 0.87, 0.49], 0.1), chest: [9, 4, 0] }], [1.28, { ...gavel([-0.12, 1.12, 0.42], 0.6), back: [4, 0, 0], chest: [-2, -5, 0] }], [1.42, { ...gavel([-0.1, 0.835, 0.5]), back: [7, 0, 0], chest: [8, 3, 0] }], [1.8, { ...gavel([-0.1, 0.835, 0.5]), back: [5, 0, 0], chest: [3, 0, 0], ...look(-2) }], [2.6, SEAT_BACK]], events: { bang: 0.392, bang2: 0.546 } },
  { name: 'search_man', group: G, seconds: 4.7, in: 0.7, outfit: 'field', prop: 'post', view: 0.85, grips: { left: 'flat', right: 'flat' }, follow: { hands: ['left', 'right'], anchor: [0, 1.2, 0.56] },
    // from behind a man with his arms held out, feet 0.6 m ahead: ribs, waist, hips, thighs, shins; two pats to each, both sides at once
    pose: { footL: foot(0.19, 0.06), footR: foot(-0.19, -0.1), poleL: [0.9, -0.5, -0.4], poleR: [-0.9, -0.5, -0.4] },
    loop: PATS.flatMap(([y, x, hy, bend], k) => { const t = k * 0.76, o = { hips: [0.05, hy, -0.06 - (0.98 - hy) * 0.12], pelvis: [bend, 0, 0], back: [bend * 0.3, 0, 0], ...look(10 - bend * 0.1, 30) }; return [[t, { ...o, ...frisk(y, x, 0.57) }], [t + 0.17, { ...o, ...frisk(y - 0.03, x + 0.055, 0.55) }], [t + 0.34, { ...o, ...frisk(y - 0.09, x, 0.57) }], [t + 0.52, { ...o, ...frisk(y - 0.12, x + 0.05, 0.54) }]]; }) },
  { name: 'be_searched', group: G, seconds: 4.7, in: 0.6, out: 0.7, outfit: 'prisoner', grips: { left: 'open', right: 'open' },
    // arms held out from the shoulders, feet apart, looking at nothing; the pats rock him a little
    pose: { footL: foot(0.19, 0), footR: foot(-0.19, 0), handL: [0.66, 1.47, 0.06], handR: [-0.66, 1.47, 0.06], palmL: palm([0.98, 0.05, 0.15], [0, -1, 0]), palmR: palm([-0.98, 0.05, 0.15], [0, -1, 0]), poleL: [0, -0.7, -0.8], poleR: [0, -0.7, -0.8], ...look(6, 6) },
    loop: [[0, {}], ...PATS.flatMap((_, k) => [[k * 0.76 + 0.05, { hips: [0.006 * (k % 2 ? -1 : 1), 0.985, 0.012] }], [k * 0.76 + 0.3, { hips: [0, 0.985, 0], handL: [0.655, 1.45, 0.07], handR: [-0.655, 1.455, 0.07] }]]), [4.1, { ...look(10, -12) }]] },
  { name: 'unlock_cell', group: G, seconds: 3.2, outfit: 'field', grips: { left: 'rail', right: 'page' }, held: { right: 'key' }, blocks: [...[0.25, 0.1, -0.25, -0.4].map((x) => [0.022, 2, 0.022, x, 1, 0.56, 'iron']), [0.16, 0.22, 0.05, -0.1, 1.05, 0.56, 'iron']], events: { click: 0.5 },
    once: [[0, {}], [0.6, { pelvis: [8, 0, 0], back: [5, 0, 0], ...look(18, -6), ...tool('left', 'rail', { at: [0.25, 1.28, 0.56], along: [0, 1, 0], palm: [-0.5, 0, 0.85] }), ...key(0, 0.5) }], [0.95, { ...key(0, 0.565) }], [1.2, { ...key(0.5, 0.565), chest: [0, -3, 0] }], [1.45, { ...key(1.6, 0.565), chest: [0, 2, -2], ...look(20, -8) }], [1.7, { ...key(1.6, 0.565) }], [2.0, { ...key(1.4, 0.48), ...look(8) }], [2.5, { ...tool('left', 'rail', { at: [0.25, 1.28, 0.5], along: [0, 1, 0], palm: [-0.5, 0, 0.85] }), hips: [0, 0.99, -0.04], ...look(0), handR: null, palmR: palm([0, -1, 0.1], [1, 0, 0], 0) }], [3.2, LET_GO]] },
];
/** The arms kept to the sides of a body turned by k half circles to his right, standing at z. */
function pivot(k, z = -0.12) { const a = -Math.PI * k, c = Math.cos(a), s = Math.sin(a), at = (x) => [c * x, 0.93, z - s * x]; return { handL: at(0.24), handR: at(-0.24), palmL: palm([0, -1, 0], [-c, 0, s]), palmR: palm([0, -1, 0], [c, 0, -s]), poleL: [0.6 * c - s, 0, -0.6 * s - c], poleR: [-0.6 * c - s, 0, 0.6 * s - c] }; }
void ACT_STAND;
