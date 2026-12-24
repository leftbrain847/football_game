// In the saddle and on the driver's seat, as acts (src/acts.js): withActs(lib, skeleton, RIDE_ACTS). They start and end in
// the seat, so put the root there and fade in. A rider's hips go on the saddle's seat anchor: root.y = anchor.y -
// RIDE.hips. A driver's root goes on the floor under his seat: root.y = the seat's height - RIDE.seat. `mount` says what
// he sits on ('saddle', 'car', 'truck' or 'cart'); the game brings its own. Each loop is one of the animal's or the
// vehicle's own cycles: `pace` m/s goes with it. Body space: +x his left, +y up, +z ahead (m).
import { foot, tool, touch } from './acts.js';
const palm = (f, p, w = 1) => [...f, ...p, w], G = 'Riding and driving';
const look = (down, side = 0) => ({ neck: [down * 0.5, side * 0.5, 0], head: [down * 0.6 + 1, side * 0.5, 0] });

export const RIDE = { hips: 0.9, seat: 0.44, /** the stirrup's tread under the hips, how far out and ahead (m) */ stirrup: [0.27, 0.72, 0.05] };
const [SX, SY, SZ] = RIDE.stirrup;
/** In the saddle: tall, seat deep, knees gripping, heels a little down, both hands on the reins over the withers. */
const SADDLE = { hips: [0, RIDE.hips, 0], pelvis: [0, 0, 0], back: [1, 0, 0], spine: [0, 0, 0], chest: [-2, 0, 0], neck: [1, 0, 0], head: [2, 0, 0],
  footL: [SX, RIDE.hips - SY + 0.078, SZ - 0.09], footR: [-SX, RIDE.hips - SY + 0.078, SZ - 0.09], soleL: [9, 16, 1], soleR: [9, -16, 1], legL: [62, 28, 18], legR: [62, 28, 18], kneeL: 70, kneeR: 70, legs: 0, poleL: [0.4, -1, -0.5], poleR: [-0.4, -1, -0.5] };
const reins = (y = 0, z = 0) => ({ ...tool('left', 'handle', { at: [0.075, RIDE.hips + 0.19 + y, 0.33 + z], along: [-0.2, 0.9, -0.35], palm: [-0.95, -0.1, -0.2] }), ...tool('right', 'handle', { at: [-0.075, RIDE.hips + 0.19 + y, 0.33 + z], along: [0.2, 0.9, -0.35], palm: [0.95, -0.1, -0.2] }) });
/** Both hands on something in front of a seat: y and z from the seat's top, apart; along: the way the rim runs under them. */
const hold = (S, dy = 0, turn = 0) => { const a = (turn * Math.PI) / 180, w = S.apart / 2, y = RIDE.seat + S.up, one = (s) => tool(s > 0 ? 'left' : 'right', S.grip, { at: [s * w * Math.cos(a), y + s * w * Math.sin(a) * 0.75 + dy, S.ahead - s * w * Math.sin(a) * 0.5], along: [-s * Math.sin(a) - (S.lean ?? 0) * s, Math.cos(a) * 0.85, -0.5], palm: [-s, -0.15, 0.25] }); return { ...one(1), ...one(-1) }; };
const SIT = { hips: [0, RIDE.seat + 0.105, -0.04], pelvis: [-4, 0, 0], back: [4, 0, 0], spine: [2, 0, 0], chest: [0, 0, 0], neck: [0, 0, 0], head: [2, 0, 0], footL: foot(0.14, 0.42), footR: foot(-0.14, 0.42), soleL: [8, 10, 1], soleR: [8, -10, 1], legL: [80, 4, 8], legR: [80, 4, 8], poleL: [0.6, -1, -0.3], poleR: [-0.6, -1, -0.3] };
const WHEEL = { grip: 'handle', apart: 0.3, up: 0.36, ahead: 0.36 }, TRUCK = { grip: 'handle', apart: 0.3, up: 0.22, ahead: 0.52 }, REINS = { grip: 'handle', apart: 0.18, up: 0.22, ahead: 0.36, lean: 0.2 };
const riding = { group: G, mount: 'saddle', outfit: 'officer', grips: { left: 'handle', right: 'handle' }, still: true }, driving = { group: G, grips: { left: 'handle', right: 'handle' }, outfit: 'field' };
const own = (a) => ({ ...a, from: a.pose, in: 0.3, out: 0.3, next: `${a.name}_loop` });
/** n keys round a cycle: f(phase 0..1, sin, cos). */
const round = (T, n, f) => [...Array(n)].map((_, i) => { const p = i / n; return [p * T, f(p, Math.sin(2 * Math.PI * p), Math.cos(2 * Math.PI * p))]; });

