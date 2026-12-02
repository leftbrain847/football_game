import { describe, expect, it } from 'vitest';
import { NEUTRAL_TRAITS, aimAt, computeWindows, diskParams, msToBreak, step, traitsOf, type Stone } from '../src';
import { config, disk, feed, gameConfig, idle, play } from './helpers';

describe('step(state, events, config, dt)', () => {
  const cfg = config();

  it('dt advances that many fixed ticks, identical to stepping one at a time', () => {
    const s0 = feed(play(cfg), [{ type: 'setMotion', diskId: 'o1', motionId: 'jet' }], cfg);
    const big = step(s0, [], cfg, cfg.sim.tickMs * 6);
    expect(big).toEqual(idle(s0, 6, cfg));
  });

  it('rejects a dt that is not a whole number of ticks', () => {
    expect(() => step(play(cfg), [], cfg, cfg.sim.tickMs * 1.5)).toThrow(/whole number of ticks/);
  });

  it('applies events on the first tick only', () => {
    const s = step(play(cfg), [{ type: 'snap' }], cfg, cfg.sim.tickMs * 3);
    expect(s.phase).toBe('live');
    expect(s.snapTimeMs).toBe(cfg.sim.tickMs);
  });

  it('`tick` is a no-op event', () => {
    expect(step(play(cfg), [{ type: 'tick' }], cfg)).toEqual(step(play(cfg), [], cfg));
  });

  it('emits snap, throw and ball_down events, reset every call', () => {
    const c = gameConfig({ qb: { policy: 'player' }, formation: { defenseCount: 1 } });
    let s = step(play(c), [{ type: 'setRoute', diskId: 'o1', routeId: 'go' }, { type: 'snap' }], c);
    expect(s.events.map((e) => e.type)).toEqual(['snap']);
    s = step(s, [], c);
    expect(s.events).toEqual([]);
    s = step(idle(s, 10, c), [{ type: 'throw', receiverId: 'o1' }], c);
    expect(s.events.map((e) => e.type)).toEqual(['throw']);
    while (s.phase === 'live') s = step(s, [], c);
    expect(s.events.map((e) => e.type)).toEqual(['ball_down']);
    expect(s.events[0]).toMatchObject({ result: s.result });
  });

  it('throwAway ends the play with nothing gained', () => {
    const c = gameConfig({ qb: { policy: 'player' } });
    const s = step(idle(feed(play(c), [{ type: 'snap' }], c), 4, c), [{ type: 'throwAway' }], c);
    expect(s.phase).toBe('resolved');
    expect(s.result).toMatchObject({ reason: 'throwaway', kind: 'noContest', yards: 0 });
  });
});

describe('traits', () => {
  it('an empty traits dict is exactly the neutral defaults', () => {
    expect(traitsOf({ traits: {} })).toEqual(NEUTRAL_TRAITS);
    expect(play(config()).disks.every((d) => Object.keys(d.traits).length === 0)).toBe(true);
  });

  it('the sim reads speed, cutting and hands through traits', () => {
    const cfg = config();
    const base = diskParams(cfg, { id: 'o1', role: 'WR', traits: {} });
    const fast = diskParams(cfg, { id: 'o1', role: 'WR', traits: { speed: 1.1, cutting: 2, hands: 0.1 } });
    expect(fast.maxSpeed).toBeCloseTo(base.maxSpeed * 1.1);
    expect(fast.turnRate).toBeCloseTo(base.turnRate * 2);
    expect(fast.contestAttribute).toBeCloseTo(base.contestAttribute + 0.1);
  });

  it('arm shortens flight; a route tree limits routes', () => {
    const cfg = gameConfig({ formation: { defenseCount: 1 } });
    const s = feed(play(cfg), [{ type: 'setRoute', diskId: 'o1', routeId: 'go' }, { type: 'snap' }], cfg);
    const qb = disk(s, 'o0');
    const strong: Stone = { ...qb, traits: { arm: 2 } };
    expect(aimAt(strong, disk(s, 'o1'), s, cfg).ticks).toBeLessThan(aimAt(qb, disk(s, 'o1'), s, cfg).ticks);
    const limited = { ...play(cfg), disks: play(cfg).disks.map((d) => (d.id === 'o1' ? { ...d, traits: { routeTree: ['go'] } } : d)) };
    const after = feed(limited, [{ type: 'setRoute', diskId: 'o1', routeId: 'post' }], cfg);
    expect(disk(after, 'o1').routeId).toBeNull();
  });
});

describe('one aim', () => {
  const cfg = gameConfig({ qb: { policy: 'player' }, formation: { defenseCount: 1 } });
  // Dig: 10 yards up, then a hard cut inside.
  const dig = () => idle(feed(play(cfg), [{ type: 'setRoute', diskId: 'o1', routeId: 'dig' }, { type: 'snap' }], cfg), 2, cfg);

  it('knows how long until the receiver breaks', () => {
    const s = dig();
    expect(msToBreak(disk(s, 'o1'), s, cfg, 5000)).toBeGreaterThan(0);
  });

  it('a person’s throw goes where the route takes him (the same spot as the catch dot)', () => {
    const s = dig();
    const aim = aimAt(disk(s, 'o0'), disk(s, 'o1'), s, cfg);
    const thrown = step(s, [{ type: 'throw', receiverId: 'o1' }], cfg);
    expect(thrown.qb.decision).toMatchObject({ type: 'throw', targetId: 'o1' });
    if (thrown.qb.decision?.type === 'throw') expect(thrown.qb.decision.target).toEqual(aim.target);
    const dot = computeWindows(s, cfg, 1.5).find((w) => w.receiverId === 'o1');
    expect(dot?.throwNow.target).toEqual(aim.target);
    // Led ahead of him, not at where he stands.
    expect(aim.target.y).toBeGreaterThan(disk(s, 'o1').pos.y + 1);
  });
});
