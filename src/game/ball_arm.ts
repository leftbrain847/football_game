/**
 * Which arm has the ball (J's "What changed today", 2026-12-31: the ball always held right). It never changes arms in
 * the middle of a move: he runs with it in the arm away from the nearest man, so the free arm is already on that man's
 * side when a stiff-arm comes. The one move that needs the ball's own arm (a stiff-arm with it) gets the ball across as
 * he winds up, before the arm goes out. Pure: state in, state out.
 */
export interface BallArmConfig {
  /** He puts the ball away from a man this near (m), if the man is at least `sideM` to one side of him. */
  nearM: number;
  sideM: number;
  /** He has had the ball this long (s) before he first changes arms: not in the middle of a handoff. */
  firstS: number;
  /** Settled in one arm for at least this long (s) before it goes to the other. */
  settleS: number;
  /** How long it takes to cross in front of him (s): running, and before a stiff-arm that needs the arm it is in. */
  crossS: number;
  hurryS: number;
}

export const DEFAULT_BALL_ARM: BallArmConfig = { nearM: 7, sideM: 0.9, firstS: 0.5, settleS: 1.2, crossS: 0.36, hurryS: 0.14 };

/** The ball's arm: +1 his left, −1 his right. `side` is where it is drawn between them, `forS` how long he has meant that arm. */
export interface BallArm { to: 1 | -1; side: number; forS: number; hurry: boolean }

export const newBallArm = (to: 1 | -1 = 1, c: BallArmConfig = DEFAULT_BALL_ARM): BallArm => ({ to, side: to, forS: c.settleS - c.firstS, hurry: false });

/** The moves that work one arm, and the arm the ball must be out of the way in. */
const NEEDS: Record<string, 1 | -1> = { stiff_arm: 1, stiff_arm_l: -1 };

/** What he may change arms in: running with it, nothing else going on. */
const PLAIN = ['carry', 'run', 'jog', 'sprint', 'burst', 'drive_out_carry'];

/**
 * One frame. `action`: what he plays. `man`: the nearest man against him in his own frame (m: `left` of him, `ahead`), or none.
 */
export function stepBallArm(a: BallArm, action: string, man: { left: number; ahead: number } | null, dtS: number, c: BallArmConfig = DEFAULT_BALL_ARM): BallArm {
  let { to, hurry } = a, forS = a.forS + dtS;
  const need = NEEDS[action];
  if (need !== undefined) {
    if (need !== to) { to = need; forS = 0; hurry = true; }
  } else if (PLAIN.includes(action) && man && forS >= c.settleS && Math.hypot(man.left, man.ahead) <= c.nearM && Math.abs(man.left) >= c.sideM) {
    const away = man.left > 0 ? -1 : 1;
    if (away !== to) { to = away; forS = 0; hurry = false; }
  } else if (!PLAIN.includes(action) && a.side !== to) {
    // A move comes while it is crossing: quickly into the nearer arm, not on through the move.
    to = a.side < 0 ? -1 : a.side > 0 ? 1 : to;
    hurry = true;
  }
  const step = (2 * dtS) / Math.max(1e-6, hurry ? c.hurryS : c.crossS);
  const side = Math.abs(to - a.side) <= step ? to : a.side + Math.sign(to - a.side) * step;
  return { to, side, forS, hurry };
}
