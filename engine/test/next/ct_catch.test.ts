/** Catch types (`next.ct`, sim/next/ct_catch.ts): off means off, what each call does, and that a played call replays. */
import { describe, expect, it } from 'vitest';
import { autoCatchCall, CATCH_CALLS, catchPlan, contestantsAt, contestOdds, createPlay, DEFAULT_GAME_CONFIG, diskParams, resolveConfig, resolveContest, step, type CatchCall, type PlayerInput, type PlayState, type ResolvedConfig } from '../../src';
import { catchEdge, gather } from '../../src/sim/next/ct_catch';
import { speedScale } from '../../src/sim/yac';
import { fullConfig } from '../helpers';

const OFF = fullConfig();
const ON = fullConfig({ next: { ct: { enabled: true } } });
const PASSES = DEFAULT_GAME_CONFIG.plays.entries.filter((p) => p.type === 'pass').map((p) => p.id);

/** One snap to its whistle; `call` goes in on the first tick the ball is up. */
function snap(cfg: ResolvedConfig, seed: number, call?: CatchCall): { end: PlayState; states: PlayState[]; log: PlayerInput[][] } {
  let s = createPlay(cfg, { seed, down: 1, distance: 10, yardsToGoal: 60 });
  const log: PlayerInput[][] = [[{ type: 'callPlay', playId: PASSES[seed % PASSES.length]! }, { type: 'snap' }]];
  const states = [s];
  let said = false;
  for (let i = 0; i < 1500 && s.phase !== 'resolved'; i++) {
    const inputs: PlayerInput[] = i === 0 ? log[0]! : [];
    if (call && !said && s.ball.status === 'inFlight') { inputs.push({ type: 'catchCall', call }); said = true; }
    if (i > 0) log.push(inputs);
    s = step(s, inputs, cfg);
    states.push(s);
  }
  return { end: s, states, log };
}

/** A pass about to come down, its receiver running up under it, the nearest defender `gap` yards from it and everyone else far off. */
function arriving(cfg: ResolvedConfig, gap: number, deep = 5, seed = 1, now?: PlayState): PlayState {
  const s = now ?? createPlay(cfg, { seed, down: 1, distance: 10, yardsToGoal: 60 });
  const to = { x: 25, y: s.losY + deep };
  const id = s.disks.find((d) => d.role === 'WR')!.id, man = s.disks.find((d) => d.role === 'CB')!.id;
  return {
    ...s, phase: 'live', snapTimeMs: s.timeMs,
    disks: s.disks.map((d) => ({ ...d, vel: { x: 0, y: d.id === id ? 6 : 0 }, pos: d.id === id ? { x: to.x, y: to.y - 1.2 } : d.id === man ? { x: to.x + gap, y: to.y } : { x: 2, y: s.losY - 20 } })),
    ball: { status: 'inFlight', from: { x: 25, y: s.losY - 7 }, to, targetId: id, style: cfg.qb.defaultThrowStyle, lateral: null, launchMs: s.timeMs - 900, arriveMs: s.timeMs + 300 },
  };
}

