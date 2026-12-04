import { describe, expect, it } from 'vitest';
import { baseBook } from '../../src/league/adapt/program';
import { deriveFamilies, seasonRecord, type SeasonFamilies, type SeasonRecord } from '../../src/league/longrun/record';
import { DEFAULT_VERDICT_CONFIG, dominantOf, judgeLeague } from '../../src/league/longrun/verdict';
import { longRunReport } from '../../src/league/longrun/report';
import { loadRun, runSeason, saveRun, startRun } from '../../src/league/longrun/run';

/** A season from `[family, snaps, EPA per play]` rows. */
function season(n: number, rows: [string, number, number][]): SeasonFamilies {
  const families: SeasonFamilies['families'] = {};
  for (const [f, s, e] of rows) families[f] = [s, Math.round(s * e * 100)];
  const vals = Object.values(families);
  return { season: n, year: 2026 + n, families, snaps: vals.reduce((x, l) => x + l[0], 0), epa: vals.reduce((x, l) => x + l[1], 0) };
}

// A league where `a` is dominant: 30% share, far above the league and the next best.
const DOM: [string, number, number][] = [['a', 300, 0.9], ['b', 300, 0.0], ['c', 200, 0.1], ['d', 200, -0.1]];
// No dominant family: the leader is run most but isn't much better.
const FLAT = (lead: string, order: string[]): [string, number, number][] => order.map((f, i) => [f, f === lead ? 400 : 150 - i, 0.05 * (i % 3)]);

describe('long-run verdict', () => {
  it('finds a dominant family only when every condition holds', () => {
    expect(dominantOf(season(1, DOM))).toBe('a');
    // Too rare: 10% share.
    expect(dominantOf(season(1, [['a', 100, 0.9], ['b', 450, 0], ['c', 450, 0.1]]))).toBe(null);
    // A close rival with a real share.
    expect(dominantOf(season(1, [...DOM, ['e', 50, 0.85]]))).toBe(null);
    // A tiny rival (below the rival share) doesn't count.
    expect(dominantOf(season(1, [...DOM, ['e', 5, 3]]))).toBe('a');
    // Not far enough above the league.
    expect(dominantOf(season(1, [['a', 300, 0.5], ['b', 700, 0.0]]))).toBe(null);
  });

  it('warns on a streak past 5 and fails at 10', () => {
    const fams = ['a', 'b', 'c', 'd', 'e', 'f'];
    const run = (dom: number): SeasonFamilies[] => Array.from({ length: 20 }, (_, i) => season(i + 1, i < dom ? DOM : FLAT(fams[i % fams.length]!, fams)));
    expect(judgeLeague(run(5)).verdict).toBe('PASS');
    const w = judgeLeague(run(6));
    expect(w.verdict).toBe('WARN');
    expect(w.streaks[0]).toMatchObject({ family: 'a', from: 1, to: 6, length: 6, level: 'warn' });
    const f = judgeLeague(run(10));
    expect(f.verdict).toBe('FAIL');
    expect(f.maxStreak).toBe(10);
    // A broken streak starts over.
    const broken = Array.from({ length: 12 }, (_, i) => season(i + 1, i === 5 ? FLAT('b', fams) : DOM));
    expect(judgeLeague(broken).streaks.map((s) => s.length)).toEqual([5, 6]);
  });

  it('counts #1 changes and new top-5 families per decade, and fails a league that settles', () => {
    const fams = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
    // Decade 1: the #1 rotates through a..e; then nothing changes for two decades.
    const moving = Array.from({ length: 10 }, (_, i) => season(i + 1, FLAT(fams[i % 5]!, fams.slice(0, 5))));
    const still = Array.from({ length: 20 }, (_, i) => season(i + 11, FLAT('a', fams.slice(0, 5))));
    const j = judgeLeague([...moving, ...still]);
    expect(j.decades.map((d) => d.changes)).toEqual([9, 1, 0]);
    expect(j.decades[0]!.newTop).toBe(0);
    expect(j.settledAt).toBe(null);
    const k = judgeLeague([...moving, ...still, ...Array.from({ length: 10 }, (_, i) => season(i + 31, FLAT('a', fams.slice(0, 5))))]);
    expect(k.settledAt).toBe(40);
    expect(k.verdict).toBe('FAIL');
    // A new idea entering the top five keeps a quiet decade from counting as settled.
    const fresh = Array.from({ length: 10 }, (_, i) => season(i + 31, i === 4 ? FLAT('a', ['a', 'b', 'c', 'd', 'h']) : FLAT('a', fams.slice(0, 5))));
    const m = judgeLeague([...moving, ...still, ...fresh]);
    expect(m.decades[3]!.entrants).toEqual(['h']);
    expect(m.settledAt).toBe(null);
    expect(judgeLeague(moving).settleJudged).toBe(false);
    expect(DEFAULT_VERDICT_CONFIG.settledDecades).toBe(2);
  });
});

describe('long-run records', () => {
  const programs = Object.fromEntries(baseBook().map((p) => [p.id.replace(/^base\./, ''), p]));
  const rec = (n: number, plays: Record<string, [number, number, number, number, number, number]>, seen: Set<string>): SeasonRecord =>
    seasonRecord({ league: 'control-1', mode: 'control', seed: 1, season: n, year: 2026 + n, champion: null, tape: { plays }, programs, seen });

  it('stores each program once, and re-derives the families from the raw plays', () => {
    const seen = new Set<string>();
    const a = rec(1, { mesh: [100, 0, 0, 0, 0, 2000], smash: [50, 0, 0, 0, 0, 500], insideZone: [80, 0, 0, 0, 0, 0] }, seen);
    for (const id of Object.keys(a.programs)) seen.add(id);
    const b = rec(2, { mesh: [10, 0, 0, 0, 0, 0], draw: [10, 0, 0, 0, 0, -100] }, seen);
    expect(Object.keys(a.programs).sort()).toEqual(['insideZone', 'mesh', 'smash']);
    expect(Object.keys(b.programs)).toEqual(['draw']);
    // Mesh and smash are one family.
    expect(a.families['pass:corner/deep/normal']).toEqual([150, 2500]);
    expect(a.top[0]).toEqual({ family: 'pass:corner/deep/normal', share: 0.652, epa: 0.167 });
    const d = deriveFamilies([b, a]);
    expect(d.map((s) => s.season)).toEqual([1, 2]);
    expect(d[1]!.families).toEqual(b.families);
    expect(d[1]!.families['run:draw']).toEqual([10, -100]);
    const md = longRunReport([a, b]);
    expect(md).toContain('## control-1 (control): PASS');
    expect(md).toContain('pass:corner/deep/normal');
  });

  it('a run resumed from a checkpoint plays the same seasons as one never stopped', () => {
    const s1 = runSeason(startRun(5, 'adaptive', 'small'));
    const straight = runSeason(s1.run);
    const resumed = runSeason(loadRun(saveRun(s1.run)));
    expect(JSON.stringify(resumed.record)).toBe(JSON.stringify(straight.record));
    expect(saveRun(resumed.run)).toBe(saveRun(straight.run));
    expect(s1.record.season).toBe(1);
    expect(Object.keys(straight.record.programs).every((id) => !s1.run.seen.includes(id))).toBe(true);
  }, 240_000);
});
