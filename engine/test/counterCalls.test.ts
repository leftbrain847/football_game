import { describe, expect, it } from 'vitest';
import {
  COVERAGE_TYPES,
  DEFAULT_DEFENSE,
  DEFAULT_DEFENSE_CALLER,
  assignCoverage,
  boxSafetyOf,
  callDefense,
  deepMerge,
  defenseLayer,
  observedAt,
  rushersOf,
  type CoverageType,
  type DeepPartial,
  type GameConfig,
  type PlayState,
  type ResolvedConfig,
} from '../src';
import { SETUP, feed, fullConfig, idle, play } from './helpers';

/** The default 11 on 11 with one call (nickel, no blitz). */
const called = (coverage: CoverageType, over: DeepPartial<GameConfig> = {}): ResolvedConfig =>
  fullConfig(deepMerge(defenseLayer({ packageId: 'nickel', coverage, blitzers: 0 }) as DeepPartial<GameConfig>, over));

const snapped = (cfg: ResolvedConfig, input: { type: 'callPlay'; playId: string } | { type: 'setRun'; runId: string; dir: 1 | -1 }): PlayState =>
  feed(feed(play(cfg, { ...SETUP, yardsToGoal: 70 }), [input], cfg), [{ type: 'snap' }], cfg);

const underneath = (s: PlayState, cfg: ResolvedConfig) =>
  Object.entries(assignCoverage(s, observedAt(s, 0), cfg)).flatMap(([id, a]) => (a.type === 'zone' && !a.deep ? [{ id, a }] : []));

