import { describe, expect, it } from 'vitest';
import { runPlay, type DeepPartial, type GameConfig, type PlayState, type ResolvedConfig, type ScheduledInput, type Stone, type Vec } from '../../src';
import { visionAim } from '../../src/sim/next/pu_vision';
import { SETUP, fullConfig, play } from '../helpers';

// How an engine-run carrier picks his way through the chase (config.next.pu.vision).
const on = fullConfig({ next: { pu: { enabled: true } } });
const V = on.next.pu.vision;

type Man = { at: Vec; vel?: Vec; patch?: Partial<Stone> };
/** The carrier at `at` running at `vel` with these defenders round him. */
function field(men: Man[], o: { at?: Vec; vel?: Vec; awareness?: number; cfg?: ResolvedConfig } = {}): { state: PlayState; c: Stone } {
  const cfg = o.cfg ?? on, s = play(cfg, { ...SETUP, yardsToGoal: 70 });
  const rb = s.disks.find((d) => d.role === 'RB')!, defs = s.disks.filter((d) => d.side === 'defense');
  const c: Stone = { ...rb, pos: o.at ?? { x: 26, y: 40 }, vel: o.vel ?? { x: 0, y: 8 }, path: null, ratings: o.awareness === undefined ? {} : { awareness: o.awareness } };
  const disks = [c, ...men.map((m, i): Stone => ({ ...defs[i]!, id: `d${i}`, role: 'S', pos: m.at, vel: m.vel ?? { x: 0, y: 0 }, ratings: {}, ...m.patch }))];
  return { c, state: { ...s, phase: 'live', timeMs: 5000, snapTimeMs: 0, disks, line: null, ball: { status: 'held', carrierId: c.id }, yac: { kind: 'catch', lane: null, carrierId: c.id, catchMs: 4000, catchYards: 5, targetId: c.id, odds: null, bestY: 40, bestMs: 5000 } } };
}
/** The way he picks: how far across he goes for a yard's run, + to his right. */
const across = (men: Man[], o: Parameters<typeof field>[1] = {}): number => {
  const { state, c } = field(men, o), p = visionAim(c, state, o.cfg ?? on)!;
  return (p.x - c.pos.x) / on.yac.carrier.lookaheadYds;
};

