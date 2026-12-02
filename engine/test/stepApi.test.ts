import { describe, expect, it } from 'vitest';
import { aimAt, computeWindows, diskParams, msToBreak, ratingOf, step, type Stone } from '../src';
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
    // The headline (here a touchdown) comes just before the ball is down.
    expect(s.events.map((e) => e.type)).toEqual(s.result?.outcome === 'touchdown' ? ['touchdown', 'ball_down'] : ['ball_down']);
    expect(s.events[s.events.length - 1]).toMatchObject({ result: s.result });
  });

  it('throwAway ends the play with nothing gained', () => {
    const c = gameConfig({ qb: { policy: 'player' } });
    const s = step(idle(feed(play(c), [{ type: 'snap' }], c), 4, c), [{ type: 'throwAway' }], c);
    expect(s.phase).toBe('resolved');
    expect(s.result).toMatchObject({ reason: 'throwaway', kind: 'noContest', yards: 0 });
  });
});

describe('ratings', () => {
  it('no ratings is exactly the role defaults (every rating neutral)', () => {
    const cfg = config();
    expect(play(cfg).disks.every((d) => Object.keys(d.ratings).length === 0)).toBe(true);
    expect(ratingOf({ ratings: {} }, 'speed', cfg.ratings)).toBe(cfg.ratings.neutral);
    expect(diskParams(cfg, { id: 'o1', role: 'WR', ratings: { speed: 50, agility: 50 } })).toEqual(diskParams(cfg, { id: 'o1', role: 'WR' }));
  });

  it('the sim reads speed, acceleration, agility, hands and coverage through ratings', () => {
    const cfg = config();
    const e = cfg.ratings.effects;
    const base = diskParams(cfg, { id: 'o1', role: 'WR' });
    const fast = diskParams(cfg, { id: 'o1', role: 'WR', ratings: { speed: 100, acceleration: 100, agility: 0, hands: 100 } });
    expect(fast.maxSpeed).toBeCloseTo(base.maxSpeed * (1 + e.speed));
    expect(fast.accel).toBeCloseTo(base.accel * (1 + e.acceleration));
    expect(fast.turnRate).toBeCloseTo(base.turnRate * (1 - e.agility));
    expect(fast.contestAttribute).toBeCloseTo(base.contestAttribute + e.hands);
    const cb = diskParams(cfg, { id: 'd0', role: 'DEF', side: 'defense', ratings: { coverage: 75 } });
    expect(cb.contestAttribute).toBeCloseTo(diskParams(cfg, { id: 'd0', role: 'DEF' }).contestAttribute + e.coverage / 2);
  });

  it('throw power shortens flight; a route tree limits routes', () => {
    const cfg = gameConfig({ formation: { defenseCount: 1 } });
    const s = feed(play(cfg), [{ type: 'setRoute', diskId: 'o1', routeId: 'go' }, { type: 'snap' }], cfg);
    const qb = disk(s, 'o0');
    const strong: Stone = { ...qb, ratings: { throwPower: 100 } };
    expect(aimAt(strong, disk(s, 'o1'), s, cfg).ticks).toBeLessThan(aimAt(qb, disk(s, 'o1'), s, cfg).ticks);
    const limited = { ...play(cfg), disks: play(cfg).disks.map((d) => (d.id === 'o1' ? { ...d, routeTree: ['go'] } : d)) };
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
