import { describe, expect, it } from 'vitest';
import { distance, runPlay, step, type DeepPartial, type GameConfig, type PlayState, type ResolvedConfig, type ScheduledInput, type Stone } from '../../src';
import { chasersOf, meetS, pursuitPlan, pursuitReactMs, type PursuitJob } from '../../src/sim/next/pu_pursuit';
import { SETUP, fullConfig, play } from '../helpers';

// Team pursuit (docs/away/queue.md, lane PU): off by default; on, the free defenders share out the carrier.
const base = fullConfig();
const ON: DeepPartial<GameConfig> = { next: { pu: { enabled: true } } };
const on = fullConfig(ON);
const P = on.next.pu;

type V = { x: number; y: number };
type Man = { at: V; vel?: V; awareness?: number; patch?: Partial<Stone> };

/** An open field: the carrier at (26, 40) running at `vel`, and these free defenders (d0, d1, ...). */
function field(cfg: ResolvedConfig, vel: V, men: Man[], at: V = { x: 26, y: 40 }): PlayState {
  const s = play(cfg, { ...SETUP, yardsToGoal: 70 });
  const rb = s.disks.find((d) => d.role === 'RB')!;
  const defs = s.disks.filter((d) => d.side === 'defense');
  const c: Stone = { ...rb, pos: at, vel, path: null };
  const disks = [c, ...men.map((m, i): Stone => ({ ...defs[i]!, id: `d${i}`, role: 'S', home: m.at, pos: m.at, vel: m.vel ?? { x: 0, y: 0 }, ratings: m.awareness === undefined ? {} : { awareness: m.awareness }, ...m.patch }))];
  const timeMs = 5000;
  // He has been running this way for a while: every defender has seen it.
  const observed = Array.from({ length: 20 }, (_, i) => {
    const ago = (19 - i) * cfg.sim.tickMs;
    return { timeMs: timeMs - ago, offense: [{ id: c.id, pos: { x: at.x - (vel.x * ago) / 1000, y: at.y - (vel.y * ago) / 1000 }, vel }], ball: { status: 'held' as const, carrierId: c.id } };
  });
  return {
    ...s, phase: 'live', timeMs, snapTimeMs: 0, disks, observed, line: null, ball: { status: 'held', carrierId: c.id },
    yac: { kind: 'catch', lane: null, carrierId: c.id, catchMs: 4000, catchYards: 5, targetId: c.id, odds: null, bestY: at.y, bestMs: timeMs },
  };
}
const planOf = (s: PlayState, cfg = on, person?: string) => pursuitPlan(s, chasersOf(s, cfg), person, cfg)!;
const jobsOf = (s: PlayState, person?: string): Record<string, PursuitJob> => ({ ...planOf(s, on, person).jobs });
const pointOf = (s: PlayState, id: string, cfg = on): V & { speed: number } => {
  const c = planOf(s, cfg).commands[id]!;
  if (c.type !== 'seek') throw new Error(c.type);
  return { ...c.point, speed: c.speed };
};
const UP = { x: 0, y: 8 };

const runInputs: ScheduledInput[] = [{ tick: 0, input: { type: 'setRun', runId: 'outsideZone', dir: 1 } }, { tick: 1, input: { type: 'snap' } }];
const passInputs: ScheduledInput[] = [{ tick: 1, input: { type: 'snap' } }];
const played = (cfg: ResolvedConfig, seed: number, inputs: ScheduledInput[]): string => JSON.stringify(runPlay({ config: cfg, setup: { ...SETUP, seed, yardsToGoal: 70 }, inputs }).state);

describe('off means off', () => {
  it('is off by default, and every other number in the slot is then never read', () => {
    expect(base.next.pu.enabled).toBe(false);
    const odd = fullConfig({ next: { pu: { read: { reckon: 0, horizonS: 0.1 }, last: { overYds: 30 }, cutback: { behindYds: 20 }, lane: { fanYds: 20 } } } });
    for (const seed of [1, 2, 3, 4, 5, 6]) for (const inputs of [runInputs, passInputs]) expect(played(odd, seed, inputs)).toBe(played(base, seed, inputs));
  });
  it('leaves nothing on the state', () => {
    expect(played(base, 3, runInputs)).not.toContain('"pursuit"');
  });
});