describe('where he runs', () => {
  it('nobody near: straight upfield', () => {
    expect(across([])).toBeCloseTo(0, 6);
    expect(across([{ at: { x: 26, y: 20 } }])).toBeCloseTo(0, 6);
  });
  it('away from the man in his way, to the open side', () => {
    expect(across([{ at: { x: 25.4, y: 43.5 } }])).toBeGreaterThan(0.1);
    expect(across([{ at: { x: 26.6, y: 43.5 } }])).toBeLessThan(-0.1);
  });
  it('cuts back behind a man who has overrun him, not behind one who is still square', () => {
    // Level with each other in front: the left one is flying left (over-running), the right one squares up.
    const men = (left: Vec): Man[] => [{ at: { x: 23.5, y: 44.5 }, vel: left }, { at: { x: 28.5, y: 44.5 }, vel: { x: 0, y: -1.2 } }];
    const blind = fullConfig({ next: { pu: { enabled: true, vision: { wrongWaySPerRad: 0 } } } });
    const flying = { x: -8, y: 2 };
    expect(across(men(flying))).toBeLessThan(across(men(flying), { cfg: blind }));
  });
  it('the sideline is a tackler too: beside it he won\'t swing as wide as he would in the open', () => {
    const width = on.sport.field.widthYds;
    // The same man, to his left and in front: in the open he goes round him to the right.
    const open = across([{ at: { x: 25, y: 44 } }], { at: { x: 26, y: 40 } });
    expect(open).toBeGreaterThan(0.1);
    expect(across([{ at: { x: width - 1.8, y: 44 } }], { at: { x: width - 0.8, y: 40 } })).toBeLessThan(open);
    expect(across([], { at: { x: width - 1, y: 40 }, vel: { x: 4, y: 6 } })).toBeLessThanOrEqual(0.2);
  });
  it('a man on his heels doesn\'t blind him to the one ahead', () => {
    const ahead: Man = { at: { x: 26.6, y: 43.5 } };
    expect(Math.abs(across([ahead]))).toBeGreaterThan(0.1);
    expect(across([ahead, { at: { x: 26, y: 38.6 }, vel: { x: 0, y: 8 } }])).toBeCloseTo(across([ahead]), 6);
  });
  it('and nor does one a step short of him', () => {
    const ahead: Man = { at: { x: 26.6, y: 43.5 } };
    for (const back of [1.8, 2, 2.3]) expect(across([ahead, { at: { x: 26, y: 40 - back }, vel: { x: 0, y: 8 } }])).toBeCloseTo(across([ahead]), 6);
  });
  it('a goal line he reaches first: he dives, though going round the man would cost him nothing else', () => {
    const goal = play(on, { ...SETUP, yardsToGoal: 70 }).losY + 70;
    // The man beyond the goal line meets him just after he scores; in the open field he would go round him.
    const man = (y: number): Man[] => [{ at: { x: 26.2, y: y + 5 }, vel: { x: 0, y: -4 } }];
    expect(Math.abs(across(man(goal - 0.5), { at: { x: 26, y: goal - 0.5 } }))).toBeLessThan(1e-6);
    expect(Math.abs(across(man(60), { at: { x: 26, y: 60 } }))).toBeGreaterThan(0.1);
  });
  it('the two sidelines are the same', () => {
    const width = on.sport.field.widthYds, mid = width / 2;
    for (const off of [0.6, 1.2, 1.8, 3]) for (const men of [[], [{ x: 2, y: 4 }], [{ x: -1, y: 5 }, { x: 4, y: 3 }]]) {
      const set = (side: 1 | -1): number => side * across(men.map((m) => ({ at: { x: mid + side * (mid - off - m.x), y: 40 + m.y } })), { at: { x: mid + side * (mid - off), y: 40 }, vel: { x: side * 2, y: 7 } });
      expect(Math.abs(set(1) - set(-1))).toBeLessThan(1e-6);
    }
  });
  it('keeps a yard off the sideline', () => {
    const width = on.sport.field.widthYds, tight = fullConfig({ next: { pu: { enabled: true, vision: { edgeYds: 0 } } } });
    const at = { x: width - 2.4, y: 40 }, vel = { x: 5, y: 6 };
    expect(across([], { at, vel })).toBeLessThanOrEqual(across([], { at, vel, cfg: tight }));
    expect([1.6, 2, 2.4, 3, 4].some((d) => across([{ at: { x: width - d - 0.6, y: 43.5 } }], { at: { x: width - d, y: 40 } }) < across([{ at: { x: width - d - 0.6, y: 43.5 } }], { at: { x: width - d, y: 40 }, cfg: tight }) - 1e-6)).toBe(true);
  });
  it('a man locked in a block at the line is no threat', () => {
    const at = { x: 26.6, y: 43.5 }, { state, c } = field([{ at }]);
    const line = { mode: 'run' as const, rushers: ['d0'], assignments: {}, engagements: [{ rusherId: 'd0', blockerIds: ['o1'], contact: at, sinceMs: 0, drive: null }], freeUntil: {} };
    const p = visionAim(c, { ...state, line, yac: { ...state.yac!, kind: 'run' } }, on)!;
    expect(p.x).toBeCloseTo(c.pos.x, 6);
  });
  it('goes round a man closing on him from just off his line: that is what being met square costs', () => {
    const head = [{ at: { x: 26.4, y: 44 }, vel: { x: 0, y: -4 } }];
    expect(across(head)).toBeLessThan(-0.1);
    expect(across(head, { cfg: fullConfig({ next: { pu: { enabled: true, vision: { squareYds: 0 } } } }) })).toBeCloseTo(0, 6);
  });
  it('a man blocked, stunned or waiting is no threat', () => {
    const at = { x: 26.6, y: 43.5 };
    expect(Math.abs(across([{ at }]))).toBeGreaterThan(0.1);
    for (const patch of [{ block: { withId: 'x', untilMs: 9000 } }, { stunUntilMs: 9000 }, { dormant: true as const }]) expect(across([{ at, patch }])).toBeCloseTo(0, 6);
  });
  it('a better reader sees the man further off', () => {
    const far: Man[] = [{ at: { x: 26.5, y: 40 + V.sightYds + 1.5 }, vel: { x: 0, y: -7 } }];
    expect(across(far, { awareness: 5 })).toBeCloseTo(0, 6);
    expect(Math.abs(across(far, { awareness: 99 }))).toBeGreaterThan(0.1);
  });
});

describe('when it is used', () => {
  const inputs: ScheduledInput[] = [{ tick: 0, input: { type: 'setRun', runId: 'outsideZone', dir: 1 } }, { tick: 1, input: { type: 'snap' } }];
  const run = (over: DeepPartial<GameConfig>, seed: number, steer = false): string => {
    const cfg = fullConfig(over);
    return JSON.stringify(runPlay({ config: cfg, setup: { ...SETUP, seed, yardsToGoal: 70 }, inputs: steer ? [...inputs, { tick: 30, input: { type: 'steer', x: 0.3, y: 1 } }] : inputs }).state);
  };
  const SEEDS = [1, 2, 3, 4, 5, 6];
  it('off with the feature off, whatever its numbers say', () => {
    const { state, c } = field([]);
    expect(visionAim(c, state, fullConfig())).toBeNull();
    for (const s of SEEDS) expect(run({ next: { pu: { vision: { waysEachSide: 1, sightYds: 40, squareYds: 9, turnYdsPerRad: 0, freeYds: 9, edgeYds: 6 } } } }, s)).toBe(run({}, s));
  });
  it('replays bit for bit and changes an engine-run carrier\'s run', () => {
    const with_ = { next: { pu: { enabled: true } } }, without = { next: { pu: { enabled: true, vision: { enabled: false } } } };
    for (const s of SEEDS) expect(run(with_, s)).toBe(run(with_, s));
    expect(SEEDS.some((s) => run(with_, s) !== run(without, s))).toBe(true);
  });
  it('a person\'s carrier never uses it', () => {
    const person = (enabled: boolean): DeepPartial<GameConfig> => ({ yac: { carrier: { control: 'player' } }, next: { pu: { enabled: true, vision: { enabled } } } });
    for (const s of SEEDS) for (const steer of [false, true]) expect(run(person(true), s, steer)).toBe(run(person(false), s, steer));
  });
});
