import { describe, expect, it } from 'vitest';
import {
  DEFAULT_GAME_CONFIG,
  NEXT_ALL_ON,
  applyReturn,
  createPlay,
  fieldPunt,
  punt,
  resolveConfig,
  returnKick,
  returnSetup,
  returnable,
  runPlay,
  startSeries,
  step,
  type DeepPartial,
  type LayeredConfig,
  type PlayState,
  type PlayerInput,
  type ReturnSpec,
  type ResolvedConfig,
  type SeriesState,
} from '../../src';

const ON: DeepPartial<LayeredConfig> = { next: { ki: { enabled: true } } };
const off = resolveConfig(DEFAULT_GAME_CONFIG);
const on = resolveConfig(DEFAULT_GAME_CONFIG, ON);

const puntSpec = (seed: number): ReturnSpec => ({ kind: 'punt', catchYardsToGoal: 55 + (seed % 7) * 6, catchX: 12 + (seed % 11) * 2.8, grossYds: 37 + (seed % 19), seed: seed * 7919 });
const kickSpec = (seed: number): ReturnSpec => returnKick(startSeries(on), on, seed * 7919).spec;

function lineUp(spec: ReturnSpec, extra: DeepPartial<LayeredConfig> = {}): { config: ResolvedConfig; state: PlayState; setup: NonNullable<ReturnType<typeof returnSetup>>['setup'] } {
  const r = returnSetup(spec, on)!;
  const config = resolveConfig(DEFAULT_GAME_CONFIG, ON, r.layer, extra);
  return { config, setup: r.setup, state: createPlay(config, r.setup) };
}

function finish(spec: ReturnSpec, extra: DeepPartial<LayeredConfig> = {}): PlayState {
  const { config, state } = lineUp(spec, extra);
  let s = state;
  while (s.phase === 'live') s = step(s, [], config);
  return s;
}

/** A simple player: the middle of the widest gap among the free men just ahead; a juke at a tackler within 2 yd. */
function bot(width: number) {
  let last = 0;
  return (s: PlayState): PlayerInput[] => {
    const c = s.disks.find((d) => d.id === s.yac!.carrierId)!;
    const out: PlayerInput[] = [];
    const free = s.disks.filter((d) => d.side === 'defense' && !d.block && !(d.stunUntilMs !== null && d.stunUntilMs > s.timeMs));
    const ahead = free.filter((d) => d.pos.y > c.pos.y && d.pos.y - c.pos.y < 14 && Math.abs(d.pos.x - c.pos.x) < 18);
    const xs = [Math.max(2, c.pos.x - 16), ...ahead.map((d) => d.pos.x).filter((x) => x > c.pos.x - 16 && x < c.pos.x + 16), Math.min(width - 2, c.pos.x + 16)].sort((a, b) => a - b);
    let best = c.pos.x, score = -1e9;
    for (let i = 1; i < xs.length; i++) {
      const w = xs[i]! - xs[i - 1]!, m = (xs[i]! + xs[i - 1]!) / 2;
      const v = w - 0.4 * Math.abs(m - c.pos.x);
      if (v > score) { score = v; best = m; }
    }
    if (ahead.length === 0) best = c.pos.x;
    const dx = best - c.pos.x, dy = 6, l = Math.hypot(dx, dy);
    out.push({ type: 'steer', x: dx / l, y: dy / l });
    const near = free.filter((d) => d.pos.y > c.pos.y - 0.5 && Math.hypot(d.pos.x - c.pos.x, d.pos.y - c.pos.y) <= 2.2);
    if (near.length && s.timeMs - last > 700) { last = s.timeMs; out.push({ type: 'move', move: 'juke', dir: near[0]!.pos.x >= c.pos.x ? -1 : 1 }); }
    return out;
  };
}

describe('played returns: off means off', () => {
  const setups = [1, 2, 3, 4, 5].map((seed) => ({ seed, down: 1, distance: 10, yardsToGoal: 60 }));
  const play = puntSpec(1);

  it('a scrimmage play is the same with the switch off, on with no return, or a return asked for while off', () => {
    const asked = resolveConfig(DEFAULT_GAME_CONFIG, { next: { ki: { returns: { play } } } });
    for (const setup of setups) {
      const inputs = [{ tick: 0, input: { type: 'snap' } as PlayerInput }];
      const base = runPlay({ config: off, setup, inputs }).state;
      expect(runPlay({ config: on, setup, inputs }).state).toEqual(base);
      expect(runPlay({ config: asked, setup, inputs }).state).toEqual(base);
    }
    expect(off.next.ki.returns.play).toBeNull();
    expect(returnSetup(play, off)).toBeNull();
  });
});