export const RIDE_ACTS = [
  own({ ...riding, name: 'ride_stand', still: false, seconds: 6, pace: [0, 0], pose: { ...SADDLE, ...reins() }, loop: [[0, {}], [1.6, { ...look(2, 22), chest: [-2, 4, 0] }], [3.0, { ...look(12, 0), ...reins(0.01, -0.02) }], [4.4, { ...look(1, -16), chest: [-2, -3, 0] }]] }),
  // a walk rolls the seat: forward twice a stride, side to side once
  own({ ...riding, name: 'ride_walk', seconds: 1.2, pace: [1.6, 0], pose: { ...SADDLE, ...reins() }, loop: round(1.2, 8, (p, s, c) => { const f = Math.sin(4 * Math.PI * p), g = Math.cos(4 * Math.PI * p); return { hips: [0.012 * s, RIDE.hips + 0.006 * g, 0.014 * f], pelvis: [-3 * f, 3 * c, 2.5 * s], back: [2.5 * f, -2 * c, -2 * s], chest: [-2, -1 * c, -0.5 * s], ...look(2 + f), ...reins(0.004 * g, 0.018 * f) }; }) }),
  // a trot is posted: up on one beat, down on the next
  own({ ...riding, name: 'ride_trot', seconds: 0.72, pace: [3.4, 0], pose: { ...SADDLE, ...reins() }, loop: round(0.72, 8, (p, s, c) => { const u = 0.5 - 0.5 * c; return { hips: [0, RIDE.hips + 0.012 + 0.085 * u, 0.055 * u], pelvis: [9 - 5 * u, 0, 0], back: [5, 0, 0], chest: [-3, 0, 0], ...look(-4 + 2 * u), ...reins(0.02, 0.015 * u) }; }) }),
  // a gallop is ridden off the seat, weight in the stirrups, hands following the neck
  own({ ...riding, name: 'ride_gallop', seconds: 0.5, pace: [9, 0], pose: { ...SADDLE, ...reins(0.03, 0.1) }, loop: round(0.5, 8, (p, s, c) => ({ hips: [0, RIDE.hips + 0.085 + 0.018 * s, -0.03 + 0.02 * c], pelvis: [33 + 3 * c, 0, 0], back: [14 - 2 * c, 0, 0], chest: [2, 0, 0], neck: [-22, 0, 0], head: [-16, 0, 0], ...reins(0.04 + 0.012 * s, 0.13 + 0.045 * c) })) }),
  own({ ...driving, name: 'drive_car', mount: 'car', seconds: 5, pose: { ...SIT, ...hold(WHEEL) }, loop: [[0, {}], [0.8, { ...hold(WHEEL, 0, 9) }], [1.5, { ...hold(WHEEL, 0, -4), hips: [0.004, RIDE.seat + 0.111, -0.04] }], [2.4, { ...hold(WHEEL, 0, 3), ...look(1, 24) }], [3.3, { ...hold(WHEEL, 0, -10), ...look(2, 2), hips: [-0.004, RIDE.seat + 0.108, -0.04] }], [4.2, { ...hold(WHEEL, 0, 4), ...look(1, -14) }]] }),
  own({ ...driving, name: 'drive_truck', mount: 'truck', seconds: 3, pose: { ...SIT, pelvis: [6, 0, 0], back: [14, 0, 0], ...hold(TRUCK) }, loop: [[0, {}], [0.5, { ...hold(TRUCK, 0, 14), chest: [0, 4, 0], hips: [0.006, RIDE.seat + 0.117, -0.03] }], [0.9, { ...hold(TRUCK, 0, -6), hips: [0, RIDE.seat + 0.103, -0.03] }], [1.6, { ...hold(TRUCK, 0, -16), chest: [0, -4, 0], hips: [-0.006, RIDE.seat + 0.115, -0.03], ...look(1, -12) }], [2.3, { ...hold(TRUCK, 0, 5), hips: [0, RIDE.seat + 0.104, -0.03] }]] }),
  own({ ...driving, name: 'drive_cart', mount: 'cart', seconds: 3.6, pose: { ...SIT, pelvis: [2, 0, 0], back: [10, 0, 0], ...hold(REINS) }, loop: [[0, {}], [0.6, { ...hold(REINS, 0.01), hips: [0.008, RIDE.seat + 0.112, -0.04], pelvis: [3, 0, 2] }], [1.2, { ...hold(REINS, -0.005), hips: [-0.008, RIDE.seat + 0.106, -0.04], pelvis: [1, 0, -2] }], [1.7, { ...hold(REINS, 0.09) }], [1.85, { ...hold(REINS, -0.03), chest: [3, 0, 0] }], [2.2, { ...hold(REINS, 0.0), hips: [0.008, RIDE.seat + 0.112, -0.04], ...look(3, 0) }], [2.9, { ...look(1, 18), hips: [-0.006, RIDE.seat + 0.107, -0.04] }]] }),
  own({ ...driving, name: 'ride_along', mount: 'car', side: 'right', seconds: 6, grips: { left: 'relaxed', right: 'relaxed' }, pose: { ...SIT, pelvis: [-9, 0, 0], ...touch('left', { at: [0.13, RIDE.seat + 0.19, 0.25], fingers: [-0.25, -0.1, 1], palm: [0, -1, -0.1] }), ...touch('right', { at: [-0.13, RIDE.seat + 0.19, 0.24], fingers: [0.25, -0.1, 1], palm: [0, -1, -0.1] }) }, loop: [[0, {}], [1.4, { ...look(2, -34), chest: [0, -6, 0], hips: [0.004, RIDE.seat + 0.111, -0.04] }], [2.8, { ...look(2, -38), chest: [0, -6, 0] }], [3.8, { ...look(3, 6), hips: [-0.004, RIDE.seat + 0.109, -0.04] }], [4.9, { ...look(12, 2) }]] }),
];
