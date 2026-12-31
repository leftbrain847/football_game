import { describe, expect, it } from 'vitest';
import type { SeasonFamilies, SnapsEpa } from '../../src/league/longrun/record';
import { DEFAULT_VERDICT_CONFIG, settledNow } from '../../src/league/longrun/verdict';

/** A season whose families are run in this order (most first), all worth `epa` hundredths a snap but those named. */
function season(n: number, order: string, epa: Partial<Record<string, number>> = {}): SeasonFamilies {
  const families: Record<string, SnapsEpa> = {};
  [...order].forEach((f, i) => { const snaps = 400 - 50 * i; families[f] = [snaps, snaps * (epa[f] ?? 0)]; });
  const ls = Object.values(families);
  return { season: n, year: n, families, snaps: ls.reduce((a, l) => a + l[0], 0), epa: ls.reduce((a, l) => a + l[1], 0) };
}
const run = (n: number, at: (i: number) => SeasonFamilies): SeasonFamilies[] => Array.from({ length: n }, (_, i) => at(i));

describe('has football settled, as of now', () => {
  it('says nothing before twenty seasons', () => {
    expect(settledNow(run(19, (i) => season(2030 + i, 'abcde')))).toBeNull();
    expect(settledNow(run(20, (i) => season(2030 + i, 'abcde')))).not.toBeNull();
  });

  it('settled takes twenty quiet seasons after the last news, not twenty seasons', () => {
    // The first season is where the count starts, so 20 seasons hold 19 quiet ones.
    expect(settledNow(run(20, (i) => season(2030 + i, 'abcde')))).toMatchObject({ answer: 'open', quiet: 19, since: null, from: null, lastNew: null });
    expect(settledNow(run(21, (i) => season(2030 + i, 'abcde')))).toMatchObject({ answer: 'settled', quiet: 20, number1: 'a' });
  });

  it('a new number one or a new idea near the top starts the count again, and is named with its season', () => {
    const moved = settledNow(run(30, (i) => season(2030 + i, i < 12 ? 'abcde' : 'bacde')))!;
    expect(moved).toMatchObject({ answer: 'open', number1: 'b', since: 2042, from: 'a', quiet: 17, lastNew: null });
    const fresh = settledNow(run(30, (i) => season(2030 + i, i < 20 ? 'abcde' : 'abcdf')))!;
    expect(fresh).toMatchObject({ answer: 'open', since: null, quiet: 9, lastNew: { season: 2050, families: ['f'] } });
    // An idea back in the top five is not new.
    expect(settledNow(run(30, (i) => season(2030 + i, i === 25 ? 'abcdf' : i === 3 ? 'abcdf' : 'abcde')))!.lastNew!.season).toBe(2033);
  });

  it('one idea has taken over after ten seasons far above everything, up to now', () => {
    const far = { a: 100 }, at = (from: number, to: number) => settledNow(run(25, (i) => season(2030 + i, i === 20 ? 'abcdf' : 'abcde', i >= from && i <= to ? far : {})))!;
    expect(at(15, 24)).toMatchObject({ answer: 'takenOver', streak: { family: 'a', from: 2045, length: 10 } });
    expect(at(16, 24)).toMatchObject({ answer: 'open', streak: { length: 9 } });
    // A run that ended is over.
    expect(at(5, 23)).toMatchObject({ answer: 'open', streak: null });
    expect(DEFAULT_VERDICT_CONFIG.failStreak).toBe(10);
  });

  it('so is one run on most snaps for ten seasons, however little better it is than a league that is mostly it', () => {
    const most = (n: number, on: boolean): SeasonFamilies => { const s = season(n, n % 2 ? 'abcde' : 'abcdf'); if (on) { s.snaps += 5000; s.families['a']![0] += 5000; } return s; };
    const at = (from: number) => settledNow(run(25, (i) => most(2030 + i, i >= from)))!;
    expect(at(15)).toMatchObject({ answer: 'takenOver', streak: null, grip: { family: 'a', from: 2045, length: 10 } });
    expect(at(15).grip!.share).toBeCloseTo(5400 / 6500, 9);
    // Nine is not ten: the other question answers.
    expect(at(16)).toMatchObject({ answer: 'settled', grip: { length: 9 } });
    expect(settledNow(run(25, (i) => most(2030 + i, i < 24)))!.grip).toBeNull();
  });
});
