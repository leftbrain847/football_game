import { describe, expect, it } from 'vitest';
import { bodyPose, DEFAULT_POSE, easePose, nextPhase, STAND } from '../../src/game';

const at = (o: Partial<Parameters<typeof bodyPose>[0]>) => bodyPose({ action: 'run', role: 'WR', speedMps: 7, phase: 1, carrying: false, ...o });

describe('body poses', () => {
  it('linemen sit in a three-point stance, the QB stands tall, skill players in a two-point crouch', () => {
    const ol = at({ action: 'stance', role: 'OL' });
    const qb = at({ action: 'stance', role: 'QB' });
    const wr = at({ action: 'stance', role: 'WR' });
    expect(ol.lean).toBeGreaterThan(wr.lean);
    expect(wr.lean).toBeGreaterThan(qb.lean);
    expect(ol.drop).toBeGreaterThan(wr.drop);
  });

  it('running swings legs and arms opposite, harder the faster he goes; standing still does not', () => {
    const fast = at({ speedMps: 8, phase: Math.PI / 2 });
    const slow = at({ speedMps: 2, phase: Math.PI / 2 });
    expect(Math.sign(fast.hipL)).toBe(-Math.sign(fast.hipR));
    expect(Math.sign(fast.hipL)).toBe(-Math.sign(fast.shL));
    expect(Math.abs(fast.hipL)).toBeGreaterThan(Math.abs(slow.hipL));
    expect(at({ action: 'idle', speedMps: 0 })).toEqual(STAND);
  });

  it('the carrier tucks the ball; a tackled man goes down; a tackler dives', () => {
    expect(at({ action: 'carry', carrying: true }).elR).toBeLessThan(-1.5);
    expect(at({ action: 'down' }).down).toBe(1);
    expect(at({ action: 'tackle' }).lean).toBeGreaterThan(1);
  });

  it('the stride advances with distance; poses ease frame-rate independently', () => {
    expect(nextPhase(0, DEFAULT_POSE.strideM)).toBeCloseTo(2 * Math.PI);
    const to = at({ action: 'down' });
    const once = easePose(STAND, to, 0.1);
    const twice = easePose(easePose(STAND, to, 0.05), to, 0.05);
    expect(once.down).toBeCloseTo(twice.down);
    expect(once.down).toBeGreaterThan(0);
    expect(easePose(STAND, to, 10).down).toBeCloseTo(1);
  });
});
