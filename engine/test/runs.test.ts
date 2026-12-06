import { describe, expect, it } from 'vitest';
import {
  fallForward,
  lineCommands,
  pursuitPoint,
  runPlay,
  step,
  tackleChance,
  type DeepPartial,
  type GameConfig,
  type PlayState,
  type PlayerInput,
  type ResolvedConfig,
} from '../src';
import { SETUP, disk, feed, fullConfig, idle, play } from './helpers';

const RUNS = ['insideZone', 'outsideZone', 'power', 'counter', 'draw'];
const call = (runId: string, dir: 1 | -1 = 1): PlayerInput => ({ type: 'setRun', runId, dir });
const snapRun = (cfg: ResolvedConfig, runId: string, dir: 1 | -1 = 1, s: PlayState = play(cfg)) => feed(s, [call(runId, dir), { type: 'snap' }], cfg);
const run = (cfg: ResolvedConfig, runId: string, seed: number, dir: 1 | -1 = 1, extra: { tick: number; input: PlayerInput }[] = []) =>
  runPlay({ config: cfg, setup: { ...SETUP, seed, yardsToGoal: 70 }, inputs: [{ tick: 0, input: call(runId, dir) }, { tick: 1, input: { type: 'snap' } }, ...extra] });
const events = (r: ReturnType<typeof run>) => r.log.ticks.flatMap((t) => t.events);

describe('the five runs', () => {
  for (const id of RUNS) {
    it(`${id}: handed to the back, both ways, and run until he is down`, () => {
      const cfg = fullConfig();
      for (const dir of [1, -1] as const) {
        for (const seed of [1, 2, 3]) {
          const r = run(cfg, id, seed, dir);
          expect(events(r).find((e) => e.type === 'handoff')).toMatchObject({ fromId: 'o0', toId: 'o5' });
          // (A lost fumble also ends a run: fumbles are on by default.)
          expect(r.state.result?.kind === 'run' || r.state.result?.kind === 'fumbleLost' || r.state.result?.outcome === 'touchdown').toBe(true);
          expect(Number.isFinite(r.state.result?.yards)).toBe(true);
        }
      }
    });
  }

  it('same seed and inputs: deep-equal logs', () => {
    const cfg = fullConfig({ yac: { carrier: { control: 'player' } } });
    const steer = [{ tick: 20, input: { type: 'steer' as const, x: -1, y: 1 } }];
    expect(run(cfg, 'power', 9, 1, steer).log).toEqual(run(cfg, 'power', 9, 1, steer).log);
  });

  it('a run call can be changed back to a pass; unknown runs are ignored; no throws on a run', () => {
    const cfg = fullConfig({ qb: { policy: 'player' } });
    expect(feed(play(cfg), [call('power'), { type: 'setRun', runId: null }], cfg).call).toEqual({ type: 'pass' });
    expect(feed(play(cfg), [call('nope')], cfg).call).toEqual({ type: 'pass' });
    const s = step(idle(snapRun(cfg, 'draw'), 2, cfg), [{ type: 'throw', receiverId: 'o1' }], cfg);
    expect(s.ball.status).toBe('held');
  });
});

describe('run blocking', () => {
  it('zone: the line and the tight end each take a man in the box, linemen first', () => {
    const cfg = fullConfig();
    const s = snapRun(cfg, 'insideZone');
    expect(s.line?.mode).toBe('run');
    const a = s.line!.assignments;
    expect(Object.keys(a).sort()).toEqual(['o10', 'o3', 'o6', 'o7', 'o8', 'o9']);
    const dl = s.disks.filter((d) => d.role === 'DL').map((d) => d.id);
    expect(dl.every((id) => Object.values(a).includes(id))).toBe(true);
  });

  it('gap: the back-side guard pulls to the play side', () => {
    const cfg = fullConfig();
    for (const dir of [1, -1] as const) {
      const s = snapRun(cfg, 'power', dir);
      const ol = s.disks.filter((d) => d.role === 'OL').sort((a, b) => (a.pos.x - b.pos.x) * dir);
      const guard = ol[1]!;
      const later = idle(s, 20, cfg);
      expect((disk(later, guard.id).pos.x - guard.pos.x) * dir).toBeGreaterThan(1.2);
    }
  });

  it('the draw pass-sets: the line protects and the QB drops before he hands it off', () => {
    const cfg = fullConfig();
    const s = snapRun(cfg, 'draw');
    expect(s.line?.mode).toBe('pass');
    const later = idle(s, 12, cfg);
    expect(later.ball).toMatchObject({ status: 'held', carrierId: 'o0' });
    expect(disk(later, 'o0').pos.y).toBeLessThan(disk(s, 'o0').pos.y - 0.5);
  });

  it('better run blockers gain more yards', () => {
    const avg = (rb: number) => {
      const ratings: Record<string, object> = {};
      for (let i = 6; i <= 10; i++) ratings[`o${i}`] = { runBlock: rb, strength: rb };
      ratings.o3 = { runBlock: rb, strength: rb };
      const cfg = fullConfig();
      let sum = 0;
      for (let seed = 1; seed <= 30; seed++) {
        sum += runPlay({ config: cfg, setup: { ...SETUP, seed, yardsToGoal: 70, ratings }, inputs: [{ tick: 0, input: call('insideZone', seed % 2 ? 1 : -1) }, { tick: 1, input: { type: 'snap' } }] }).state.result!.yards;
      }
      return sum / 30;
    };
    expect(avg(95)).toBeGreaterThan(avg(15));
  });

  it('linebackers play pass until they read run', () => {
    const cfg = fullConfig({ run: { lbReadMs: 300 } });
    const early = idle(snapRun(cfg, 'insideZone'), 2, cfg);
    const lb = early.disks.find((d) => d.role === 'LB')!.id;
    expect(lineCommands(early, cfg)[lb]).toBeUndefined();
    expect(lineCommands(idle(early, 6, cfg), cfg)[lb]).toBeDefined();
  });
});

