import { describe, expect, it } from 'vitest';
import {
  DEFAULT_GAME_CONFIG, createPlay, deepMerge, resolveConfig, runPlay, step,
  type CoverageType, type DeepPartial, type GameConfig, type PlaySetup, type PlayState, type ResolvedConfig, type Stone,
} from '../../src';
import { roundMs, rubFactor, rubTick, trafficFor, tradeChance } from '../../src/sim/next/mn_rubs';

const SETUP: PlaySetup = { seed: 1, down: 1, distance: 10, yardsToGoal: 60 };
const cfg = (coverage: CoverageType, rubs: Record<string, unknown> | null, enabled = true): ResolvedConfig =>
  resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, { defense: { coverage }, next: { mn: { enabled, rubs: rubs ?? { enabled: false } } } } as DeepPartial<GameConfig>));
const call = (playId: string) => [{ tick: 0, input: { type: 'callPlay' as const, playId } }, { tick: 0, input: { type: 'snap' as const } }];
const by = (s: PlayState, id: string): Stone => s.disks.find((d) => d.id === id)!;
const never = { trade: { chance: 0, perAwareness: 0 } }, always = { trade: { chance: 1, max: 1 } };

/** d6 chases o1 across to the right; o4 crosses his way going left, with d8 on him. Everyone else is out of it. */
function crossing(c: ResolvedConfig): PlayState {
  let s = step(createPlay(c, SETUP), [{ type: 'callPlay', playId: 'mesh' }, { type: 'snap' }], c);
  for (let i = 0; i < 24; i++) s = step(s, [], c);
  const x = s.spotX, y = s.losY + 5;
  const at: Record<string, [number, number, number, number]> = { o1: [x + 3, y, 8, 0], d6: [x, y, 8, 0], o4: [x + 1, y + 0.2, -8, 0], d8: [x + 3.5, y + 0.6, -7, 0] };
  const assignments = { ...s.defense.assignments!, d6: { type: 'man' as const, targetId: 'o1' }, d8: { type: 'man' as const, targetId: 'o4' } };
  const { mnRubs: _, ...clean } = s;
  return {
    ...clean,
    // What he has seen: both receivers running the way they run now.
    observed: s.observed.map((o) => ({ ...o, offense: o.offense.map((r) => { const a = at[r.id], t = (o.timeMs - s.timeMs) / 1000; return a ? { ...r, pos: { x: a[0] + a[2] * t, y: a[1] + a[3] * t }, vel: { x: a[2], y: a[3] } } : r; }) })),
    defense: { ...s.defense, assignments },
    mn: { man: { ...s.mn!.man, d6: { targetId: 'o1', side: 1 }, d8: { targetId: 'o4', side: -1 } } },
    disks: s.disks.map((d) => (at[d.id] ? { ...d, pos: { x: at[d.id]![0], y: at[d.id]![1] }, vel: { x: at[d.id]![2], y: at[d.id]![3] }, stunUntilMs: null, path: d.path ? { ...d.path, holdUntilMs: undefined, waypoints: [{ x: x + Math.sign(at[d.id]![2]) * 20, y, speed: 1, breakAtMs: null }], index: 0 } : null } : d)),
  };
}

describe('rubs, off', () => {
  it('its numbers are never read with rubs off, or with the whole feature off', () => {
    const loud = { nearYds: 9, wideYds: 9, crossDeg: 1, round: { slow: 0.1, ms: 900 } };
    for (const cov of ['man', 'cover1', 'zone'] as const) for (const playId of ['mesh', 'slants', 'stick', 'power']) for (let seed = 1; seed <= 4; seed++) {
      const go = (c: ResolvedConfig) => runPlay({ config: c, setup: { ...SETUP, seed }, inputs: call(playId) });
      const a = go(cfg(cov, null)), b = go(cfg(cov, { ...loud, enabled: false }));
      expect(b.log.ticks).toEqual(a.log.ticks);
      expect('mnRubs' in b.state).toBe(false);
      const base = go(resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, { defense: { coverage: cov } } as DeepPartial<GameConfig>)));
      expect(go(cfg(cov, loud, false)).log.ticks).toEqual(base.log.ticks);
    }
  });
  it('zone calls play the same with it on', () => {
    for (const cov of ['zone', 'cover3', 'quarters'] as const) for (const playId of ['mesh', 'slants']) {
      const go = (c: ResolvedConfig) => runPlay({ config: c, setup: SETUP, inputs: call(playId) }).log.ticks;
      expect(go(cfg(cov, {}))).toEqual(go(cfg(cov, null)));
    }
  });
});

