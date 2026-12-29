/** The practice snaps picked for house rules (src/league/sandbox/practice.ts): the one setting every format shares, and that it reaches the teams' practice. */
import { describe, expect, it } from 'vitest';
import { NEXT_ALL_ON, type CustomRule } from '../../engine/src';
import { startFranchise } from '../../src/franchise';
import { newWorld } from '../../src/league';
import { PRACTICE, applySandbox, practiceChosen, practiceConfig, practiceCost, practiceSnapsOf, tidySandbox, withSandbox } from '../../src/league/sandbox';
import { DEFAULT_USAGE_CONFIG } from '../../src/league/usage/config';
import { withSeasonStart } from '../../src/league/world';
import { SMALL, smallFranchise } from './fixtures';
import { quickLearn } from './quick_learn';

describe('practice snaps', () => {
  it('the standard leaves the league’s practice exactly as it is', () => {
    expect(practiceConfig(PRACTICE.standard, DEFAULT_USAGE_CONFIG.traits)).toBe(DEFAULT_USAGE_CONFIG.traits);
    expect(practiceSnapsOf({})).toBe(PRACTICE.standard);
    expect(practiceSnapsOf({ practiceSnaps: 123 })).toBe(PRACTICE.standard);
    expect(tidySandbox({ practiceSnaps: PRACTICE.standard })).toEqual({});
  });
  it('fewer snaps scale the counts and never lower the bar', () => {
    const base = DEFAULT_USAGE_CONFIG.traits, c = practiceConfig(300, base);
    expect(c.firstSnaps).toBe(300);
    expect(c.maxSnaps / c.minPaid).toBeCloseTo(base.maxSnaps / base.minPaid, 6);
    expect([c.minZ, c.minEach]).toEqual([base.minZ, base.minEach]);
  });
  it('a league keeps its choice in its file', () => {
    const st = withSandbox(startFranchise(7, 'pre_draft'), { practiceSnaps: 300 });
    expect(practiceChosen(st)).toBe(300);
    expect(practiceChosen(startFranchise(7, 'pre_draft'))).toBe(PRACTICE.standard);
  });
  it('later seasons, what a rule must have paid and the most it may take scale with it', () => {
    const base = DEFAULT_USAGE_CONFIG.traits;
    expect([base.firstSnaps, base.snaps, base.maxSnaps]).toEqual([1000, 500, 2000]); // what the pages say: half as many later, up to double
    for (const n of PRACTICE.sizes) {
      const c = practiceConfig(n, base), k = n / PRACTICE.standard;
      expect([c.firstSnaps, c.snaps, c.minPaid, c.maxSnaps]).toEqual([n, n / 2, base.minPaid * k, 2 * n]);
    }
  });
  const { traits: _quick, ...cfg } = quickLearn({ ...SMALL, game: { ...SMALL.game, engine: { clock: { quarterSeconds: 120 }, ...NEXT_ALL_ON } } } as typeof SMALL);
  const practiced = (rule: CustomRule): number => withSeasonStart(applySandbox(newWorld(smallFranchise(11), { adaptive: true }), { practiceSnaps: 100, houseRules: [rule] }), cfg).traits!.snaps;
  it('the choice reaches the season’s practice: that many snaps, twice over', { timeout: 120_000 }, () => {
    expect(practiced({ when: [{ id: 'moveBeat', n: 0 }], then: { id: 'offensePoints', n: 1 } })).toBe(200);
  });
  it('a rule that seldom pays gets more, up to double', { timeout: 120_000 }, () => {
    const n = practiced({ when: [{ id: 'lateralCaught' }], then: { id: 'offensePoints', n: 3 } });
    expect(n).toBeGreaterThan(200);
    expect(n).toBeLessThanOrEqual(400);
  });
  it('fewer is less certain, by the square root', () => {
    const costs = PRACTICE.sizes.map(practiceCost);
    for (let i = 1; i < costs.length; i++) expect(costs[i]!.to - costs[i]!.from).toBeLessThan(costs[i - 1]!.to - costs[i - 1]!.from);
    expect(practiceCost(PRACTICE.standard).smallest).toBe(1);
    expect(practiceCost(100).smallest).toBeCloseTo(Math.sqrt(10), 6);
  });
});
