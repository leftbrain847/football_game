/**
 * "Try it" at a size (src/league/sandbox/tryrun.ts; J, 2026-12-27): 100, 500 or 1,000 snaps of league games between
 * staffs that learn from the run's own film, cut into windows that show what changed over the run.
 */
import { describe, expect, it } from 'vitest';
import type { CustomRule } from '../../engine/src';
import {
  DEFAULT_TRY_RUN, startTryRun, tryBook, tryRuleSized, trySeries, tryWindows, windowBounds, windowsFor, type TryRunResult, type TrySnap,
} from '../../src/league/sandbox/tryrun';

/** The rule of test/league/new_plays_found.ts's proof: three points when a designed run ends in a wide receiver's hands. */
const PAYS: CustomRule = { name: 'Receiver carries pay', when: [{ id: 'run' }, { id: 'carrierIs', role: 'WR' }], then: { id: 'offensePoints', n: 3 } };
const CARRIES = ['run:jet_sweep', 'run:end_around', 'run:reverse'];
/** Receiver carries' share of each window's calls. */
const carryShare = (r: TryRunResult): number[] => r.windows.map((w) => CARRIES.reduce((a, f) => a + (w.plays[f] ?? 0), 0) / w.snaps);

describe('the sizes and their windows', () => {
  it('offers 100, 500 and 1,000 snaps, cut into fewer windows when there are fewer snaps', () => {
    expect(DEFAULT_TRY_RUN.sizes).toEqual([100, 500, 1000]);
    expect(DEFAULT_TRY_RUN.sizes.map((n) => windowsFor(n))).toEqual([2, 5, 10]);
    // Every window has at least 50 snaps, and at the bigger sizes 100.
    expect(DEFAULT_TRY_RUN.sizes.map((n) => n / windowsFor(n))).toEqual([50, 100, 100]);
  });
  it('windows are equal, in order, and hold every snap exactly once (odd sizes too)', () => {
    for (const [size, n] of [[100, 2], [1000, 10], [103, 4], [7, 3]] as const) {
      const b = Array.from({ length: n }, (_, i) => windowBounds(size, n, i));
      expect(b[0]![0]).toBe(0);
      expect(b[n - 1]![1]).toBe(size);
      for (let i = 1; i < n; i++) expect(b[i]![0]).toBe(b[i - 1]![1]);
      const lens = b.map(([f, t]) => t - f);
      expect(Math.max(...lens) - Math.min(...lens)).toBeLessThanOrEqual(1);
    }
    // A size too small for the least number of windows still gets no empty window.
    expect(windowsFor(1)).toBe(1);
  });
});

describe('windows and series from counted snaps', () => {
  /** 200 snaps: the first hundred call the sweep 1 in 10, the second hundred 6 in 10; the rule fires on every sweep and pays 3. */
  const snaps: TrySnap[] = Array.from({ length: 200 }, (_, i) => {
    const sweep = i < 100 ? i % 10 === 0 : i % 10 < 6;
    return { play: sweep ? 'run:jet_sweep' : i % 2 ? 'run:power' : 'pass:slant/short/quick', coverage: i % 4 ? 'cover3' : 'man', points: sweep ? 3 : 0, epa: sweep ? 2.5 : -0.5, fired: sweep, rulePoints: sweep ? 3 : 0 };
  });
  const windows = tryWindows(snaps, 200);
  it('counts each window', () => {
    expect(windows.map((w) => [w.from, w.to, w.snaps, w.fired, w.rulePoints, w.points])).toEqual([[0, 100, 100, 10, 30, 30], [100, 200, 100, 60, 180, 180]]);
    expect(windows[0]!.plays).toEqual({ 'run:jet_sweep': 10, 'run:power': 50, 'pass:slant/short/quick': 40 });
    expect(windows[1]!.plays['run:jet_sweep']).toBe(60);
    expect(windows[0]!.coverages).toEqual({ man: 25, cover3: 75 });
    expect(windows[0]!.epa).toBeCloseTo(10 * 2.5 - 90 * 0.5, 9);
  });
  it('charts the plays that moved most, points, and the rule, a value per window', () => {
    const s = trySeries(windows, true);
    expect(s.labels).toEqual(['1–100', '101–200']);
    expect(s.mix[0]).toEqual({ id: 'run:jet_sweep', label: 'Jet sweep', values: [0.1, 0.6] });
    expect(s.mix.length).toBeLessThanOrEqual(DEFAULT_TRY_RUN.lines);
    expect(s.mixShifted).toBe(true);
    expect(s.points).toEqual([0.3, 1.8]);
    expect(s.firedShare).toEqual([0.1, 0.6]);
    expect(s.rulePointsPerSnap).toEqual([0.3, 1.8]);
    expect(s.epa[0]).toBeCloseTo(-0.2, 9);
    // The coverages never moved: no shift claimed.
    expect(s.coverage[0]!.values[0]).toBe(s.coverage[0]!.values[1]);
    expect(s.coverageShifted).toBe(false);
  });
  it('the takeaway is those counts in words', () => {
    expect(trySeries(windows, true).takeaway).toBe('Jet sweep rose from 10% to 60% of calls (snaps 1–100 to 101–200); the rule fired on 10% of snaps, then 60%; rule points a snap 0.3 to 1.8.');
  });
  it('a move chance could make is not called a shift', () => {
    // 6 of 100, then 12 of 100: the biggest move, under three standard errors.
    const noisy: TrySnap[] = Array.from({ length: 200 }, (_, i) => ({ play: (i < 100 ? i < 6 : i < 112) ? 'run:draw' : 'run:power', coverage: 'cover3', points: 0, epa: 0, fired: false, rulePoints: 0 }));
    const s = trySeries(tryWindows(noisy, 200), false);
    expect(s.mix[0]!.id).toBe('run:draw');
    expect(s.mixShifted).toBe(false);
    expect(s.takeaway).toBe('No play’s share of calls moved by more than chance would (snaps 1–100 to 101–200); the rule fired on 0% of snaps, then 0%; coaches did not adapt in this run.');
  });
  it('a run still in progress charts only the windows it has reached', () => {
    const s = trySeries(tryWindows(snaps.slice(0, 100), 200), true);
    expect(s.labels).toEqual(['1–100']);
    expect(s.takeaway).toBe('Too few snaps to compare the start of the run with its end.');
  });
});