describe('counter calls: each a shell played with a technique or its own rules', () => {
  it('every call has a shell and a weight in the coordinator; the six shells play as before', () => {
    for (const c of COVERAGE_TYPES) {
      expect(DEFAULT_DEFENSE.calls[c], c).toBeDefined();
      const w = (['short', 'medium', 'long'] as const).reduce((a, b) => a + DEFAULT_DEFENSE_CALLER.coverage[b][c], 0);
      expect(w, c).toBeGreaterThan(0);
    }
    for (const c of ['zone', 'cover3', 'man', 'hybrid', 'cover1', 'quarters'] as const) {
      expect(DEFAULT_DEFENSE.calls[c]).toEqual({ shell: c, trap: false, runBlitz: false, tampa: false, poach: false, rules: {} });
    }
  });

  it('the coordinator calls every counter call on some snaps', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 600; seed++) seen.add(callDefense({ down: 1 + (seed % 3), distance: [1, 5, 12][seed % 3]!, yardsToGoal: 60 }, fullConfig(), seed).coverage);
    for (const c of ['sink', 'trap', 'runBlitz', 'tampa', 'poach']) expect(seen.has(c), c).toBe(true);
  });

  it("a call's rules land on top of the resolved config, and only on its own snaps", () => {
    const sink = called('sink');
    expect(sink.defense.zone.underneathDepthYds).toBe(8);
    expect(sink.defense.match.carryYds).toBe(0);
    expect(called('zone').defense.zone.underneathDepthYds).toBe(DEFAULT_DEFENSE.zone.underneathDepthYds);
    const blitz = called('runBlitz');
    expect(blitz.run.lbReadMs).toBe(0);
    expect(blitz.run.fit.fillYds).toBeLessThan(0);
    expect(called('cover1').run.lbReadMs).toBeGreaterThan(0);
  });

  it('poach: quarters, with the two inside deep zones (the safeties) at the poach depth and the corners at the deep depth', () => {
    const deepOf = (cov: CoverageType) => {
      const cfg = called(cov);
      const s = snapped(cfg, { type: 'callPlay', playId: 'mesh' });
      return Object.values(assignCoverage(s, observedAt(s, 0), cfg)).flatMap((a) => (a.type === 'zone' && a.deep ? [a.landmark] : [])).sort((a, b) => a.x - b.x).map((l) => l.y - s.losY);
    };
    expect(DEFAULT_DEFENSE.calls.poach.shell).toBe('quarters');
    const q = deepOf('quarters'), p = deepOf('poach');
    expect(q).toHaveLength(4);
    expect(p).toHaveLength(4);
    expect(q.every((y) => y === q[0])).toBe(true);
    expect(p[0]).toBe(q[0]);
    expect(p[3]).toBe(q[3]);
    expect(p[1]).toBeCloseTo(DEFAULT_DEFENSE.poach.depthYds, 5);
    expect(p[2]).toBeCloseTo(DEFAULT_DEFENSE.poach.depthYds, 5);
  });

  it('sink: the underneath zones drop to dig depth, as Cover 2 (two deep)', () => {
    const cfg = called('sink');
    const s = play(cfg);
    const under = underneath(s, cfg);
    expect(under).toHaveLength(5);
    for (const u of under) expect(u.a.type === 'zone' && u.a.landmark.y - s.losY).toBeCloseTo(8, 5);
  });

  it('trap: the widest underneath man on each side squats the flat; the rest play their depth', () => {
    const cfg = called('trap');
    const s = play(cfg);
    const under = underneath(s, cfg).sort((a, b) => (a.a.type === 'zone' && b.a.type === 'zone' ? a.a.landmark.x - b.a.landmark.x : 0));
    expect(under).toHaveLength(5);
    const depth = (u: (typeof under)[number]) => (u.a.type === 'zone' ? u.a.landmark.y - s.losY : NaN);
    const tech = (u: (typeof under)[number]) => (u.a.type === 'zone' ? u.a.technique : undefined);
    for (const u of [under[0]!, under[4]!]) {
      expect(depth(u)).toBeCloseTo(cfg.defense.trap.depthYds, 5);
      expect(tech(u)).toBe('trap');
    }
    for (const u of under.slice(1, 4)) {
      expect(depth(u)).toBeCloseTo(cfg.defense.zone.underneathDepthYds, 5);
      expect(tech(u)).toBeUndefined();
    }
  });

  it('run blitz: a safety in the box, in the run fits, and the linebackers fire at the snap', () => {
    const cfg = called('runBlitz');
    const s0 = play(cfg, { ...SETUP, yardsToGoal: 70 });
    const box = boxSafetyOf(s0, cfg)!;
    expect(box.role).toBe('S');
    expect(box.home.y - s0.losY).toBeCloseTo(cfg.defense.runBlitz.boxDepthYds, 5);
    expect(boxSafetyOf(play(called('cover1')), called('cover1'))).toBeUndefined();
    // The other safety is the free one, deep in the middle.
    const free = Object.entries(assignCoverage(s0, observedAt(s0, 0), cfg)).filter(([, a]) => a.type === 'zone' && a.deep);
    expect(free).toHaveLength(1);
    expect(free[0]![0]).not.toBe(box.id);
    const run = snapped(cfg, { type: 'setRun', runId: 'insideZone', dir: 1 });
    expect(run.line!.rushers).toContain(box.id);
    expect(run.line!.fits![box.id]).toBeDefined();
    // 300 ms in, the backers have come downhill on the blitz and are still reading on the base call.
    const lbs = (s: PlayState) => s.disks.filter((d) => d.role === 'LB').map((d) => d.pos.y - s.losY);
    const blitzed = lbs(idle(run, 300 / cfg.sim.tickMs, cfg));
    const base = called('cover1');
    const read = lbs(idle(snapped(base, { type: 'setRun', runId: 'insideZone', dir: 1 }), 300 / base.sim.tickMs, base));
    expect(Math.max(...blitzed)).toBeLessThan(Math.min(...read));
  });

  it('run blitz on a pass: the backers and the box safety attack the line first (no extra rusher by default)', () => {
    const cfg = called('runBlitz');
    const s = snapped(cfg, { type: 'callPlay', playId: 'mesh' });
    expect(rushersOf(s, cfg)).toHaveLength(rushersOf(snapped(called('cover1'), { type: 'callPlay', playId: 'mesh' }), called('cover1')).length);
    const box = boxSafetyOf(s, cfg)!;
    const later = idle(s, 400 / cfg.sim.tickMs, cfg);
    const at = (st: PlayState, id: string) => st.disks.find((d) => d.id === id)!.pos.y - st.losY;
    expect(at(later, box.id)).toBeLessThan(at(s, box.id));
    for (const lb of s.disks.filter((d) => d.role === 'LB')) expect(at(later, lb.id)).toBeLessThan(at(s, lb.id));
    // Extra rushers on top, when asked.
    const more = called('runBlitz', { defense: { runBlitz: { extraRushers: 1 } } });
    expect(rushersOf(play(more), more)).toHaveLength(rushersOf(play(cfg), cfg).length + 1);
  });
});
