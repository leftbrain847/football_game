/** Which arm has the ball (src/game/ball_arm.ts): away from the nearest man, and never changed in the middle of a move. */
import { describe, expect, it } from 'vitest';
import { DEFAULT_BALL_ARM as C, newBallArm, stepBallArm, type BallArm } from '../../src/game/ball_arm';

const DT = 1 / 60;
const run = (a: BallArm, action: string, s: number, man: { left: number; ahead: number } | null = null): BallArm => {
  for (let k = 0; k < s * 60; k++) a = stepBallArm(a, action, man, DT);
  return a;
};
/** He has had it a while, in this arm. */
const has = (to: 1 | -1 = 1): BallArm => ({ ...newBallArm(to), forS: 60 });
const LEFT = { left: 2, ahead: 2 }, RIGHT = { left: -2, ahead: 2 };

describe('the arm with the ball', () => {
  it('goes away from a man near on one side, across him over crossS, and only while he just runs', () => {
    expect(run(has(), 'carry', C.crossS + DT, LEFT).side).toBe(-1);
    expect(run(has(), 'carry', C.crossS / 2, LEFT).side).toBeCloseTo(0, 1);
    expect(run(has(), 'carry', 1, RIGHT).side).toBe(1);
    for (const move of ['juke', 'juke_r', 'spin', 'spin_l', 'truck', 'hurdle', 'slide', 'stumble', 'stumble_l', 'fall', 'protect']) {
      expect(run(has(), move, 1, LEFT).side, move).toBe(1);
      expect(run(has(-1), move, 1, RIGHT).side, move).toBe(-1);
    }
  });
  it('just handed it, he settles first; a move that comes while it is crossing finds it in the nearer arm at once', () => {
    expect(run(newBallArm(), 'carry', C.firstS - 0.1, LEFT).side).toBe(1);
    expect(run(newBallArm(), 'carry', C.firstS + C.crossS + 0.1, LEFT).side).toBe(-1);
    for (const [s, to] of [[0.1, 1], [0.27, -1]] as const) expect(run(run(has(), 'carry', s, LEFT), 'juke', C.hurryS, LEFT).side, `${s}`).toBe(to);
  });
  it('stays for a man far off or square in front, and settles before it goes back', () => {
    expect(run(has(), 'carry', 1, { left: C.nearM + 1, ahead: 0 }).side).toBe(1);
    expect(run(has(), 'carry', 1, { left: C.sideM / 2, ahead: 2 }).side).toBe(1);
    const right = run(has(), 'carry', C.crossS + DT, LEFT);
    expect(run(right, 'carry', 0.3, RIGHT).to).toBe(-1);
    expect(run(right, 'carry', 2, RIGHT).to).toBe(1);
  });
  it('a stiff-arm keeps it in the other arm; the one that needs its arm gets it across in hurryS', () => {
    expect(run(has(), 'stiff_arm', 1, RIGHT).side).toBe(1);
    expect(run(has(-1), 'stiff_arm_l', 1, LEFT).side).toBe(-1);
    expect(run(has(), 'stiff_arm_l', C.hurryS + DT).side).toBe(-1);
    expect(run(has(-1), 'stiff_arm', C.hurryS + DT).side).toBe(1);
  });
});