describe('played returns', () => {
  it('lines up 22 men, live, with the returner holding it at the catch spot', () => {
    for (const spec of [puntSpec(3), kickSpec(3)]) {
      const { config, state } = lineUp(spec);
      expect(state.phase).toBe('live');
      expect(state.disks.filter((d) => d.side === 'offense')).toHaveLength(11);
      expect(state.disks.filter((d) => d.side === 'defense')).toHaveLength(11);
      expect(new Set(state.disks.map((d) => d.id)).size).toBe(22);
      const carrier = state.disks.find((d) => d.id === state.yac!.carrierId)!;
      expect(carrier.side).toBe('offense');
      expect(carrier.pos.y).toBeCloseTo(state.losY);
      expect(carrier.pos.x).toBeCloseTo(spec.catchX);
      expect(state.situation.yardsToGoal).toBe(spec.catchYardsToGoal);
      for (const d of state.disks) {
        expect(d.pos.x).toBeGreaterThan(0);
        expect(d.pos.x).toBeLessThan(config.sport.field.widthYds);
        expect(d.pos.y).toBeGreaterThan(0);
        expect(d.pos.y).toBeLessThan(config.sport.field.lengthYds + 2 * config.sport.field.endZoneYds);
      }
    }
  });

  it('stays in bounds, blockers engage and cover men tackle', () => {
    let blocks = 0, tackles = 0, plays = 0;
    for (let seed = 1; seed <= 20; seed++) {
      for (const spec of [puntSpec(seed), kickSpec(seed)]) {
        const { config, state } = lineUp(spec);
        let s = state;
        while (s.phase === 'live') {
          s = step(s, [], config);
          for (const e of s.events) if (e.type === 'block') blocks++;
          expect(s.disks).toHaveLength(22);
          for (const d of s.disks) {
            expect(d.pos.x >= 0 && d.pos.x <= config.sport.field.widthYds).toBe(true);
            expect(d.pos.y >= 0 && d.pos.y <= config.sport.field.lengthYds + 2 * config.sport.field.endZoneYds).toBe(true);
          }
        }
        plays++;
        if (s.result!.reason === 'tackle') tackles++;
      }
    }
    expect(blocks / plays).toBeGreaterThan(3);
    expect(tackles / plays).toBeGreaterThan(0.8);
  });

  it('replays bit for bit from the seed and the inputs, with a person carrying', () => {
    const r = returnSetup(puntSpec(8), on)!;
    const config = resolveConfig(DEFAULT_GAME_CONFIG, ON, r.layer, { yac: { carrier: { control: 'player' } } });
    const inputs = [
      { tick: 0, input: { type: 'steer', x: 1, y: 1 } as PlayerInput },
      { tick: 12, input: { type: 'move', move: 'juke', dir: -1 } as PlayerInput },
      { tick: 30, input: { type: 'steer', x: -1, y: 1 } as PlayerInput },
    ];
    const a = runPlay({ config, setup: r.setup, inputs });
    const b = runPlay({ config, setup: r.setup, inputs });
    expect(a.state.result).not.toBeNull();
    expect(b.state).toEqual(a.state);
    expect(b.log).toEqual(a.log);
    // The stick moves him.
    const straight = runPlay({ config, setup: r.setup }).state;
    expect(straight.ball).not.toEqual(a.state.ball);
  });

  it('a person, idle or steering at the gaps, rarely scores', () => {
    for (const spec of [puntSpec, kickSpec]) {
      for (const scripted of [false, true]) {
        let tds = 0;
        for (let i = 1; i <= 200; i++) {
          const { config, state } = lineUp(spec(i), { yac: { carrier: { control: 'player' } } });
          const player = bot(config.sport.field.widthYds);
          let s = state;
          while (s.phase === 'live') s = step(s, scripted ? player(s) : [], config);
          if (s.result!.outcome === 'touchdown') tds++;
        }
        expect(tds / 200).toBeLessThan(0.04);
      }
    }
  }, 30000);

  // On the engine as games are played, every feature on (J, 2026-12-28).
  it('averages like the engine\'s own returns over 300 seeds each', () => {
    const run = (spec: (seed: number) => ReturnSpec) => {
      const out = Array.from({ length: 300 }, (_, i) => finish(spec(i + 1), NEXT_ALL_ON as DeepPartial<LayeredConfig>));
      const yards = out.map((s) => s.result!.yards);
      return {
        mean: yards.reduce((a, b) => a + b, 0) / yards.length,
        secs: out.map((s) => s.result!.timeMs / 1000).sort((a, b) => a - b)[150]!,
        short: yards.filter((y) => y <= 3).length,
        long: yards.filter((y) => y >= 20).length,
        tds: out.filter((s) => s.result!.outcome === 'touchdown').length,
        endOwn: out.reduce((a, s) => a + (on.sport.field.lengthYds - s.situation.yardsToGoal + s.result!.yards), 0) / out.length,
      };
    };
    const punts = run(puntSpec);
    expect(punts.mean).toBeGreaterThan(on.specialTeams.punt.returnYds - 2.5);
    expect(punts.mean).toBeLessThan(on.specialTeams.punt.returnYds + 2.5);
    expect(punts.secs).toBeLessThan(3);
    // The first man is never right on him as it lands (a punt like that is fair caught), so a return of nothing is rare.
    expect(punts.short).toBeLessThan(40);
    expect(punts.long).toBeGreaterThan(5);
    expect(punts.tds).toBeLessThanOrEqual(4);
    const kicks = run(kickSpec);
    expect(kicks.endOwn).toBeGreaterThan(on.specialTeams.kickoff.returnStartYds - 4);
    expect(kicks.endOwn).toBeLessThan(on.specialTeams.kickoff.returnStartYds + 4);
    expect(kicks.tds).toBeLessThanOrEqual(6);
  }, 30000);
});