describe('on', () => {
  it('replays bit for bit, and plays differently from off', () => {
    let differ = 0;
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const a = played(on, seed, runInputs);
      expect(played(on, seed, runInputs)).toBe(a);
      if (a !== played(base, seed, runInputs)) differ++;
    }
    expect(differ).toBeGreaterThan(0);
  });
  it('gives every free defender exactly one job: one force, one squeeze, one last man', () => {
    const s = field(on, UP, [{ at: { x: 18, y: 50 } }, { at: { x: 33, y: 49 } }, { at: { x: 26, y: 62 } }, { at: { x: 10, y: 45 } }, { at: { x: 24, y: 34 } }]);
    const jobs = jobsOf(s);
    expect(Object.keys(jobs).sort()).toEqual(['d0', 'd1', 'd2', 'd3', 'd4']);
    const count = (j: PursuitJob): number => Object.values(jobs).filter((x) => x === j).length;
    expect([count('force'), count('squeeze'), count('last')]).toEqual([1, 1, 1]);
    expect(jobs['d2']).toBe('last');
    // Straight upfield there is no backside.
    expect(count('cutback')).toBe(0);
  });
});

describe('the angle', () => {
  it('meetS solves the meeting: the distances agree at that time, and a man outrun gets null', () => {
    const from = { x: 40, y: 50 }, pos = { x: 26, y: 40 }, vel = { x: 2, y: 7 };
    const t = meetS(from, pos, vel, 8, 1.5)!;
    expect(distance(from, { x: pos.x + vel.x * t, y: pos.y + vel.y * t })).toBeCloseTo(8 * t + 1.5, 6);
    expect(meetS({ x: 26, y: 30 }, pos, { x: 0, y: 9 }, 8, 1)).toBeNull();
    expect(meetS({ x: 26, y: 40.5 }, pos, vel, 8, 1)).toBe(0);
    // The same speed as him: caught from in front, never from behind.
    expect(meetS({ x: 26, y: 50 }, pos, { x: 0, y: 8 }, 8, 0)).toBeCloseTo(0.625, 6);
    expect(meetS({ x: 26, y: 30 }, pos, { x: 0, y: 8 }, 8, 0)).toBeNull();
  });
  it('a man who reads well aims at where he is now, a poor reader behind him; and he sees a cut sooner', () => {
    const men = (awareness: number): Man[] => [{ at: { x: 40, y: 46 }, awareness }, { at: { x: 26, y: 70 } }];
    const smart = field(on, UP, men(99)), slow = field(on, UP, men(10));
    expect(planOf(smart).jobs['d0']).toBe('force');
    expect(pointOf(smart, 'd0').y).toBeGreaterThan(pointOf(slow, 'd0').y + 0.5);
    expect(pursuitReactMs(smart.disks[1]!, smart, on)).toBeLessThan(pursuitReactMs(slow.disks[1]!, slow, on));
  });
  it('a cut is chased on the old line until he has seen it', () => {
    const s = field(on, { x: 6, y: 5 }, [{ at: { x: 36, y: 46 } }, { at: { x: 26, y: 70 } }]);
    const cut: PlayState = { ...s, disks: s.disks.map((d) => (d.side === 'offense' ? { ...d, vel: { x: -6, y: 5 } } : d)) };
    expect(pointOf(cut, 'd0').x).toBeCloseTo(pointOf(s, 'd0').x, 6);
  });
});

