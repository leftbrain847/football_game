/**
 * The matchup matrix and its pattern finder (src/league/learning/matrix/): similar plays are pooled, what stands out is
 * tried again on fresh snaps, and nothing is told what to look for.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, runPlay } from '../../../engine/src';
import { generateFranchise } from '../../../src/franchise';
import { hashNormal } from '../../../src/franchise/trade';
import { DEFAULT_LEAGUE_SIM_CONFIG } from '../../../src/league/config';
import { worthOf } from '../../../src/league/adapt/practice_rep';
import { baseBook, type PlayProgram } from '../../../src/league/adapt/program';
import { allCalls, callAt, callShares } from '../../../src/league/learning/matrix/calls';
import { DEFAULT_MATRIX_CONFIG as CFG } from '../../../src/league/learning/matrix/config';
import { gapOf, nextFlag, patternId, searchOf } from '../../../src/league/learning/matrix/find';
import { fitPool, worthIn } from '../../../src/league/learning/matrix/pool';
import { matrixPrep, matrixRep, matrixSnap } from '../../../src/league/learning/matrix/practice';
import { firstLook, looksEach, runMatrix, type PlaySnaps, type Snap } from '../../../src/league/learning/matrix/run';
import { cellsOf, matrixCallId, personnelOf, playFacts } from '../../../src/league/learning/matrix/table';
import { decisionOf, targetsOf, throwTo, whatIf } from '../../../src/league/learning/matrix/what_if';

const base = DEFAULT_GAME_CONFIG, book = baseBook(), pass = book.find((p) => p.kind === 'pass')!;
/** The standard book, and each of its passes again from a two-back set. */
const twoBack = (p: PlayProgram): PlayProgram => ({ ...p, id: `${p.id}.two`, formation: { ...p.formation, receivers: ['WR', 'WR', 'TE', 'RB', 'RB'] } });
const plays = [...book, ...book.filter((p) => p.kind === 'pass').map(twoBack)];
const input = (seed: number) => ({ plays, base, seed, maxBlitzers: 2 });
/** Snaps that never reach the engine: `true worth + one snap's luck`, the luck its own on every snap. */
const pretend = (seed: number, worth: (s: Snap) => number): PlaySnaps => { let n = 0; return (snaps) => snaps.map((s) => worth(s) + 1.4 * hashNormal(seed, 'luck', n++)); };
const isTwoBackPass = (p: PlayProgram): boolean => p.kind === 'pass' && personnelOf(p) === '2b1t2w';

describe('the calls a play meets', () => {
  const calls = allCalls(base, 2);
  it('every one there is, once', () => { expect(new Set(calls.map(matrixCallId)).size).toBe(calls.length); });
  it('as often as staffs make them, and none never', () => {
    const shares = callShares(pass, calls, base, { calls: { 'cover3+0': [900], 'man+1': [100] } }, 0.5), at = (id: string): number => shares[calls.findIndex((c) => matrixCallId(c) === id)]!;
    expect(shares.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
    expect(Math.min(...shares)).toBeGreaterThan(0);
    expect(at('nickel:cover3+0')).toBeGreaterThan(5 * at('nickel:man+1'));
    const got = new Map<string, number>();
    for (let i = 0; i < 1000; i++) { const k = matrixCallId(callAt(pass.id, i, calls, shares, 3)); got.set(k, (got.get(k) ?? 0) + 1); }
    expect((got.get('nickel:cover3+0') ?? 0) / 1000).toBeCloseTo(at('nickel:cover3+0'), 1);
  });
});

describe('the pooled estimate', () => {
  it('is nearer the truth than the snaps themselves, also for a matchup nobody has tried', () => {
    const truth = (s: Pick<Snap, 'play' | 'call'>): number => (isTwoBackPass(s.play) ? 0.3 : 0) + (s.call.coverage === 'man' && s.play.kind === 'pass' ? 0.2 : 0) - (s.call.blitzers === 2 ? 0.1 : 0);
    const snaps = firstLook(input(5), CFG), worth = pretend(5, truth)(snaps), cells = cellsOf(snaps.map((s, i) => ({ play: s.play, call: s.call, epa: worth[i]! }))), pool = fitPool(cells, CFG);
    const miss = (f: (c: (typeof cells)[number]) => number): number => cells.reduce((a, c) => a + (f(c) - truth(c)) ** 2, 0) / cells.length;
    expect(miss((c) => worthIn(pool, c.play, c.call))).toBeLessThan(0.1 * miss((c) => c.sum / c.tries));
    expect(miss((c) => worthIn(pool, c.play, c.call))).toBeLessThan(miss(() => pool.mean));
    const never = allCalls(base, 2).filter((c) => !cells.some((x) => x.play.id === `${pass.id}.two` && matrixCallId(x.call) === matrixCallId(c)));
    expect(never.length).toBeGreaterThan(0);
    const avg = (id: string): number => never.reduce((a, c) => a + worthIn(pool, plays.find((p) => p.id === id)!, c), 0) / never.length;
    expect(avg(`${pass.id}.two`)).toBeGreaterThan(avg(pass.id));
  });
  it('believes nothing without snaps', () => { expect(worthIn(fitPool([], CFG), pass, allCalls(base, 0)[0]!)).toBe(0); });
});

describe('the pattern finder', () => {
  it('finds a planted advantage it was not told about, and it holds on fresh snaps', () => {
    let found = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const r = runMatrix(input(seed), pretend(seed, (s) => (isTwoBackPass(s.play) ? 0.4 : 0)), CFG);
      if (r.findings.some((f) => f.real && f.plays.length > 0 && f.plays.every((id) => id.endsWith('.two')))) found++;
    }
    expect(found).toBeGreaterThanOrEqual(8);
  });
  it('in a league where every play is as good as the next, hardly ever calls luck real', () => {
    let real = 0, seasons = 0;
    for (let seed = 1; seed <= 60; seed++) { seasons++; real += runMatrix(input(seed), pretend(seed, () => 0), CFG).findings.filter((f) => f.real).length; }
    expect(real / seasons).toBeLessThan(0.1);
  });
  it('finds a smaller pattern inside a bigger one, for what it adds', () => {
    let found = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const r = runMatrix(input(seed), pretend(seed, (s) => (s.play.kind === 'pass' ? 0.4 : 0) + (isTwoBackPass(s.play) ? 0.5 : 0)), CFG), real = r.findings.filter((f) => f.real);
      if (real.length >= 2) found++;
    }
    expect(found).toBeGreaterThanOrEqual(8);
  });
  it('names a pattern by facts about the play, never its name', () => {
    expect(playFacts({ ...pass, id: 'x', name: 'Anything' })).toEqual(playFacts(pass));
    const looks = firstLook(input(2), CFG).map((s) => ({ play: s.play, call: s.call, epa: isTwoBackPass(s.play) ? 1 : 0 })), search = searchOf(looks, CFG.find);
    expect(search.sets.length).toBeGreaterThan(50);
    expect(patternId(nextFlag(search, [], CFG.find)!.pattern)).toBe('backs:2');
  });
  it('looks for an answer only to what is real, and reports what it takes off it', () => {
    const r = runMatrix(input(3), pretend(3, (s) => (isTwoBackPass(s.play) ? (s.call.packageId === 'dime' ? -0.3 : 0.6) : 0)), CFG), f = r.findings.find((x) => x.real && x.pattern.play.includes('backs:2'))!;
    expect(f.answer?.call.packageId).toBe('dime');
    expect(f.answer!.gap.gap).toBeGreaterThan(0.3);
    for (const x of r.findings) if (!x.real) expect(x.answer).toBeNull();
  });
  it('a set of snaps against itself is no gap', () => { expect(gapOf([1, 2, 3], [1, 2, 3])).toEqual({ gap: 0, error: 0, tries: 3 }); });
});