describe('played returns: a punt struck by hand', () => {
  const series: SeriesState = { ...startSeries(on), drive: { ...startSeries(on).drive, offense: 0, yardsToGoal: 70 } };
  const struckBy = (power: number, aim: number): ResolvedConfig => resolveConfig(DEFAULT_GAME_CONFIG, ON, { next: { ki: { press: { power, aim } } } });

  it('is fielded where it came down, and one that went out is never returned', () => {
    let returns = 0, out = 0;
    for (const aim of [-1, -0.6, -0.2, 0, 0.3, 0.7, 1]) {
      const config = struckBy(1, aim);
      for (let seed = 1; seed <= 40; seed++) {
        const f = fieldPunt(series, config, seed);
        const { struck } = punt(series, config, seed);
        expect(struck).toBeDefined();
        if (struck!.outOfBounds) {
          out++;
          expect(f.outcome).not.toBe('return');
          expect(returnable(series, config, seed)).toBe(false);
        }
        if (f.outcome !== 'return') continue;
        returns++;
        expect(f.spec.catchX).toBeCloseTo(Math.max(2, Math.min(config.sport.field.widthYds - 2, struck!.landX)));
        expect(f.spec.grossYds).toBeCloseTo(struck!.grossYds);
      }
    }
    expect(returns).toBeGreaterThan(20);
    expect(out).toBeGreaterThan(20);
  });

  it('the return play itself carries no press, whatever layers came before', () => {
    const config = struckBy(0.9, 0.5);
    const f = [1, 2, 3, 4, 5, 6, 7, 8].map((seed) => fieldPunt(series, config, seed)).find((x) => x.outcome === 'return');
    expect(f).toBeDefined();
    if (f?.outcome !== 'return') return;
    const r = returnSetup(f.spec, config)!;
    const played = resolveConfig(DEFAULT_GAME_CONFIG, ON, { next: { ki: { press: { power: 0.9, aim: 0.5 } } } }, r.layer);
    expect(played.next.ki.press).toBeNull();
    expect(played.next.ki.returns.play).not.toBeNull();
    // And a struck kick's config asks for no return.
    expect(config.next.ki.returns.play).toBeNull();
  });

  it('gathering the punt slows him for under half a second and no more', () => {
    const { state } = lineUp(puntSpec(4));
    expect(state.yac!.armSlow!.untilMs - state.timeMs).toBeLessThanOrEqual(450);
    expect(state.yac!.armSlow!.factor).toBeGreaterThanOrEqual(0.5);
    expect(lineUp(kickSpec(4)).state.yac!.armSlow).toBeUndefined();
  });
});

