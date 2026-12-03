import { describe, expect, it } from 'vitest';
import { DEFAULT_EPA_TABLE, expectedPoints, movingErrorFactor, onTargetChance, projectDisk, requiredValue, step, throwOptions } from '../src';
import { config, disk, feed, gameConfig, idle, play } from './helpers';

describe('throwing on the move', () => {
  it('misses wider on the move, wider still back across his body; set, he is at his best', () => {
    const cfg = config();
    const qb = { pos: { x: 20, y: 20 } };
    const aim = { x: 40, y: 35 };
    const still = movingErrorFactor({ ...qb, vel: { x: 0, y: 0 } }, aim, cfg);
    const toward = movingErrorFactor({ ...qb, vel: { x: 5, y: 0 } }, aim, cfg);
    const across = movingErrorFactor({ ...qb, vel: { x: -5, y: 0 } }, aim, cfg);
    expect(still).toBe(1);
    expect(toward).toBeGreaterThan(1);
    expect(across).toBeGreaterThan(toward);
    expect(onTargetChance(30, 2, cfg, 1, across)).toBeLessThan(onTargetChance(30, 2, cfg, 1, 1));
  });
});

describe('EPA lookup', () => {
  it('interpolates field position and is worth more closer to the goal', () => {
    const t = DEFAULT_EPA_TABLE;
    expect(expectedPoints(t, 1, 10, 20)).toBeGreaterThan(expectedPoints(t, 1, 10, 80));
    const mid = expectedPoints(t, 1, 10, 30);
    expect(mid).toBeLessThan(expectedPoints(t, 1, 10, 25));
    expect(mid).toBeGreaterThan(expectedPoints(t, 1, 10, 35));
  });

  it('later downs and longer distances are worth less', () => {
    expect(expectedPoints(DEFAULT_EPA_TABLE, 3, 10, 50)).toBeLessThan(expectedPoints(DEFAULT_EPA_TABLE, 1, 10, 50));
    expect(expectedPoints(DEFAULT_EPA_TABLE, 1, 10, 50)).toBeLessThan(expectedPoints(DEFAULT_EPA_TABLE, 1, 2, 50));
  });
});

describe('heuristic QB', () => {
  const cfg = gameConfig({ formation: { defenseCount: 1 } });

  it('projects the target exactly from the receiver physics', () => {
    let s = feed(play(cfg), [{ type: 'setRoute', diskId: 'o1', routeId: 'go' }, { type: 'snap' }], cfg);
    const option = throwOptions(s, cfg).find((o) => o.receiverId === 'o1')!;
    const ticks = option.flightMs / cfg.sim.tickMs;
    expect(projectDisk(disk(s, 'o1'), cfg, s.losY, s.timeMs, ticks).pos).toEqual(option.target);
    // …and the real receiver is exactly there after that many ticks.
    const qbFrozen = gameConfig({ formation: { defenseCount: 1 }, qb: { policy: 'pocketExpiry' }, sim: { pocketTimerMs: 99999 } });
    s = idle(s, ticks, qbFrozen);
    expect(disk(s, 'o1').pos).toEqual(option.target);
  });

  it('prefers a throw that gains yards over one that loses them', () => {
    const s = feed(
      play(cfg),
      [{ type: 'setRoute', diskId: 'o1', routeId: 'go' }, { type: 'setRoute', diskId: 'o2', routeId: 'hitch' }, { type: 'snap' }],
      cfg,
    );
    const opts = idle(s, 10, gameConfig({ formation: { defenseCount: 1 }, qb: { policy: 'pocketExpiry' } }));
    const byId = Object.fromEntries(throwOptions(opts, cfg).map((o) => [o.receiverId, o]));
    expect(byId['o1']!.epa).toBeGreaterThan(byId['o2']!.epa);
  });

  it('throws: the ball flies to a point and the play resolves at arrival (no after-catch)', () => {
    const cfg = gameConfig({ formation: { defenseCount: 1 }, yac: { enabled: false } });
    let s = feed(play(cfg), [{ type: 'setRoute', diskId: 'o1', routeId: 'go' }, { type: 'snap' }], cfg);
    while (s.ball.status === 'held' && s.phase === 'live') s = step(s, [], cfg);
    expect(s.ball.status).toBe('inFlight');
    const ball = s.ball as Extract<typeof s.ball, { status: 'inFlight' }>;
    expect(s.qb.decision?.type).toBe('throw');
    while (s.phase === 'live') s = step(s, [], cfg);
    expect(s.timeMs).toBe(ball.arriveMs);
    expect(s.result?.reason).toBe('arrival');
    expect(s.result?.targetId).toBe('o1');
    expect(s.ball).toEqual({ status: 'dead', pos: ball.to });
  });

  it('a forced QB throws to the best option rather than eating it', () => {
    const c = gameConfig({ formation: { defenseCount: 1 }, qb: { throwThreshold: 1e9 } });
    let s = feed(play(c), [{ type: 'setRoute', diskId: 'o1', routeId: 'go' }, { type: 'snap' }], c);
    while (s.ball.status === 'held' && s.phase === 'live') s = step(s, [], c);
    expect(s.ball.status).toBe('inFlight');
    expect(s.timeMs - (s.snapTimeMs ?? 0)).toBe(c.sim.pocketTimerMs + c.sim.tickMs);
  });

  it('placeholder QB still never throws', () => {
    const c = config();
    let s = feed(play(c), [{ type: 'setRoute', diskId: 'o1', routeId: 'go' }, { type: 'snap' }], c);
    while (s.phase === 'live') s = step(s, [], c);
    expect(s.result?.reason).toBe('throwaway');
  });
});