describe('catch types', () => {
  it('off: a snap is the same, tick for tick, whatever was called', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const plain = snap(OFF, seed), asked = snap(OFF, seed, 'high');
      expect(asked.states).toEqual(plain.states);
      expect(plain.states.some((s) => s.catchCall || s.events.some((e) => e.type === 'catchCall'))).toBe(false);
    }
  });

  it('on: nothing changes before the pass is up', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const a = snap(OFF, seed).states, b = snap(ON, seed).states;
      const up = b.findIndex((s) => s.ball.status === 'inFlight');
      expect(up).not.toBe(0);
      expect(b.slice(0, up < 0 ? undefined : up)).toEqual(a.slice(0, up < 0 ? undefined : up));
    }
  });

  it('on: the same inputs replay to the same end, state for state', () => {
    for (const call of CATCH_CALLS) {
      const { end, log } = snap(ON, 21, call);
      let s = createPlay(ON, { seed: 21, down: 1, distance: 10, yardsToGoal: 60 });
      for (const inputs of log) s = step(s, inputs, ON);
      expect(s).toEqual(end);
    }
  });

  it('picks for himself: up for a deep ball with a man on him, secure a short one or before a hit, run when alone', () => {
    const pick = (gap: number, deep: number) => { const s = arriving(ON, gap, deep); return autoCatchCall(s, s.ball.status === 'inFlight' ? s.ball.to : s.disks[0]!.pos, ON); };
    expect([pick(1, 20), pick(1, 5), pick(3, 20), pick(9, 20)]).toEqual(['high', 'secure', 'secure', 'run']);
  });

  it('the last call in time stands; one too late does not; the next throw starts over', () => {
    const LATE = fullConfig({ next: { ct: { enabled: true, lateMs: 200 } } });
    let s = step(arriving(ON, 1), [{ type: 'catchCall', call: 'run' }], LATE);
    expect(catchPlan(s, ON)).toMatchObject({ call: 'run', by: 'person' });
    s = step(s, [{ type: 'catchCall', call: 'high' }], LATE);
    expect(catchPlan(s, ON)!.call).toBe('high');
    while (s.ball.status === 'inFlight' && s.ball.arriveMs - s.timeMs >= LATE.next.ct.lateMs) s = step(s, [], LATE);
    expect(catchPlan(step(s, [{ type: 'catchCall', call: 'secure' }], LATE), ON)!.call).toBe('high');
    const again = { ...s, ball: { ...s.ball, launchMs: s.timeMs } } as PlayState;
    expect(catchPlan(again, ON)!.by).toBe('auto');
  });

  const rate = (gap: number, call: CatchCall, deep = 15): { caught: number; kept: number } => {
    let caught = 0, kept = 0;
    const base = arriving(ON, gap, deep);
    for (let seed = 1; seed <= 400; seed++) {
      let s: PlayState = { ...base, rng: seed * 7919 };
      s = step(s, [{ type: 'catchCall', call }], ON);
      while (s.phase === 'live' && s.ball.status === 'inFlight') s = step(s, [], ON);
      const e = s.events.find((x) => x.type === 'catch');
      if (!e || e.type !== 'catch') continue;
      caught++;
      const r = s.disks.find((d) => d.id === e.receiverId)!;
      kept += Math.hypot(r.vel.x, r.vel.y);
    }
    return { caught: caught / 400, kept: kept / Math.max(1, caught) };
  };

  it('against a man: going up catches the most, running the least; what it costs is speed after it', () => {
    const [high, secure, run] = (['high', 'secure', 'run'] as const).map((c) => rate(1.2, c));
    expect(high!.caught).toBeGreaterThan(secure!.caught + 0.03);
    expect(secure!.caught).toBeGreaterThan(run!.caught + 0.03);
    expect(high!.kept).toBeLessThan(secure!.kept * 0.6);
    expect(secure!.kept).toBeLessThan(run!.kept * 0.8);
  });

  it('alone: securing it drops the fewest', () => {
    const alone = arriving(ON, 20, 15), to = (alone.ball as { to: { x: number; y: number } }).to;
    const drop = (call: CatchCall) => {
      const { ground, ...edge } = catchEdge(alone, { receiverId: (alone.ball as { targetId: string }).targetId, call, by: 'person' }, to, ON);
      const flight = { from: { x: 25, y: alone.losY - 7 }, style: ON.qb.defaultThrowStyle, catchEdge: { ...edge, ground } };
      return contestOdds(contestantsAt(alone, to, ON, null, flight), ON, ground).ground;
    };
    expect(drop('secure')).toBeLessThan(drop('run') * 0.8);
    expect(drop('run')).toBeLessThan(drop('high'));
  });

  it('a ball he can’t reach is no easier or harder for a defender; going up reaches further', () => {
    const s = arriving(ON, 1, 15), to = (s.ball as { to: { x: number; y: number } }).to, me = (s.ball as { targetId: string }).targetId;
    const off = (yds: number) => ({ ...s, disks: s.disks.map((d) => (d.id === me ? { ...d, pos: { x: to.x - yds, y: to.y } } : d)) });
    expect(catchEdge(off(12), { receiverId: me, call: 'secure', by: 'person' }, to, ON).ground).toBe(0);
    const reach = Math.min(diskParams(ON, s.disks.find((d) => d.id === me)!).catchRadiusYds, ON.resolution.incompleteRadiusYds);
    const scaleOf = (call: CatchCall) => catchEdge(s, { receiverId: me, call, by: 'person' }, to, ON).reachScale;
    const between = (reach * (scaleOf('high') + scaleOf('secure'))) / 2;
    const inIt = (call: CatchCall) => { const o = off(between); return contestantsAt(o, to, ON, null, { from: { x: 25, y: s.losY - 7 }, style: ON.qb.defaultThrowStyle, catchEdge: catchEdge(o, { receiverId: me, call, by: 'person' }, to, ON) }).some((c) => c.id === me); };
    expect([inIt('high'), inIt('secure')]).toEqual([true, false]);
  });

  it('he gathers himself: his top speed is held for a while, apart from an arm tackle’s; nobody else is slowed', () => {
    const s = arriving(ON, 20, 15), me = (s.ball as { targetId: string }).targetId, other = s.disks.find((d) => d.role === 'TE')!.id;
    const held = (id: string): PlayState => ({ ...s, ball: { status: 'held', carrierId: id }, yac: { kind: 'catch', lane: null, carrierId: id, catchMs: s.timeMs, catchYards: 15, targetId: me, odds: 1, bestY: s.losY + 15, bestMs: s.timeMs } });
    const plan = { receiverId: me, call: 'high', by: 'auto' } as const, H = ON.next.ct.calls.high;
    const g = gather(held(me), plan, ON), d = g.disks.find((x) => x.id === me)!;
    const scale = (at: number) => speedScale(d, at, ON, g.yac) / speedScale(d, at, ON, held(me).yac);
    expect(scale(s.timeMs + H.gatherMs - 1)).toBeCloseTo(H.speedShare);
    expect(scale(s.timeMs + H.gatherMs)).toBe(1);
    expect(g.yac!.armSlow).toBeUndefined();
    const theirs = held(other);
    expect(gather(theirs, plan, ON)).toBe(theirs);
  });

  it('where the nearest man simply takes it, there is no catch type', () => {
    expect(catchPlan(arriving(ON, 1), fullConfig({ next: { ct: { enabled: true } }, resolution: { winner: 'nearest' } }))).toBeNull();
  });

  it('height counts going up, and only then', () => {
    const s = arriving(ON, 1, 15);
    const me = s.disks.find((d) => d.role === 'WR')!.id;
    const tall = (heightIn: number): PlayState => ({ ...s, disks: s.disks.map((d) => (d.id === me ? { ...d, body: { heightIn, weightLb: 200 } } : d)) });
    const edge = (h: number, call: CatchCall) => { const t = tall(h); return catchEdge(t, { receiverId: me, call, by: 'auto' }, (t.ball as { to: { x: number; y: number } }).to, ON).bonus; };
    expect(edge(78, 'high')).toBeGreaterThan(edge(70, 'high'));
    expect(edge(78, 'secure')).toBe(edge(70, 'secure'));
    expect(edge(200, 'high')).toBe(edge(110, 'high'));
  });

  it('the edge is his alone, and none leaves the contest as it was', () => {
    const s = arriving(ON, 1, 15), to = (s.ball as { to: { x: number; y: number } }).to;
    const flight = { from: { x: 25, y: s.losY - 7 }, style: ON.qb.defaultThrowStyle };
    const me = s.disks.find((d) => d.role === 'WR')!.id;
    const edge = { id: me, bonus: 0.5, reachScale: 1, ground: 0 };
    const [a, b] = [contestantsAt(s, to, ON, null, flight), contestantsAt(s, to, ON, null, { ...flight, catchEdge: edge })];
    expect(b.filter((c) => c.id !== me)).toEqual(a.filter((c) => c.id !== me));
    expect(b.find((c) => c.id === me)!.bonus! - a.find((c) => c.id === me)!.bonus!).toBeCloseTo(0.5);
    expect(resolveContest(s, to, resolveConfig(DEFAULT_GAME_CONFIG), null, { ...flight, catchEdge: { ...edge, bonus: 0 } })).toEqual(resolveContest(s, to, resolveConfig(DEFAULT_GAME_CONFIG), null, flight));
  });
});
