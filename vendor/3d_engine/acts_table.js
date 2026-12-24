// At the table and at leisure, as acts (src/acts.js): withActs(lib, skeleton, TABLE_ACTS). `seated` sits down, stays, and
// gets up (seated_out); the eating, drinking and card acts start and end in that seat (0.46 m high, its front edge under
// the root), at a table 0.76 m high. Body space: +x his left, +y up, +z ahead (m).
import { LET_GO, foot, tool, touch } from './acts.js';
const palm = (f, p, w = 1) => [...f, ...p, w], G = 'Table and leisure';
const look = (down, side = 0) => ({ neck: [down * 0.5, side * 0.5, 0], head: [down * 0.6 + 1, side * 0.5, 0] });

/** Sitting: weight on the seat, back near upright, feet flat, hands on the thighs. */
export const SEAT = {
  hips: [0, 0.565, -0.09], pelvis: [-5, 0, 0], back: [5, 0, 0], spine: [3, 0, 0], chest: [1, 0, 0], neck: [0, 0, 0], head: [2, 0, 0],
  footL: foot(0.13, 0.36), footR: foot(-0.13, 0.33), soleL: [0, 10, 1], soleR: [0, -10, 1], legL: [80, 4, 8], legR: [80, 4, 8],
  handL: [0.15, 0.71, 0.24], handR: [-0.15, 0.71, 0.23], palmL: palm([-0.25, -0.15, 1], [0, -1, -0.15]), palmR: palm([0.25, -0.15, 1], [0, -1, -0.15]), poleL: [0.7, -0.5, -0.7], poleR: [-0.7, -0.5, -0.7],
};
const BACK = { pelvis: SEAT.pelvis, back: SEAT.back, spine: SEAT.spine, chest: SEAT.chest, neck: SEAT.neck, head: SEAT.head, hips: SEAT.hips, handL: SEAT.handL, handR: SEAT.handR, palmL: SEAT.palmL, palmR: SEAT.palmR, poleL: SEAT.poleL, poleR: SEAT.poleR };
const seated = { from: SEAT, group: G, seat: 0.46, table: 0.76, next: 'seated_loop' };
// the left hand resting at the table's edge; the right with something upright, and at the mouth with it tipped
const REST_L = { handL: [0.2, 0.82, 0.36], palmL: palm([-0.45, -0.05, 0.9], [0, -1, 0]) }, UP = palm([0.6, 0, 0.8], [0.8, 0, -0.6]), LIP = palm([0.95, 0.05, 0.1], [0.1, -0.2, -1]), TIP = palm([0.95, 0.05, 0.1], [0.1, -0.62, -0.78]);
const DRINK = { at: [-0.2, 0.86, 0.4], lift: [-0.17, 1.02, 0.35], lips: [-0.1, 1.17, 0.215] };

