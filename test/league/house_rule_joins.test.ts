/** House rules' "and" and "that caused" (src/league/sandbox/joins.ts) and the practice snaps (practice.ts). */
import { describe, expect, it } from 'vitest';
import { NEXT_ALL_ON, conditionSpec, type RuleCondition } from '../../engine/src';
import { startFranchise } from '../../src/franchise';
import { CAUSES, PRACTICE, SANDBOX_PRESETS, addPart, causeResult, closeRule, flipJoin, openRule, practiceChosen, practiceConfig, practiceCost, practiceSnapsOf, removePart, replacePart, resultsFor, tidySandbox, withSandbox } from '../../src/league/sandbox';
import { newWorld, setRules } from '../../src/league';
import { withSeasonStart } from '../../src/league/world';
import { SMALL, smallFranchise } from './fixtures';
import { quickLearn } from './quick_learn';
import { DEFAULT_USAGE_CONFIG } from '../../src/league/usage/config';

const hurdle: RuleCondition = { id: 'move', n: 3 }, broken: RuleCondition = { id: 'brokenTackle' }, caused: RuleCondition = { id: 'moveBeat', n: 3 };
const gain: RuleCondition = { id: 'gainAtLeast', n: 20 }, td: RuleCondition = { id: 'touchdown' };

describe('how conditions go together', () => {
  it('every condition it names is in the engine’s catalogue', () => {
    for (const p of CAUSES) for (const id of [p.cause, p.result, p.as]) expect(conditionSpec(id), id).toBeDefined();
  });
  it('a saved rule opens and closes unchanged', () => {
    const saved: RuleCondition[][] = [[], [td], [caused], [hurdle, broken], [caused, gain], [gain, caused, td], [caused, { id: 'moveBeat', n: 0 }], [{ id: 'moveBeat' }], ...SANDBOX_PRESETS.flatMap((p) => (p.settings.houseRules ?? []).map((r) => r.when))];
    for (const when of saved) expect(closeRule(openRule(when))).toEqual(when);
    expect(openRule([gain, caused, td])).toEqual({ parts: [gain, hurdle, broken, td], joins: ['and', 'caused', 'and'] });
  });
  it('"and" turns into "that caused" and back, whichever was said first', () => {
    const on = flipJoin(openRule([hurdle, broken]), 0)!;
    expect(closeRule(on)).toEqual([caused]);
    expect(closeRule(flipJoin(on, 0)!)).toEqual([hurdle, broken]);
    expect(closeRule(flipJoin(openRule([broken, hurdle, td]), 0)!)).toEqual([caused, td]);
  });
  it('only a pair the engine can judge turns, and a result has one cause', () => {
    expect(flipJoin(openRule([gain, td]), 0)).toBeNull();
    expect(flipJoin(openRule([hurdle, td]), 0)).toBeNull();
    const two = openRule([{ id: 'move', n: 0 }, caused]);
    expect(flipJoin(two, 0)).toBeNull();
    expect(resultsFor(two, 0)).toEqual(['brokenTackle']);
    expect(resultsFor(two, 1)).toEqual([]);
    expect(resultsFor(openRule([td]), 0)).toEqual([]);
  });
  it('a move and a broken tackle said apart come side by side, nothing lost', () => {
    for (const when of [[hurdle, td, broken], [broken, gain, td, hurdle], [td, broken, gain, hurdle]]) {
      const o = openRule(when), k = o.parts.findIndex((_, i) => flipJoin(o, i));
      expect(k).toBeGreaterThanOrEqual(0);
      expect(o.parts.map((c) => c.id).sort()).toEqual(when.map((c) => c.id).sort());
      expect(o.joins).toEqual(when.slice(1).map(() => 'and'));
    }
  });
  it('changing or taking out a side of "that caused" leaves an honest "and"', () => {
    const o = openRule([caused, gain]);
    expect(closeRule(replacePart(o, 0, td))).toEqual([td, broken, gain]);
    expect(closeRule(replacePart(o, 0, { id: 'move', n: 1 }))).toEqual([{ id: 'moveBeat', n: 1 }, gain]);
    expect(closeRule(replacePart(o, 1, td))).toEqual([hurdle, td, gain]);
    expect(closeRule(removePart(o, 0))).toEqual([broken, gain]);
    expect(closeRule(removePart(o, 1))).toEqual([hurdle, gain]);
    expect(closeRule(removePart(o, 2))).toEqual([caused]);
    expect(closeRule(removePart(openRule([td]), 0))).toEqual([]);
  });
  it('adds: joined as asked where it can be judged, else "and"; a whole "that caused" replaces a part', () => {
    expect(closeRule(addPart(openRule([hurdle]), broken, 'caused'))).toEqual([caused]);
    expect(closeRule(addPart(openRule([td]), broken, 'caused'))).toEqual([td, broken]);
    expect(closeRule(addPart(openRule([]), td))).toEqual([td]);
    expect(closeRule(causeResult(openRule([td, gain]), 0, caused))).toEqual([caused, gain]);
    expect(closeRule(causeResult(openRule([caused, gain]), 0, { id: 'moveBeat', n: 0 }))).toEqual([{ id: 'moveBeat', n: 0 }, gain]);
  });
});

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
  it('the choice reaches the season’s practice', { timeout: 120_000 }, () => {
    const game = { ...SMALL.game, engine: { clock: { quarterSeconds: 120 }, ...NEXT_ALL_ON } }, { traits: _quick, ...cfg } = quickLearn({ ...SMALL, game } as typeof SMALL);
    const w = setRules(newWorld(withSandbox(smallFranchise(11), { practiceSnaps: 100 }), { adaptive: true }), { customRules: { list: [{ when: [{ id: 'moveBeat', n: 0 }], then: { id: 'offensePoints', n: 1 } }] } });
    expect(withSeasonStart(w, cfg).traits?.snaps).toBe(200);
  });
  it('fewer is less certain, by the square root', () => {
    const costs = PRACTICE.sizes.map(practiceCost);
    for (let i = 1; i < costs.length; i++) expect(costs[i]!.to - costs[i]!.from).toBeLessThan(costs[i - 1]!.to - costs[i - 1]!.from);
    expect(practiceCost(PRACTICE.standard).smallest).toBe(1);
    expect(practiceCost(100).smallest).toBeCloseTo(Math.sqrt(10), 6);
  });
});