describe('played returns: the series', () => {
  const series: SeriesState = { ...startSeries(on), drive: { ...startSeries(on).drive, offense: 0, yardsToGoal: 70 } };

  it('plays exactly the punts punt() returns, on its own numbers', () => {
    const seen = new Set<string>();
    // From his own side, and from closer in (where a punt can reach the end zone).
    const near: SeriesState = { ...series, drive: { ...series.drive, yardsToGoal: 45 } };
    for (let n = 1; n <= 200; n++) {
      const seed = n, from = n % 2 ? series : near;
      const f = fieldPunt(from, on, seed);
      const made = punt(from, on, seed);
      expect(f.kick).toEqual(made.kick);
      expect(f.series).toEqual(made.series);
      const returned = !made.kick.blocked && !made.kick.touchback && (made.kick.returnYds > 0 || made.kick.returnTd);
      expect(f.outcome === 'return').toBe(returned);
      expect(returnable(from, on, seed)).toBe(returned);
      expect(returnable(from, off, seed)).toBe(false);
      if (f.outcome === 'return') {
        expect(f.spec.catchYardsToGoal).toBeGreaterThan(0);
        expect(f.spec.catchYardsToGoal).toBeLessThan(on.sport.field.lengthYds);
        expect(f.spec.grossYds).toBe(made.kick.distanceYds);
      }
      seen.add(f.outcome);
    }
    expect([...seen].sort()).toEqual(expect.arrayContaining(['fairCatch', 'return', 'touchback']));
  });

  const spec: ReturnSpec = { kind: 'punt', catchYardsToGoal: 75, catchX: 26, grossYds: 46, seed: 11 };
  const done = finish(spec);
  const kick = { ...punt(series, on, 1).kick, kind: 'punt' as const, team: 0 as const, returnYds: 0, returnTd: false, blocked: false, touchback: false };
  const endZone = on.sport.field.endZoneYds;
  const goal = endZone + on.sport.field.lengthYds;
  /** The finished play, rewritten to end at `y`. */
  const at = (y: number, over: Partial<NonNullable<PlayState['result']>> = {}): PlayState => ({ ...done, ball: { status: 'dead', pos: { x: 26, y } }, result: { ...done.result!, kind: 'run', outcome: 'run', yards: y - done.losY, ...over } });

  it('a tackle: the receiving team takes over where he went down', () => {
    const { series: after, kick: made } = applyReturn(series, at(done.losY + 12), kick, on);
    expect(after.drive).toMatchObject({ offense: 1, down: 1, distance: 10, yardsToGoal: goal - (done.losY + 12) });
    expect(after.score).toEqual(series.score);
    expect(after.plays).toBe(series.plays + 1);
    expect(made.returnYds).toBeCloseTo(12);
    expect(after.lastKick).toEqual(made);
    // A real finished play goes through too.
    expect(applyReturn(series, done, kick, on).series.drive.offense).toBe(1);
  });

  it('a touchdown scores for the returner and he kicks off', () => {
    const { series: after, kick: made } = applyReturn(series, at(goal, { outcome: 'touchdown' }), kick, on);
    expect(after.score).toEqual([0, 6]);
    expect(made).toMatchObject({ returnTd: true, points: 6, scoredBy: 1 });
    expect(after.drive).toMatchObject({ offense: 0, yardsToGoal: on.specialTeams.kickoff.touchbackYardsToGoal });
  });

  it('a lost fumble: the kicking team\'s ball at the spot, or its touchdown in the end zone', () => {
    const lost = applyReturn(series, at(endZone + 30, { kind: 'fumbleLost', outcome: 'fumble' }), kick, on).series;
    expect(lost.drive).toMatchObject({ offense: 0, yardsToGoal: 30 });
    const deep = applyReturn(series, at(endZone - 2, { kind: 'fumbleLost', outcome: 'fumble' }), kick, on).series;
    expect(deep.score).toEqual([6, 0]);
    expect(deep.drive.offense).toBe(1);
  });

  it('down in his own end zone: a safety if he carried it in, a touchback if he fielded it there', () => {
    const safety = applyReturn(series, at(endZone - 1), kick, on).series;
    expect(safety.score).toEqual([on.sport.series.safetyPoints, 0]);
    expect(safety.drive.offense).toBe(0);
    const fielded = { ...at(endZone - 3), losY: endZone - 2 };
    const back = applyReturn(series, fielded, { ...kick, kind: 'kickoff' }, on);
    expect(back.kick.touchback).toBe(true);
    expect(back.series.drive).toMatchObject({ offense: 1, yardsToGoal: on.specialTeams.kickoff.touchbackYardsToGoal });
    expect(back.series.plays).toBe(series.plays);
  });
});
