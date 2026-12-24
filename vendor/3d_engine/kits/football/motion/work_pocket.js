// The passer sliding across his pocket: the shuffle's feet under an upright body, the ball in both hands at his chest
// (a defender's shuffle bends him over it). Loops for kits/football/motion/work.js.
import { shuffleCycle } from './gait.js';

/** How tall he slides: hip height (m) and the trunk's bend, neck and head (degrees). */
export const POCKET_SLIDE = { speed: 1.6, period: 0.44, hips: 0.86, pelvis: 6, back: 3, spine: 0, neck: -4, head: -4 };
const slide = (name, side, P = POCKET_SLIDE) => {
  const s = shuffleCycle(name, side, P.speed, { period: P.period });
  return { ...s, sample: (t) => { const ch = s.sample(t); return { ...ch, hips: [ch.hips[0], ch.hips[1] - 0.86 + P.hips, 0], soleL: [0, 8, 1], soleR: [0, -8, 1], pelvis: [P.pelvis, 0, ch.pelvis[2]], back: [P.back, 0, 0], spine: [P.spine, 0, 0], neck: [P.neck, 0, 0], head: [P.head, 0, 0] }; } };
};
export const POCKET_LOOPS = [slide('qb_slide_l', 1), slide('qb_slide_r', -1)];
/** ik: the passer's chest hold (work_ball.js). */
export const pocketActions = (ik) => ({
  qb_slide_left: { blend: ['qb_slide_l'], fade: 0.15, ik },
  qb_slide_right: { blend: ['qb_slide_r'], fade: 0.15, ik },
});