describe('the budget', () => {
  it('cuts every play\'s look evenly when there are too many', () => {
    expect(looksEach(10, { looks: 40, maxSnaps: 6000 })).toBe(40);
    expect(looksEach(300, { looks: 40, maxSnaps: 6000 })).toBe(20);
    expect(looksEach(0, CFG)).toBe(0);
    expect(firstLook(input(1), { ...CFG, maxSnaps: 100 }).length).toBeLessThanOrEqual(100);
  });
});

describe('snaps on the field', () => {
  const state = generateFranchise(7), prep = matrixPrep(state, {}, DEFAULT_LEAGUE_SIM_CONFIG.game, CFG), call = allCalls(prep.base, 0).find((c) => matrixCallId(c) === 'nickel:cover3+0')!;
  it('are the same every time, and every play gets the same downs, men and luck', () => {
    expect(matrixSnap(prep, pass, call, 1, 'look', 4, {}, CFG)).toBe(matrixSnap(prep, pass, call, 1, 'look', 4, {}, CFG));
    const a = matrixRep(prep, pass, call, 1, 'look', 4, CFG)!, b = matrixRep(prep, book.find((p) => p.kind === 'run')!, call, 1, 'look', 4, CFG)!;
    expect([b.setup.seed, b.setup.down, b.setup.distance, b.setup.yardsToGoal]).toEqual([a.setup.seed, a.setup.down, a.setup.distance, a.setup.yardsToGoal]);
    expect(matrixRep(prep, pass, call, 1, 'confirm 0', 4, CFG)!.setup.seed).not.toBe(a.setup.seed);
    expect(prep.lineupId.split(',')).toHaveLength(CFG.lineups);
  });
  it('what if: every man out on a route may get the ball, on the same luck; the snap up to his decision is untouched', () => {
    let seen = 0;
    for (let i = 0; i < 12 && seen < 3; i++) {
      const rep = matrixRep(prep, pass, call, 2, 'what if', i, CFG)!, d = decisionOf(rep);
      if (!d) continue;
      seen++;
      const men = targetsOf(d), all = whatIf(rep, d, 9, 2, {});
      expect(men).toContain(d.targetId);
      expect(all.map((x) => x.targetId)).toEqual(men);
      expect(all.filter((x) => x.chosen)).toHaveLength(1);
      expect(all.every((x) => x.tries === 2)).toBe(true);
      expect(throwTo(rep, d, men[0]!, 9, 0, {})).toBe(throwTo(rep, d, men[0]!, 9, 0, {}));
      expect(throwTo(rep, d, 'nobody', 9, 0, {})).toBeNull();
    }
    expect(seen).toBe(3);
  });
  it('the same throw again is worth what it was, on average', { timeout: 60_000 }, () => {
    const gaps: number[] = [];
    for (let i = 0; i < 200; i++) {
      const rep = matrixRep(prep, plays.filter((p) => p.kind === 'pass')[i % 8]!, call, 4, 'again', i, CFG)!, d = decisionOf(rep);
      if (!d) continue;
      const real = worthOf(rep, runPlay({ config: rep.config, setup: rep.setup, inputs: rep.inputs, log: false }).state, [], {});
      const again = [0, 1, 2, 3].map((k) => throwTo(rep, d, d.targetId, i, k, {})!);
      gaps.push(again.reduce((a, b) => a + b, 0) / 4 - real);
    }
    const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length, error = Math.sqrt(gaps.reduce((a, b) => a + (b - mean) ** 2, 0) / (gaps.length - 1) / gaps.length);
    expect(gaps.length).toBeGreaterThan(100);
    expect(Math.abs(mean)).toBeLessThan(3 * error);
  });
});
