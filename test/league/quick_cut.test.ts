/**
 * The offseason's quick cut (src/league/adapt/learn.ts, `AdaptConfig.invent.screen`): every idea runs the first snaps
 * of its practice; a clear loser is dropped there, and the rest carry the same sum on through the full practice, so an
 * idea that passes the screen scores exactly what full practice gives it.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_LEAGUE_SIM_CONFIG, worldOf } from '../../src/league';
import { DEFAULT_ADAPT_CONFIG, adaptOffseason, practiceScore, practiceTotal, screenSnaps, type AdaptConfig, type PracticeMemo } from '../../src/league/adapt/learn';
import { emptyTape } from '../../src/league/match';
import { franchiseOf } from '../../src/league/saved';
import { newWorld } from '../../src/league/world';
import { smallFranchise } from './fixtures';

const GAME = DEFAULT_LEAGUE_SIM_CONFIG.game;
const world = () => { const w = newWorld(smallFranchise(5), { adaptive: true }); return worldOf(franchiseOf(w, w.franchise.league.teams[0]!.id)); };
/** A short practice (6 snaps, a 2-snap screen) so the whole offseason runs in a test. */
const cfgWith = (margin: number, snaps = 2): AdaptConfig => ({ ...DEFAULT_ADAPT_CONFIG, invent: { ...DEFAULT_ADAPT_CONFIG.invent, snaps: 6, screen: { snaps, margin } } });
const stripCut = <T extends { report: { cut?: number } }>(x: T) => { const { cut: _c, ...report } = x.report; return { ...x, report }; };

describe('the quick cut', () => {
  const w = world(), a0 = w.adapt!, f = w.franchise, year = f.clock.year + 1, t = f.league.teams[0]!.id;
  const run = (cfg: AdaptConfig, memo?: PracticeMemo) => adaptOffseason(f, a0, emptyTape(), year, {}, GAME, cfg, memo ? { practice: memo } : {});

  it('is on by default (12 of 32 snaps) and off at 0 or at the full practice', () => {
    expect(screenSnaps()).toBe(12);
    expect(DEFAULT_ADAPT_CONFIG.invent.snaps).toBe(32);
    expect(screenSnaps(cfgWith(0.5, 0))).toBe(0);
    expect(screenSnaps(cfgWith(0.5, 6))).toBe(0);
    expect(screenSnaps(cfgWith(0.5, 2))).toBe(2);
  });

  it('the screen carried on to the end is exactly the full practice (same snaps, same sum)', () => {
    const program = a0.staffs[t]!.book[0]!.program, cfg = cfgWith(0.5);
    const first = practiceTotal(f, t, program, 0.5, 77, {}, GAME, {}, cfg, 0, 2);
    const rest = practiceTotal(f, t, program, 0.5, 77, {}, GAME, {}, cfg, 2, 6, first);
    expect(rest / 6).toBe(practiceScore(f, t, program, 0.5, 77, {}, GAME, {}, cfg));
  });

  it('with no idea cut, the offseason is the one full practice gives (screen off)', () => {
    const never = run(cfgWith(Infinity)), off = run(cfgWith(Infinity, 0));
    expect(never.report.cut).toBe(0);
    expect(off.report.cut).toBeUndefined();
    expect(stripCut(never)).toEqual(off);
  });

  it('clear losers skip full practice; the ideas that pass it practice every snap', () => {
    const memo: PracticeMemo = new Map(), r = run(cfgWith(0.3), memo);
    const keys = [...memo.keys()], screened = keys.filter((k) => k.includes('|0-2|')).length, finished = keys.filter((k) => k.includes('|2-6|')).length;
    expect(r.report.cut).toBeGreaterThan(0);
    expect(r.report.cut).toBeLessThan(r.report.tried);
    expect(screened).toBe(r.report.tried);
    expect(finished).toBe(r.report.tried - r.report.cut!);
    // A bar nobody can reach: every idea goes at the screen, none practices on, none is kept.
    const memo2: PracticeMemo = new Map(), all = run(cfgWith(-Infinity), memo2);
    expect(all.report.cut).toBe(all.report.tried);
    expect(all.report.invented).toBe(0);
    expect([...memo2.keys()].some((k) => k.includes('|2-6|'))).toBe(false);
  });

  it('is deterministic, and the same with practice worked out ahead (a memo filled per share of the teams)', () => {
    const cfg = cfgWith(0.3), a = run(cfg), b = run(cfg);
    expect(b).toEqual(a);
    const teams = f.league.teams.map((x) => x.id), memo: PracticeMemo = new Map();
    for (const share of [teams.slice(0, 3), teams.slice(3)]) {
      const m: PracticeMemo = new Map();
      adaptOffseason(f, a0, emptyTape(), year, {}, GAME, cfg, { practice: m, teams: share });
      for (const [k, v] of m) memo.set(k, v);
    }
    expect(run(cfg, memo)).toEqual(a);
  });
});
