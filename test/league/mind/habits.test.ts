import { describe, expect, it } from 'vitest';
import type { Tendencies } from '../../../engine/src';
import { DEFAULT_HABIT_CONFIG as C, habitIn, habitOf, habitWords } from '../../../src/league/mind/habits';
import { smallFranchise } from '../fixtures';

/** A pass rusher's record: tries and expected points a try of power, speed, bull. */
const rush = (n: [number, number, number], per: [number, number, number] = [0, 0, 0]): Tendencies => ({ rush: n.flatMap((k, i) => [k, Math.round(100 * k * per[i]!)]) });
const usual = rush([50, 40, 10]);
const league = (him: Tendencies, others = usual): Record<string, Tendencies> => ({ him, a: others, b: others, c: others, d: others });
const men = ['him', 'a', 'b', 'c', 'd'];

describe('what a man leans on', () => {
  it('is the choice he makes clearly more often than the others, with both shares', () => {
    const h = habitIn(league(rush([60, 40, 100])), 'him', men)!;
    expect(h).toMatchObject({ decision: 'rush', option: 'bull', chosen: 100, tries: 200, peers: 0.1 });
    expect(habitWords(h, 'DE')).toEqual({ head: 'Bull rushes more than most ends.', count: '50 of every 100 pass rushes, against their 10.', came: 'It has gone about as well for him as it does for them.' });
  });

  it('is nothing for an ordinary man, a short record, or a position with no film', () => {
    expect(habitIn(league(rush([100, 80, 20])), 'him', men)).toBeNull();
    expect(habitIn(league(rush([10, 10, 30])), 'him', men)).toBeNull();
    expect(habitIn({ him: rush([60, 40, 100]), a: usual }, 'him', ['him', 'a'])).toBeNull();
    expect(habitIn(league({}), 'him', men)).toBeNull();
    expect(habitIn(league({}), 'nobody', men)).toBeNull();
  });

  it('sets what it earned beside what the same choice earns the others, and calls it even inside the luck', () => {
    // Bull rushes pay everyone 0.5: his paying 0.5 is no better, however bad his others were.
    const pays = rush([50, 40, 40], [0, 0, 0.5]);
    const even = habitIn(league(rush([60, 40, 200], [-1, -1, 0.5]), pays), 'him', men)!;
    expect(even.edge).toBeCloseTo(0, 5);
    const luck = C.told * C.spread.points * Math.sqrt(1 / 200 + 1 / 160);
    const at = (over: number): string => habitWords(habitIn(league(rush([60, 40, 200], [0, 0, 0.5 + over]), pays), 'him', men)!, 'DE').came;
    expect(at(luck * 0.9)).toBe('It has gone about as well for him as it does for them.');
    expect(at(luck * 1.2)).toBe('His side does 0.38 expected points a play better on those than when they do it.');
    expect(at(-luck * 1.2)).toBe('His side does 0.38 expected points a play worse on those than when they do it.');
  });

  it('takes the men’s own spread where it is wider than one play’s', () => {
    const swing = [3, -2, 3, -2].map((x) => rush([50, 40, 40], [0, 0, x]));
    const records = { him: rush([60, 40, 200], [0, 0, 1.5]), a: swing[0]!, b: swing[1]!, c: swing[2]!, d: swing[3]! };
    const h = habitIn(records, 'him', men)!;
    expect(h.edge).toBeCloseTo(1, 5);
    expect(habitWords(h, 'DE').came).toBe('It has gone about as well for him as it does for them.');
  });

  it('says a carrier’s moves against his own odds', () => {
    const spin = (n: number, over: number): Tendencies => ({ moveWon: [100, 0, n, Math.round(100 * n * over), 40, 0] });
    const h = habitIn(league(spin(100, 0.12), spin(2, 0)), 'him', men)!;
    expect(h.option).toBe('spin');
    expect(habitWords(h, 'RB').came).toBe('It beats his man 12 times in 100 more than his odds say.');
    expect(habitWords(habitIn(league(spin(100, 0.05), spin(2, 0)), 'him', men)!, 'RB').came).toBe('It beats his man about as often as his odds say.');
  });

  it('is nothing in a league with no film yet', () => {
    const f = smallFranchise();
    expect(habitOf(f, Object.keys(f.players)[0]!)).toBeNull();
  });
});