describe('QB value terms', () => {
  const cfg = gameConfig();

  it('patience: more value is required early, none extra once the pocket closes', () => {
    const base = cfg.qb.throwThreshold + cfg.qb.throwMargin;
    expect(requiredValue(0, cfg)).toBeCloseTo(base + cfg.qb.patience);
    expect(requiredValue(cfg.sim.pocketTimerMs / 2, cfg)).toBeCloseTo(base + cfg.qb.patience / 2);
    expect(requiredValue(cfg.sim.pocketTimerMs * 2, cfg)).toBeCloseTo(base);
  });

  it('on-target chance falls with throw distance', () => {
    expect(onTargetChance(0, 1.5, cfg)).toBe(1);
    // No extra error inside the clean range, then it widens.
    expect(onTargetChance(cfg.qb.accuracy.cleanRangeYds, 1.5, cfg)).toBe(1);
    const short = onTargetChance(30, 1.5, cfg);
    const long = onTargetChance(70, 1.5, cfg);
    expect(long).toBeLessThan(short);
    expect(long).toBeGreaterThan(0);
  });

  it('fieldPosition value model ignores downs (run mode)', () => {
    // No expected run after the catch, so EPA is the catch spot's alone.
    const series = gameConfig({ formation: { defenseCount: 1 }, qb: { yacPerOpenYd: 0 } });
    const field = gameConfig({ formation: { defenseCount: 1 }, qb: { valueModel: 'fieldPosition', yacPerOpenYd: 0 } });
    // Long distance, so the series model sees 2nd down (not a first down) after the catch.
    const setup = { seed: 1, down: 1, distance: 30, yardsToGoal: 80 };
    const s = feed(play(field, setup), [{ type: 'setRoute', diskId: 'o1', routeId: 'go' }, { type: 'snap' }], field);
    const o = (c: typeof field) => throwOptions(idle(s, 10, gameConfig({ qb: { policy: 'pocketExpiry' }, formation: { defenseCount: 1 } })), c).find((x) => x.receiverId === 'o1')!;
    const gain = o(field).target.y - s.losY;
    const want = expectedPoints(field.qb.epa, 1, 30, 80 - gain) - expectedPoints(field.qb.epa, 1, 30, 80);
    expect(o(field).epa).toBeCloseTo(want);
    expect(o(series).epa).not.toBeCloseTo(want);
  });
});