describe('the ball carrier', () => {
  const steered = (o: DeepPartial<GameConfig> = {}) => fullConfig({ yac: { carrier: { control: 'player' } }, ...o });
  const handed = (cfg: ResolvedConfig, id = 'insideZone') => {
    let s = snapRun(cfg, id);
    while (!s.yac && s.phase === 'live') s = step(s, [], cfg);
    return s;
  };

  it('with no input he follows the hole he read', () => {
    const cfg = steered();
    let s = handed(cfg);
    const lane = s.yac!.lane!;
    while (s.phase === 'live' && disk(s, 'o5').pos.y < s.losY) s = step(s, [], cfg);
    expect(Math.abs(disk(s, 'o5').pos.x - lane.x)).toBeLessThan(1.5);
  });

  it('the dial steers him, the same input as after a catch', () => {
    const cfg = steered({ defense: { speedMultiplier: 0.01 }, run: { lbReadMs: 99999 } });
    const s = handed(cfg);
    const left = idle(step(s, [{ type: 'steer', x: -1, y: 0.2 }], cfg), 10, cfg);
    const right = idle(step(s, [{ type: 'steer', x: 1, y: 0.2 }], cfg), 10, cfg);
    expect(disk(left, 'o5').pos.x).toBeLessThan(disk(right, 'o5').pos.x - 3);
  });

  it('pursuit takes an angle: aim ahead of a moving runner', () => {
    const cfg = fullConfig();
    const p = pursuitPoint({ x: 10, y: 50 }, { x: 20, y: 40 }, { x: 0, y: 8 }, 9, cfg);
    expect(p.y).toBeGreaterThan(40);
    expect(pursuitPoint({ x: 10, y: 50 }, { x: 20, y: 40 }, { x: 0, y: 0 }, 9, cfg)).toEqual({ x: 20, y: 40 });
  });
});

describe('tackling', () => {
  const cfg = fullConfig();
  const s = play(cfg);
  const tackler = disk(s, 'd4');
  const back = disk(s, 'o5');
  const t = cfg.yac.tackle;

  it('tackles and broken tackles come from ratings', () => {
    expect(tackleChance(tackler, back, cfg)).toBeCloseTo(t.chancePerTick);
    expect(tackleChance({ ...tackler, ratings: { tackling: 100 } }, back, cfg)).toBeCloseTo(Math.min(t.maxChance, t.chancePerTick + t.perTackling));
    expect(tackleChance(tackler, { ...back, ratings: { elusiveness: 100 } }, cfg)).toBeCloseTo(t.chancePerTick - t.perElusiveness);
    expect(tackleChance({ ...tackler, ratings: { tackling: 0, strength: 0 } }, { ...back, ratings: { elusiveness: 100, strength: 100 } }, cfg)).toBeGreaterThanOrEqual(t.minChance);
    expect(tackleChance(tackler, back, fullConfig({ yac: { tackle: { chancePerTick: 0 } } }))).toBe(t.minChance);
  });

  it('forward progress: a strong back falls forward, a strong tackler drives him back', () => {
    expect(fallForward(tackler, back, cfg)).toBeCloseTo(t.fallForwardYds);
    expect(fallForward(tackler, { ...back, ratings: { strength: 100 } }, cfg)).toBeGreaterThan(t.fallForwardYds);
    expect(fallForward({ ...tackler, ratings: { strength: 100 } }, { ...back, ratings: { strength: 0 } }, cfg)).toBeLessThan(0);
    const r = run(cfg, 'insideZone', 4);
    const tackle = events(r).find((e) => e.type === 'tackle');
    if (tackle?.type === 'tackle') expect(r.state.result?.yards).toBeCloseTo(tackle.yards);
  });

  it('fumbles off: none; on, a lost fumble is a turnover', () => {
    // (On by default at a small chance a tackle, so "off" is asked for.)
    const off = fullConfig({ yac: { fumbles: { enabled: false } } });
    for (let seed = 1; seed <= 20; seed++) expect(events(run(off, 'power', seed)).some((e) => e.type === 'fumble')).toBe(false);
    const loose = fullConfig({ yac: { fumbles: { enabled: true, chancePerTackle: 1, offenseRecoveryChance: 0 } } });
    const r = run(loose, 'power', 1);
    expect(r.state.result).toMatchObject({ kind: 'fumbleLost', outcome: 'fumble' });
    expect(events(r).some((e) => e.type === 'fumble')).toBe(true);
  });
});
