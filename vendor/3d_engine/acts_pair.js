// Two people doing one thing: shaking hands, one handing the other an envelope, one helping a hurt man along, a guard
// walking a prisoner. Each has two parts (a and b) made to meet; pairAt says where the second person's root goes.
//
//   const p = pairAt('handshake', { x, z, heading })       // { a: { action, x, z, heading }, b: { ... } }
//   setAction(mA, p.a.action, { heading: p.a.heading }); setAction(mB, p.b.action, { heading: p.b.heading })   // on the same frame
//   setAction(m, 'help_along', { speed: 0.6, phase: 0 })   // the walking pairs: both at one speed and phase
//
// Body space: +x his left, +y up, +z ahead (m).
import { LET_GO, foot, tool, touch } from './acts.js';
import { placeOn } from './takedowns.js';
const G = 'Two people';
const look = (down, side = 0) => ({ neck: [down * 0.5, side * 0.5, 0], head: [down * 0.6 + 1, side * 0.5, 0] });

export const PAIR = {
  /** How far apart they stand (m): shaking hands, handing over. */
  shake: 0.96, give: 1.04,
  /** Where the hands meet: how high, and the shake's rise and fall (m). */
  meet: 1.06, pump: 0.045,
  /** The envelope's length; each holds it this far in from his end (m). */
  envelope: 0.22, hold: 0.02,
};

/** The pairs: each one's part, and b's root in a's body space. `walk`: actions to give one speed (m/s) and one phase. */
export const ACT_PAIRS = {
  handshake: { a: 'handshake', b: 'handshake', align: { x: 0, z: PAIR.shake, yaw: Math.PI } },
  hand_over: { a: 'hand_over', b: 'hand_take', align: { x: 0, z: PAIR.give, yaw: Math.PI } },
  help_along: { a: 'help_along', b: 'helped_along', align: { x: -0.37, z: 0.03, yaw: 0 }, walk: 0.6 },
  escort: { a: 'escort', b: 'escorted', align: { x: -0.46, z: 0.32, yaw: 0 }, walk: 1 },
};
/** Both people of a pair, placed by the first one ({ x, z, heading }). */
export function pairAt(kind, a) {
  const p = ACT_PAIRS[kind]; if (!p) throw new Error(`no pair "${kind}"`);
  return { a: { action: p.a, x: a.x, z: a.z, heading: a.heading ?? 0 }, b: { action: p.b, ...placeOn(p.align, a) }, walk: p.walk ?? 0 };
}

const P = PAIR, clasp = (dy = 0, z = P.shake / 2) => touch('right', { at: [-0.012, P.meet + dy, z], fingers: [0.22, -0.06, 1], palm: [1, 0.05, -0.16] });
const lean = (k) => ({ pelvis: [7 * k, 8 * k, 0], back: [4 * k, 2 * k, 0], chest: [0, 6 * k, 0], hips: [-0.01 * k, 0.99, 0.05 * k] });
const pump = [0, 1, 2, 3, 4, 5].map((k) => [1.0 + k * 0.17, { ...clasp(k % 2 ? P.pump : -P.pump * (k ? 0.6 : 0)), ...(k === 3 ? { head: [7, -5, 0] } : {}) }]);
// the envelope lies along the line between them: each holds his own end
const end = P.give / 2 - P.envelope / 2 + P.hold, letter = (at, along = [0, 0.1, 1], face = [0.55, -0.85, 0]) => tool('right', 'page', { at, along, palm: face });

export const PAIR_ACTS = [
  // half a step in, the hands meet, three small shakes with the eyes on each other, and let go: both play the same clip
  { name: 'handshake', group: G, seconds: 2.7, grips: { left: 'relaxed', right: 'cup' }, events: { clasp: 0.36 },
    once: [[0, {}], [0.45, { handR: [-0.2, 1.0, 0.24], palmR: [0.1, 0.1, 1, 1, 0, 0, 1], footR: [-0.13, 0.12, 0.08], soleR: [-8, -10, 1], ...lean(0.4), ...look(3) }],
      [0.95, { ...clasp(0), footR: foot(-0.13, 0.17), soleR: [0, -9, 1], ...lean(1), ...look(2) }], ...pump,
      [2.1, { handR: [-0.17, 1.02, 0.3], palmR: [0.1, 0, 1, 1, 0, 0, 1], ...lean(0.4), ...look(2) }], [2.35, { footR: [-0.13, 0.11, 0.06], soleR: [-10, -10, 1] }], [2.7, LET_GO]] },
  // from inside his jacket to the other man's hand; he holds on until it is taken
  { name: 'hand_over', group: G, seconds: 3, grips: { left: 'relaxed', right: 'page' }, held: { right: 'envelope' }, shows: [0.55, 1.6], outfit: 'officer', events: { given: 0.533 },
    once: [[0, {}], [0.5, { ...letter([0.03, 1.31, 0.17], [0.7, 0.5, 0.35], [0.1, -0.2, -1]), chest: [0, 4, 0], ...look(16, 4) }], [0.62, { ...letter([0.02, 1.3, 0.18], [0.7, 0.5, 0.35], [0.1, -0.2, -1]) }],
      [1.15, { ...letter([0, P.meet + 0.02, end]), ...lean(0.6), ...look(5) }], [1.6, { ...letter([0, P.meet, end]), ...lean(0.7), ...look(3) }], [1.85, { ...letter([-0.05, P.meet + 0.02, end - 0.07]), ...lean(0.4) }], [2.5, { ...LET_GO, ...look(3) }], [3, LET_GO]] },
  { name: 'hand_take', group: G, seconds: 4.3, grips: { left: 'relaxed', right: 'page' }, held: { right: 'envelope' }, shows: [1.6, 3.5], events: { taken: 0.372 },
    once: [[0, {}], [0.8, look(7)], [1.4, { ...letter([0, P.meet, end]), ...lean(0.7), ...look(10) }], [1.6, { ...letter([0, P.meet, end]), ...lean(0.7), ...look(9) }],
      [2.15, { ...letter([-0.09, 1.2, 0.33], [1, 0.12, 0], [0, -0.75, 0.65]), pelvis: [0, 0, 0], back: [0, 0, 0], chest: [0, 0, 0], hips: [0, 0.995, 0], ...look(28, 4) }], [2.8, { ...letter([-0.09, 1.21, 0.33], [1, 0.12, 0], [0, -0.75, 0.65]), ...look(30, 4) }],
      [3.3, { ...letter([-0.04, 1.27, 0.25], [0.9, 0, -0.3], [0.1, -0.3, -1]), ...look(20, 10) }], [3.55, { ...letter([0.02, 1.26, 0.2], [0.95, -0.1, -0.2], [0, 0, -1]), poleR: [-1, -0.2, -0.1], ...look(18, 12) }], [4.3, LET_GO]] },
];
