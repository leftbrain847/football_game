import { describe, expect, it } from 'vitest';
import { assignCoverage, longestReactMs, observedAt, snapshot, step } from '../src';
import { disk, feed, gameConfig, idle, play } from './helpers';

describe('coverage defense', () => {
  it('only sees the offense reactionDelayMs ago', () => {
    const cfg = gameConfig({ defense: { reactionDelayMs: 300 } });
    let s = play(cfg);
    for (let i = 0; i < 20; i++) s = step(s, [], cfg);
    const seen = observedAt(s, 300);
    expect(seen.timeMs).toBe(s.timeMs - 300);
    expect(s.observed.length).toBeLessThanOrEqual(longestReactMs(cfg) / cfg.sim.tickMs + 2);
  });

  it('re-aligns to motion, but only after the reaction delay', () => {
    const slow = gameConfig({ defense: { reactionDelayMs: 3000, coverage: 'man' } });
    const fast = gameConfig({ defense: { reactionDelayMs: 100, coverage: 'man' } });
    const motion = [{ type: 'setMotion' as const, diskId: 'o1', motionId: 'jet' }];
    const run = (c: typeof slow, inputs: typeof motion | []) => idle(feed(play(c), inputs, c), 30, c);
    // Largest defender difference between "motion" and "no motion": the reaction to the motion itself.
    const moved = (c: typeof slow) => {
      const a = run(c, motion);
      const b = run(c, []);
      return Math.max(...a.disks.filter((d) => d.side === 'defense').map((d) => Math.abs(d.pos.x - disk(b, d.id).pos.x)));
    };
    expect(moved(slow)).toBe(0);
    expect(moved(fast)).toBeGreaterThan(1);
  });

  it('zone landmarks shift toward motion strength (they noticed)', () => {
    const cfg = gameConfig({ defense: { coverage: 'zone' } });
    const s0 = play(cfg);
    const shifted = { ...s0, disks: s0.disks.map((d) => (d.side === 'offense' ? { ...d, pos: { ...d.pos, x: d.pos.x + 6 } } : d)) };
    const base = assignCoverage(s0, snapshot(s0), cfg);
    const moved = assignCoverage(shifted, snapshot(shifted), cfg);
    const xOf = (a: (typeof base)[string] | undefined) => (a?.type === 'zone' ? a.landmark.x : NaN);
    expect(xOf(moved['d0'])).toBeGreaterThan(xOf(base['d0']));
  });

  it('man coverage matches every receiver when there are enough defenders', () => {
    const cfg = gameConfig({ defense: { coverage: 'man' }, formation: { defenseCount: 6 } });
    const s = play(cfg);
    const a = assignCoverage(s, snapshot(s), cfg);
    const covered = Object.values(a).flatMap((x) => (x.type === 'man' ? [x.targetId] : []));
    expect(new Set(covered)).toEqual(new Set(['o1', 'o2', 'o3', 'o4']));
  });

  it('freezes assignments at the snap', () => {
    const cfg = gameConfig();
    const s = idle(feed(play(cfg), [{ type: 'snap' }], cfg), 3, cfg);
    expect(s.defense.assignments).not.toBeNull();
    const later = idle(s, 5, cfg);
    if (later.phase === 'live') expect(later.defense.assignments).toEqual(s.defense.assignments);
    expect(disk(s, 'd0')).toBeTruthy();
  });
});