describe('a run', () => {
  it('both staffs hold the standard book and every new play from the start', () => {
    const ids = tryBook().map((p) => p.id);
    expect(ids.filter((id) => id.startsWith('base.')).length).toBeGreaterThan(5);
    expect(ids).toContain('try.jetSweep');
    expect(tryBook({ ...DEFAULT_TRY_RUN, newPlays: false }).every((p) => p.id.startsWith('base.'))).toBe(true);
  });

  it('100 snaps: exactly that many, the same from the same seed however it is advanced, different from another seed', { timeout: 300_000 }, () => {
    const a = tryRuleSized(PAYS, {}, 7, { size: 100 });
    expect(a.snaps).toBe(100);
    expect(a.windows.map((w) => w.snaps)).toEqual([50, 50]);
    expect(a.adaptive).toBe(true);
    expect(a.games).toBeGreaterThan(1);
    expect(a.fired).toBe(a.windows.reduce((n, w) => n + w.fired, 0));
    expect(a.rulePoints).toBe(a.fired * 3);
    // A few snaps at a time (a screen's slices) is the same run.
    const run = startTryRun(PAYS, {}, 7, { size: 100 });
    while (!run.done()) run.advance(7);
    expect(run.snaps()).toBe(100);
    expect(run.result()).toEqual(a);
    run.advance(50);
    expect(run.snaps()).toBe(100);
    expect(JSON.stringify(tryRuleSized(PAYS, {}, 8, { size: 100 }).windows)).not.toBe(JSON.stringify(a.windows));
  });

  it('500 snaps: exactly that many, in five windows of a hundred', { timeout: 600_000 }, () => {
    const r = tryRuleSized(PAYS, {}, 7, { size: 500 });
    expect(r.snaps).toBe(500);
    expect(r.windows.map((w) => w.snaps)).toEqual([100, 100, 100, 100, 100]);
    expect(r.labels).toEqual(['1–100', '101–200', '201–300', '301–400', '401–500']);
  });

  /**
   * The point of it. Measured (seed 7): with adaptive staffs receiver carries go from 39% of calls in snaps 1–100 to
   * 87% in snaps 901–1,000 and the rule's points from 1.17 to 2.61 a snap; the engine's own callers never call one,
   * the rule never fires, and no call's share moves by more than chance would.
   */
  it('1,000 snaps: adaptive staffs move their calls toward what the rule pays; the standard callers do not', { timeout: 900_000 }, () => {
    const t0 = Date.now();
    const on = tryRuleSized(PAYS, {}, 7, { size: 1000 });
    const ms = Date.now() - t0;
    const off = tryRuleSized(PAYS, {}, 7, { size: 1000, adaptive: false });
    expect(on.snaps).toBe(1000);
    expect(off.snaps).toBe(1000);
    expect(on.windows.map((w) => w.snaps)).toEqual(Array.from({ length: 10 }, () => 100));
    const a = carryShare(on), b = carryShare(off);
    if (process.env.MEASURE) console.log(JSON.stringify({ ms, adaptive: a, standard: b, takeaway: on.takeaway, standardTakeaway: off.takeaway, rule: on.rulePointsPerSnap, points: on.points, coverage: on.coverage, coverageShifted: on.coverageShifted }));
    // Toward what pays: a far bigger share of calls at the end than at the start, and every later window above the first.
    expect(a[9]! - a[0]!).toBeGreaterThan(0.25);
    for (const v of a.slice(1)) expect(v).toBeGreaterThan(a[0]!);
    expect(on.mixShifted).toBe(true);
    expect(CARRIES).toContain(on.mix[0]!.id);
    expect(on.rulePointsPerSnap[9]!).toBeGreaterThan(on.rulePointsPerSnap[0]! + 0.5);
    expect(on.firedShare[9]!).toBeGreaterThan(on.firedShare[0]! + 0.25);
    expect(on.takeaway).toMatch(/ rose from \d+% to \d+% of calls \(snaps 1–100 to 901–1,000\); the rule fired on \d+% of snaps, then \d+%; rule points a snap /);
    // No staffs: the same games with the engine's callers, nothing learned, nothing moved.
    expect(Math.abs(b[9]! - b[0]!)).toBeLessThan(0.05);
    expect(off.mixShifted).toBe(false);
    expect(off.takeaway).toContain('coaches did not adapt in this run');
    expect(a[9]!).toBeGreaterThan(b[9]! + 0.25);
  });
});