describe('the team', () => {
  it('the squeeze comes from the other side of the force', () => {
    // d1 and d2 are as near as each other; d1 is on the force's side.
    const s = field(on, UP, [{ at: { x: 30, y: 45 } }, { at: { x: 35, y: 46 } }, { at: { x: 17, y: 46 } }, { at: { x: 26, y: 70 } }]);
    const jobs = jobsOf(s);
    expect(jobs).toMatchObject({ d0: 'force', d1: 'lane', d2: 'squeeze', d3: 'last' });
    expect(pointOf(s, 'd0').x).toBeGreaterThan(26);
    expect(pointOf(s, 'd2').x).toBeLessThan(26);
  });
  it('the backside man stays behind the flow, more the better he reads; the poor one gives it up', () => {
    const vel = { x: 6, y: 5 };
    const at = (awareness: number) => field(on, vel, [{ at: { x: 34, y: 45 } }, { at: { x: 20, y: 46 }, awareness }, { at: { x: 30, y: 70 } }]);
    expect(jobsOf(at(50))['d1']).toBe('cutback');
    const lag = (awareness: number): number => {
      const s = at(awareness), flat = fullConfig({ next: { pu: { enabled: true, cutback: { behindYds: 0 } } } });
      return pointOf(s, 'd1', flat).x - pointOf(s, 'd1').x;
    };
    expect(lag(99)).toBeGreaterThan(lag(50));
    expect(lag(50)).toBeCloseTo(P.cutback.behindYds * P.cutback.averageShare, 6);
    expect(lag(0)).toBeCloseTo(0, 6);
  });
  it('men who can\'t catch him fan out: no two aim at the same spot', () => {
    const s = field(on, { x: 0, y: 9.5 }, [{ at: { x: 24, y: 30 } }, { at: { x: 26, y: 30 } }, { at: { x: 28, y: 30 } }, { at: { x: 27, y: 28 } }, { at: { x: 26, y: 66 } }]);
    const pts = ['d0', 'd1', 'd2', 'd3'].map((id) => pointOf(s, id));
    for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) expect(distance(pts[i]!, pts[j]!)).toBeGreaterThan(0.5);
  });
  it('a person\'s defender counts as a job and gets no command', () => {
    const s = field(on, UP, [{ at: { x: 30, y: 45 } }, { at: { x: 20, y: 48 } }, { at: { x: 26, y: 70 } }]);
    const p = planOf(s, on, 'd0');
    expect(p.jobs['d0']).toBe('force');
    expect(p.commands['d0']).toBeUndefined();
    expect(p.jobs['d1']).toBe('squeeze');
    expect(p.commands['d1']).toBeDefined();
  });
  it('blocked, waiting and stunned men: no job, no job, and a trailing lane', () => {
    const s = field(on, UP, [
      { at: { x: 30, y: 45 }, patch: { block: { withId: 'x', untilMs: 9000 } } },
      { at: { x: 22, y: 45 }, patch: { dormant: true } },
      { at: { x: 26, y: 44 }, patch: { stunUntilMs: 9000 } },
      { at: { x: 20, y: 47 } },
      { at: { x: 26, y: 70 } },
    ]);
    expect(jobsOf(s)).toEqual({ d2: 'lane', d3: 'force', d4: 'last' });
  });
  it('two men equally near don\'t swap the job from tick to tick', () => {
    const s = field(on, UP, [{ at: { x: 31, y: 46 } }, { at: { x: 21, y: 46 } }, { at: { x: 26, y: 70 } }]);
    const held: PlayState = { ...s, defense: { ...s.defense, pursuit: { d1: 'force', d0: 'squeeze', d2: 'last' } } };
    expect(jobsOf(held)).toMatchObject({ d1: 'force', d0: 'squeeze' });
  });
});

describe('the last man', () => {
  const alone = (helper: Man, gap = 6): PlayState => field(on, UP, [{ at: { x: 26, y: 40 + gap } }, helper]);
  it('alone with help coming he gives ground, slower than he can run, shading the carrier back to his help', () => {
    const s = alone({ at: { x: 33, y: 39 }, vel: { x: -3, y: 7 } });
    // A helper beside the carrier, in his reach within the time the last man will wait but not yet there.
    const fast = fullConfig({ next: { pu: { enabled: true, last: { helpS: 3 } } }, defense: { speedMultiplier: 1.2 } });
    expect(planOf(s, fast).jobs).toMatchObject({ d0: 'last' });
    const p = pointOf(s, 'd0', fast);
    expect(p.y).toBeGreaterThan(46);
    expect(p.x).toBeLessThan(26);
    expect(p.speed).toBeLessThan(pointOf(s, 'd1', fast).speed);
  });
  it('nobody is last while a teammate still reading the run is behind him', () => {
    const s = field(on, UP, [{ at: { x: 28, y: 46 } }, { at: { x: 26, y: 60 } }]);
    expect(pursuitPlan(s, chasersOf(s, on).filter((d) => d.id === 'd0'), undefined, on)!.jobs).toEqual({ d0: 'force' });
    expect(jobsOf(s)).toEqual({ d0: 'force', d1: 'last' });
  });
  it('with no help coming he makes the tackle', () => {
    const s = alone({ at: { x: 26, y: 20 } });
    expect(pointOf(s, 'd0').y).toBeLessThan(46.01);
  });
  it('with his goal line behind him he makes the tackle', () => {
    const near = { x: 26, y: 0 };
    const s0 = play(on, { ...SETUP, yardsToGoal: 70 });
    near.y = s0.losY + 70 - 6;
    const s = field(on, UP, [{ at: { x: 26, y: near.y + 3.5 } }, { at: { x: 33, y: near.y } }], near);
    expect(pointOf(s, 'd0').y).toBeLessThan(near.y + 3.6);
  });
});

describe('played out', () => {
  it('a snap stepped with it on keeps a job for every chaser each tick and never one for a blocked man', () => {
    let s = play(on, { ...SETUP, seed: 9, yardsToGoal: 70 }), saw = 0;
    s = step(s, [{ type: 'setRun', runId: 'outsideZone', dir: 1 }], on);
    s = step(s, [{ type: 'snap' }], on);
    for (let i = 0; i < 400 && s.phase === 'live'; i++) {
      const free = s.yac ? chasersOf(s, on).map((d) => d.id).sort() : null;
      s = step(s, [], on);
      if (free?.length) (saw++, expect(Object.keys(s.defense.pursuit ?? {}).sort()).toEqual(free));
    }
    expect(saw).toBeGreaterThan(5);
  });
});