describe('rubs, on', () => {
  it('a chaser with a man crossing his way loses ground, and only for a moment', () => {
    const gap = (c: ResolvedConfig) => {
      let s = crossing(c);
      for (let i = 0; i < 8; i++) s = step(s, [], c);
      return by(s, 'o1').pos.x - by(s, 'd6').pos.x;
    };
    const on = cfg('man', never);
    const lost = gap(on) - gap(cfg('man', null));
    expect(lost).toBeGreaterThan(0.3);
    expect(lost).toBeLessThan(1.6);
    const s = rubTick(crossing(on), on), d = by(s, 'd6');
    expect(rubFactor(s, d, on)).toBe(on.next.mn.rubs.round.slow);
    expect(rubFactor({ ...s, timeMs: s.timeMs + 500 }, d, on)).toBe(1);
    // The receivers' own routes are untouched.
    for (const id of ['o1', 'o4']) expect(by(s, id)).toEqual(by(crossing(on), id));
  });
  it('men running side by side, or a man out of the way, are no traffic', () => {
    const c = cfg('man', never), s = crossing(c), d = by(s, 'd6'), man = by(s, 'o1');
    expect(trafficFor(d, man, s.disks, c)?.id).toBe('o4');
    const moved = (over: Partial<Stone>) => s.disks.map((x) => (x.id === 'o4' ? { ...x, ...over } : x));
    expect(trafficFor(d, man, moved({ vel: { x: 8, y: 0 } }), c)).toBeNull();
    expect(trafficFor(d, man, moved({ pos: { x: d.pos.x - 1, y: d.pos.y } }), c)).toBeNull();
    expect(trafficFor(d, man, moved({ pos: { x: d.pos.x + 1, y: d.pos.y + 1.5 } }), c)).toBeNull();
  });
  it('a trade leaves both men covered, one to one, in both records', () => {
    const c = cfg('man', always), before = crossing(c), s = rubTick(before, c);
    expect(s.defense.assignments!.d6).toEqual({ type: 'man', targetId: 'o4' });
    expect(s.defense.assignments!.d8).toEqual({ type: 'man', targetId: 'o1' });
    expect(s.mn!.man.d6!.targetId).toBe('o4');
    expect(s.mn!.man.d8!.targetId).toBe('o1');
    expect(rubFactor(s, by(s, 'd6'), c)).toBe(1);
    expect(before.defense.assignments!.d6).toEqual({ type: 'man', targetId: 'o1' });
  });
  it('whole plays stay one to one, in step with the pairings, and nothing changes hands after the throw', () => {
    const c = cfg('man', always);
    let trades = 0;
    for (const playId of ['slants', 'stick']) for (let seed = 1; seed <= 40; seed++) {
      let s = step(createPlay(c, { ...SETUP, seed }), call(playId).map((i) => i.input), c);
      let was: PlayState['defense']['assignments'] = null, rubs: PlayState['mnRubs'];
      for (let i = 0; i < 300 && s.phase === 'live'; i++) {
        const out = s.ball.status !== 'held';
        s = step(s, [], c);
        const a = s.defense.assignments;
        if (a && was && a !== was) { trades++; expect(out).toBe(false); }
        if (out) expect(s.mnRubs).toBe(rubs);
        was = a;
        rubs = s.mnRubs;
        const men = Object.values(a ?? {}).flatMap((x) => (x.type === 'man' ? [x.targetId] : []));
        expect(new Set(men).size).toBe(men.length);
        for (const [id, m] of Object.entries(s.mn?.man ?? {})) expect(a![id]).toEqual({ type: 'man', targetId: m.targetId });
      }
    }
    expect(trades).toBeGreaterThan(0);
  });
  it('awareness and coverage find the way through, and trade more', () => {
    const c = cfg('man', {}), d = by(crossing(c), 'd6'), smart = { ...d, ratings: { awareness: 95, coverage: 90 } }, lost = { ...d, ratings: { awareness: 10, coverage: 20 } };
    expect(roundMs(smart, c)).toBeLessThan(roundMs(d, c));
    expect(roundMs(lost, c)).toBeGreaterThan(roundMs(d, c));
    expect(tradeChance(smart, smart, c)).toBeGreaterThan(tradeChance(d, d, c));
  });
  it('never trades away a job a coach gave: a guarded receiver stays his', () => {
    const c = cfg('man', always), s = crossing(c);
    // Free to, they trade here.
    expect(rubTick(s, c).defense.assignments).not.toEqual(s.defense.assignments);
    const target = (id: string) => { const a = s.defense.assignments![id]!; return a.type === 'man' ? a.targetId : ''; };
    for (const id of ['d6', 'd8']) {
      const guard = resolveConfig(c, { defense: { duties: { [id]: { kind: 'guard', targetId: target(id) } } } } as DeepPartial<GameConfig>);
      expect(rubTick(s, guard).defense.assignments).toEqual(s.defense.assignments);
    }
  });
  it('leaves the defender a person has out of it', () => {
    const c = cfg('man', always), s = crossing(c);
    for (const id of ['d6', 'd8']) {
      const t = rubTick({ ...s, human: { id, steer: { x: 0, y: 0 }, jump: null, moveReadyMs: 0 } }, c);
      expect(t.defense.assignments![id]).toEqual(s.defense.assignments![id]);
      expect(t.mnRubs?.[id]).toBeUndefined();
    }
  });
  it('replays bit for bit', () => {
    for (const cov of ['man', 'cover1'] as const) for (let seed = 1; seed <= 8; seed++) {
      const go = () => runPlay({ config: cfg(cov, {}), setup: { ...SETUP, seed }, inputs: call('slants') });
      expect(go()).toEqual(go());
    }
  });
});
