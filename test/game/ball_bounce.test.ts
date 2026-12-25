import { describe, expect, it } from 'vitest';
import { ballBounce, DEFAULT_BALL_BOUNCE as C } from '../../src/game/ball_bounce';

describe('a pass that hits the turf', () => {
  it('starts where it landed, on the ground, untumbled', () => {
    expect(ballBounce(0, 18)).toEqual({ along: 0, up: 0, spin: 0 });
  });

  it('hops on along its flight, each hop lower, and never back', () => {
    const first = ballBounce(C.hopS / 2, 18), second = ballBounce(C.hopS * 1.5, 18);
    expect(first.up).toBeCloseTo(C.hopM);
    expect(second.up).toBeCloseTo(C.hopM * C.hopKeep);
    let last = 0;
    for (let t = 0; t <= C.restS + 0.5; t += 0.05) {
      const b = ballBounce(t, 18);
      expect(b.along).toBeGreaterThanOrEqual(last);
      expect(b.up).toBeGreaterThanOrEqual(0);
      last = b.along;
    }
  });

  it('comes to rest: on the turf, and no further however long it lies there', () => {
    const rest = ballBounce(C.restS, 18), later = ballBounce(C.restS + 30, 18);
    expect(rest.up).toBe(0);
    expect(later).toEqual(rest);
    // No further than its kept speed could ever carry it.
    expect(rest.along).toBeLessThan(C.maxMps * C.slowS);
  });

  it('a bullet rolls no further than the cap allows; a ball with no ground speed stays put (it still hops)', () => {
    expect(ballBounce(1, 100).along).toBeCloseTo(ballBounce(1, C.maxMps / C.keep).along);
    expect(ballBounce(1, 0).along).toBe(0);
    expect(ballBounce(C.hopS / 2, 0).up).toBeCloseTo(C.hopM);
    expect(ballBounce(-1, 18)).toEqual({ along: 0, up: 0, spin: 0 });
  });
});