// the mouth of someone sitting up at the table; things go to it, and he leans a little to meet them
const MOUTH = [0, 1.21, 0.1];
const cup = (at, along = [0, 1, 0], face = [0.95, 0, -0.3], g = 'cup') => tool('right', g, { at, along, palm: face });
const sip = (g, reach, tip, dy = 0) => tool('right', g, { at: [0, MOUTH[1] + dy, MOUTH[2] + 0.03], reach, along: [0.12, 1 - tip, -0.25 - tip], palm: [0.6, 0.1 - tip * 0.6, -0.8] });
const dip = (at, along = [0.62, -0.6, 0.34], face = [0.2, -0.65, -0.7]) => tool('right', 'spoon', { at, reach: 0.13, along, palm: face });
// a cigar between two fingers, its mouth end at a point: the palm covers the mouth, or rests in front of the chest
const cigar = (side, at, along, fingers) => tool(side, 'cigar', { at, reach: 0.075, along, palm: fingers.map((x) => -x) });
// the right hand comes down across the left palm
const clap = (gap) => ({ ...touch('left', { at: [0.008 + gap * 0.35, 1.31, 0.36], fingers: [-0.12, 0.62, 0.78], palm: [-1, -0.08, -0.08] }), ...touch('right', { at: [0.002 - gap * 0.9, 1.315 + gap * 0.25, 0.365], fingers: [0.3, 0.82, 0.48], palm: [1, -0.1, -0.1] }) });
export const TABLE_ACTS = [
  { name: 'seated', group: G, seconds: 6, in: 1.35, out: 1.25, seat: 0.46, pose: SEAT, grips: { left: 'relaxed', right: 'relaxed' },
    via: { hips: [0, 0.74, -0.07], pelvis: [30, 0, 0], back: [12, 0, 0], neck: [-12, 0, 0], head: [-4, 0, 0], handL: [0.17, 0.78, 0.2], handR: [-0.17, 0.78, 0.2] },
    loop: [[0, {}], [1.6, { chest: [-0.8, 0, 0], clavL: [1.5, 0], clavR: [1.5, 0] }], [3, { ...look(2, 14) }], [4.4, { ...look(4, 8), chest: [-0.5, 2, 0] }]] },
  { name: 'eat_spoon', ...seated, seconds: 3.4, prop: 'plate', grips: { left: 'relaxed', right: 'spoon' }, held: { right: 'spoon' }, follow: { hands: ['right'], anchor: [0, 0.78, 0.43] },
    pose: { ...REST_L, pelvis: [2, 0, 0], back: [9, 0, 0], poleR: [-0.25, -1, 0.1], ...look(16) },
    loop: [[0, { ...dip([-0.02, 0.81, 0.42]) }], [0.45, { ...dip([0.03, 0.8, 0.45]) }], [0.8, { ...dip([0.02, 0.93, 0.4], [0.85, -0.1, 0.1], [0.1, -0.5, -0.85]) }], [1.25, { ...dip([0, 1.095, 0.27], [0.72, 0.42, -0.45], [0.35, -0.25, -0.9]), poleR: [-0.25, -1, 0.1], ...look(14), back: [14, 0, 0] }], [1.5, { ...dip([0, 1.107, 0.214], [0.72, 0.44, -0.5], [0.35, -0.22, -0.9]), ...look(8), back: [12, 0, 0] }], [1.85, { ...dip([-0.01, 1.07, 0.34], [0.78, 0.25, -0.35], [0.25, -0.35, -0.9]), ...look(9) }], [2.6, { ...dip([-0.02, 0.9, 0.41], [0.75, -0.35, 0.2]) }]] },
  { name: 'cut_food', ...seated, seconds: 1.1, prop: 'plate', grips: { left: 'knife', right: 'knife' }, held: { left: 'fork', right: 'table_knife' }, follow: { hands: ['left', 'right'], anchor: [0, 0.78, 0.43] },
    pose: { pelvis: [2, 0, 0], back: [10, 0, 0], ...look(22), ...tool('left', 'knife', { at: [0.045, 0.79, 0.45], reach: 0.155, along: [-0.42, -0.36, 0.8], palm: [-1, -0.15, 0] }), poleL: [0.7, -0.8, -0.4], poleR: [-0.7, -0.8, -0.4] },
    loop: [[0, { ...tool('right', 'knife', { at: [-0.02, 0.8, 0.4], reach: 0.17, along: [0.4, -0.22, 0.88], palm: [1, -0.2, 0] }) }], [0.5, { ...tool('right', 'knife', { at: [-0.008, 0.79, 0.495], reach: 0.17, along: [0.4, -0.18, 0.88], palm: [1, -0.2, 0] }), chest: [2, 1, 0] }]] },
  { name: 'drink', ...seated, seconds: 3.6, rest: [-0.13, 0.807, 0.43], grips: { left: 'relaxed', right: 'cup' }, held: { right: 'cup' },
    once: [[0, {}], [0.6, { ...REST_L, ...cup([-0.13, 0.807, 0.43]), back: [9, 0, 0], ...look(10) }], [1.0, { ...cup([-0.1, 1.0, 0.38], [0.02, 1, -0.05]), back: [6, 0, 0] }], [1.5, { ...sip('cup', 0.045, 0.1, -0.01), ...look(0), poleR: [-0.45, -1, 0] }], [2.0, { ...sip('cup', 0.045, 0.72, 0.045), ...look(-18), chest: [-2, 0, 0] }], [2.35, { ...sip('cup', 0.045, 0.15, -0.01), ...look(-2) }], [2.95, { ...cup([-0.13, 0.807, 0.43]), back: [9, 0, 0], ...look(8), chest: [1, 0, 0] }], [3.6, BACK]] },
  { name: 'toast', ...seated, seconds: 4.2, rest: [-0.13, 0.8, 0.43], grips: { left: 'relaxed', right: 'glass' }, held: { right: 'glass' },
    once: [[0, {}], [0.6, { ...REST_L, ...cup([-0.13, 0.8, 0.43], undefined, undefined, 'glass'), back: [9, 0, 0], ...look(8) }], [1.25, { ...cup([-0.1, 1.27, 0.5], [0.03, 1, 0.06], [0.95, 0, -0.3], 'glass'), back: [3, 0, 0], chest: [-3, 4, 0], ...look(-4) }], [1.9, { ...cup([-0.09, 1.29, 0.51], [0.03, 1, 0.08], [0.95, 0, -0.3], 'glass'), ...look(-5, 10) }], [2.45, { ...sip('glass', 0.09, 0.1, -0.01), poleR: [-0.45, -1, 0], back: [6, 0, 0], ...look(0) }], [2.9, { ...sip('glass', 0.09, 0.62, 0.045), ...look(-17) }], [3.55, { ...cup([-0.13, 0.8, 0.43], undefined, undefined, 'glass'), back: [9, 0, 0], ...look(6), chest: [1, 0, 0] }], [4.2, BACK]] },
  { name: 'deal_cards', ...seated, seconds: 3.15, via: { handL: [0.17, 0.88, 0.32], palmL: palm([-0.4, 0, 0.9], [-0.95, 0, -0.35]) }, grips: { left: 'cards', right: 'pinch' }, held: { left: 'card', right: 'card' },
    pose: { back: [9, 0, 0], ...look(12), handL: [0.18, 0.92, 0.29], palmL: palm([-0.35, 0.05, 0.95], [-0.3, 0.9, -0.2]) },
    // one to each player, left to right: off the pack, out low over the table, a flick, and back
    loop: [[0.2, 0.42, 12], [-0.04, 0.51, 0], [-0.3, 0.48, -12]].flatMap(([x, z, turn], i) => [[i * 1.05, { handR: [0.0, 0.985, 0.36], palmR: palm([0.85, -0.25, 0.35], [0.2, -0.9, -0.3]), chest: [0, 0, 0], ...look(14) }],
      [i * 1.05 + 0.34, { handR: [x * 0.8, 0.9, z - 0.05], palmR: palm([0.3 + x, -0.15, 1], [0.1, -1, -0.1]), chest: [3, turn, 0], ...look(8, turn * 1.6) }], [i * 1.05 + 0.48, { handR: [x, 0.875, z], palmR: palm([0.1 + x, 0.05, 1], [0, -1, 0.1]), chest: [4, turn * 1.2, 0], ...look(8, turn * 1.8) }]]) },
  { name: 'hold_cards', ...seated, seconds: 5, grips: { left: 'cards', right: 'relaxed' }, held: { left: 'cards' },
    pose: { back: [7, 0, 0], ...look(20, 6), handL: [0.09, 0.95, 0.3], palmL: palm([-0.55, 0.65, 0.4], [-0.35, 0.2, -0.95]), poleL: [0.7, -0.8, -0.2], handR: [-0.18, 0.82, 0.36], palmR: palm([0.45, -0.05, 0.9], [0, -1, 0]) },
    loop: [[0, {}], [1.6, { ...look(2, -14) }], [2.4, { ...look(3, -14) }], [3.2, { ...look(22, 6), handL: [0.09, 0.96, 0.29] }]] },
  { name: 'play_card', ...seated, seconds: 2.4, grips: { left: 'cards', right: 'pinch' }, held: { left: 'cards', right: 'card' },
    once: [[0, {}], [0.5, { back: [7, 0, 0], ...look(16, 8), handL: [0.12, 0.96, 0.3], palmL: palm([-0.55, 0.65, 0.4], [-0.35, 0.2, -0.95]), handR: [-0.03, 1.02, 0.31], palmR: palm([0.75, 0.1, 0.4], [0.3, -0.3, -0.9]) }], [0.85, { handR: [-0.05, 1.06, 0.33], ...look(12, 4) }], [1.25, { handR: [-0.08, 0.875, 0.52], palmR: palm([0.25, -0.2, 0.95], [0.1, -1, -0.15]), back: [14, 0, 0], ...look(14, -4) }], [1.6, { handR: [-0.1, 0.9, 0.48], back: [9, 0, 0] }], [2.4, BACK]] },
  { name: 'read_paper', ...seated, table: undefined, seconds: 6, grips: { left: 'page', right: 'page' }, held: { both: 'paper' },
    pose: { back: [4, 0, 0], ...look(14), handL: [0.23, 0.98, 0.31], palmL: palm([-0.15, 0.55, 0.8], [-0.95, 0.1, -0.2]), handR: [-0.23, 0.98, 0.31], palmR: palm([0.15, 0.55, 0.8], [0.95, 0.1, -0.2]), poleL: [0.6, -0.9, -0.3], poleR: [-0.6, -0.9, -0.3] },
    loop: [[0, { ...look(9, 8) }], [1.4, { ...look(13, -7) }], [2.8, { ...look(16, 7) }], [4.2, { ...look(20, -6), handL: [0.23, 0.99, 0.31], handR: [-0.23, 0.99, 0.31] }]] },
  { name: 'light_cigar', group: G, seconds: 4.4, grips: { left: 'cigar', right: 'pinch' }, held: { left: 'cigar', right: 'match' }, outfit: 'officer',
    once: [[0, LET_GO], [0.7, { ...cigar('left', [0.02, 1.3, 0.2], [-0.4, 0.2, -0.9], [-0.9, 0.45, 0.1]), ...tool('right', 'pinch', { at: [-0.08, 1.2, 0.3], along: [0.4, 0.8, 0], palm: [0.55, -0.25, -0.8] }), ...look(14) }], [0.95, { ...tool('right', 'pinch', { at: [-0.02, 1.25, 0.32], along: [0.4, 0.8, 0], palm: [0.55, -0.25, -0.8] }), ...look(16) }], [1.45, { ...cigar('left', [0.005, 1.625, 0.185], [-0.3, 0.12, -0.94], [-0.85, 0.5, -0.2]), poleL: [0.7, -0.8, 0.1], ...look(6) }], [1.9, { ...tool('right', 'pinch', { at: [0.03, 1.597, 0.297], reach: 0.06, along: [0.15, 0.95, -0.25], palm: [0.75, -0.1, -0.6] }), poleR: [-0.5, -1, 0.1], ...look(8) }], [2.7, { ...tool('right', 'pinch', { at: [0.033, 1.603, 0.297], reach: 0.06, along: [0.15, 0.95, -0.25], palm: [0.75, -0.1, -0.6] }), chest: [-2, 0, 0] }],
      [3.0, { ...tool('right', 'pinch', { at: [-0.17, 1.36, 0.37], along: [0.4, 0.75, 0], palm: [0.55, -0.25, -0.8] }), ...look(0) }], [3.12, { ...tool('right', 'pinch', { at: [-0.21, 1.34, 0.36], along: [0.6, 0.6, 0], palm: [0.5, -0.35, -0.8] }) }], [3.55, { ...cigar('left', [0.09, 1.36, 0.28], [-0.35, 0.25, -0.9], [-0.8, 0.55, 0.15]), ...look(-8), chest: [-3, 0, 0], handR: null, palmR: palm([0, -1, 0.1], [1, 0, 0], 0) }], [4.4, LET_GO]] },
  { name: 'smoke_cigar', group: G, seconds: 6.5, grips: { left: 'relaxed', right: 'cigar' }, held: { right: 'cigar' }, outfit: 'officer',
    pose: { hips: [-0.055, 0.99, 0], pelvis: [0, 4, -5], back: [0, -1, 4], chest: [-2, -1, 1], footL: foot(0.15, 0.08), footR: foot(-0.11, -0.03), handL: [0.07, 1.05, -0.17], palmL: palm([-0.8, -0.3, -0.2], [0, 0, -1]), poleL: [0.9, -0.1, -0.6], poleR: [-0.7, -0.9, 0] },
    loop: [[0, { ...cigar('right', [-0.08, 1.24, 0.24], [0.45, 0.15, -0.88], [0.75, 0.55, 0.25]) }], [1.6, { ...cigar('right', [-0.08, 1.24, 0.24], [0.45, 0.15, -0.88], [0.75, 0.55, 0.25]), ...look(2, 14) }], [2.5, { ...cigar('right', [-0.005, 1.665, 0.165], [0.3, 0.12, -0.94], [0.85, 0.5, -0.2]), ...look(2) }], [3.3, { ...cigar('right', [-0.005, 1.665, 0.165], [0.3, 0.12, -0.94], [0.85, 0.5, -0.2]), chest: [-3, -1, 1], clavL: [2, 0], clavR: [2, 0], ...look(1) }], [4.1, { ...cigar('right', [-0.08, 1.24, 0.24], [0.45, 0.15, -0.88], [0.75, 0.55, 0.25]), ...look(-10, 6) }], [5, { ...cigar('right', [-0.08, 1.24, 0.24], [0.45, 0.15, -0.88], [0.75, 0.55, 0.25]), ...look(-7, 8) }]] },
  { name: 'lean_rail', group: G, seconds: 7, in: 1.1, out: 1, grips: { left: 'relaxed', right: 'relaxed' }, outfit: 'officer', blocks: [[1.6, 0.06, 0.1, 0, 0.99, 0.46, 'white'], [1.6, 0.9, 0.05, 0, 0.45, 0.46, 'white']], follow: { hands: ['left', 'right'], anchor: [0, 1.02, 0.46] },
    // his forearms along the rail, hands loose together beyond it, one boot crossed behind: he looks the street over and shifts his weight
    pose: { hips: [0.03, 0.95, -0.1], pelvis: [26, 0, 3], back: [14, 0, -2], spine: [6, 0, 0], chest: [2, 0, -1], neck: [-18, 0, 0], head: [-14, 0, 0], footL: foot(0.12, -0.14), footR: [-0.02, 0.165, -0.42], soleR: [-46, -6, 1], handL: [0.055, 1.075, 0.6], handR: [-0.045, 1.09, 0.61], palmL: palm([-0.75, -0.1, 0.6], [0, -1, 0]), palmR: palm([0.75, -0.1, 0.6], [0, -1, 0]), poleL: [0.7, -1, 0.1], poleR: [-0.7, -1, 0.1] },
    loop: [[0, {}], [1.8, { neck: [-17, 20, 0], head: [-12, 18, 0], chest: [2, 5, -1] }], [3.4, { neck: [-17, 20, 0], head: [-9, 18, 0], chest: [0, 5, -1] }], [4.0, { hips: [0.0, 0.955, -0.1] }], [5.4, { neck: [-17, -18, 0], head: [-12, -16, 0], chest: [2, -5, 0], hips: [-0.02, 0.95, -0.1], pelvis: [26, 0, -3] }]] },
  { name: 'laugh', group: G, seconds: 2.4, in: 0.45, still: true, grips: { left: 'relaxed', right: 'relaxed' },
    // head back and shaking, then doubled over it, a hand on his belly
    pose: { ...touch('right', { at: [-0.03, 1.13, 0.15], fingers: [0.95, -0.1, 0.1], palm: [0.05, 0, -1] }), poleR: [-0.9, -0.3, -0.1] },
    loop: [0, 1, 2, 3, 4, 5, 6, 7].map((i) => { const lean = [0, 0, 0.1, 0.45, 0.9, 1, 0.75, 0.3][i], up = i % 2; return [i * 0.3, { chest: [-8 + lean * 20 + up * 4, 0, 0], back: [lean * 16, 0, 0], pelvis: [lean * 9, 0, 0], hips: [0, 0.995 - lean * 0.03 - up * 0.018, -lean * 0.03], neck: [-8 + lean * 15, up * 5, 2], head: [-9 + lean * 17, up * 5, 3], clavL: [up * 10, 0], clavR: [up * 10, 0], ...touch('right', { at: [-0.03, 1.13 - lean * 0.05, 0.15 + lean * 0.06], fingers: [0.95, -0.1, 0.1], palm: [0.05, -0.2 * lean, -1] }) }]; }) },
  { name: 'applaud', group: G, seconds: 0.55, in: 0.5, grips: { left: 'flat', right: 'flat' },
    pose: { chest: [-2, 0, 0], poleL: [0.7, -0.8, -0.3], poleR: [-0.7, -0.8, -0.3] },
    loop: [[0, { ...clap(0.24), chest: [-3, 0, 0] }], [0.17, { ...clap(0), chest: [-1, 1, 0] }], [0.29, clap(0)]] },
];
