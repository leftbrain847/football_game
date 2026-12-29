/** House rules, "start from an idea" (docs/away/lanes/HC.md): every path of taps ends in a rule the engine can play. */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, RULE_CONDITIONS, RULE_OUTCOMES, ruleProblems, type CustomRule, type RuleCondition } from '../../engine/src';
import { IDEAS, OTHER_RESULTS, POINT_CHOICES, ideaRule, paidSide, pointsThen } from '../../src/client/sandbox/ideas';
import { PART_ITEMS } from '../../src/client/sandbox/editor';
import { rangeWords } from '../../src/client/sandbox/practice_pick';
import { newFlow, stepBack } from '../../src/client/sandbox/start';
import { CAUSES, clauseOf, flipLink, partsOf, plainRule, resultOf, settled, whenOf } from '../../src/league/sandbox/parts';
import { PRACTICE_SIZES, practiceSizeOf, practiceTraitsConfig, shareRange } from '../../src/league/sandbox/practice';
import { tidySandbox } from '../../src/league/sandbox';
import { DEFAULT_USAGE_CONFIG } from '../../src/league/usage/config';

const hurdle: RuleCondition = { id: 'move', n: 3 }, broken: RuleCondition = { id: 'brokenTackle' }, td: RuleCondition = { id: 'touchdown' };
const caused: RuleCondition = { id: 'moveBeat', n: 3 };

describe('ideas', () => {
  it('J’s own: a hurdle that caused a broken tackle, 3 points', () => {
    const idea = IDEAS.find((i) => i.id === 'move')!;
    const r = ideaRule(idea, [0, 0], pointsThen(paidSide(idea.by, 'reward'), 3));
    expect(r).toEqual({ when: [caused], then: { id: 'offensePoints', n: 3 } });
    expect(plainRule(r)).toBe('When a hurdle causes a broken tackle, the offense gets 3\u00a0extra points.');
    expect(ideaRule(idea, [0, 1], { id: 'touchdown' }).when).toEqual([hurdle, broken]);
    expect(ideaRule(idea, [0, 2], { id: 'touchdown' }).when).toEqual([hurdle]);
  });
  it('every path through every idea, rewarded or punished, is a rule that can fire', () => {
    let n = 0;
    for (const idea of IDEAS) for (const aim of ['reward', 'punish'] as const) {
      const side = paidSide(idea.by, aim), results = [...POINT_CHOICES.map((p) => pointsThen(side, p)), ...OTHER_RESULTS[side].map((r) => r.then)];
      const paths = idea.questions.reduce<number[][]>((acc, q) => acc.flatMap((p) => q.answers.map((_, i) => [...p, i])), [[]]);
      for (const p of paths) for (const then of results) { n++; expect(ruleProblems(ideaRule(idea, p, then), DEFAULT_GAME_CONFIG), `${idea.id} ${p.join()} ${then.id}`).toEqual([]); }
    }
    expect(n).toBeGreaterThan(500);
  });
  it('a reward goes to whoever made the play, a punishment to the other side', () => {
    expect([paidSide('offense', 'reward'), paidSide('offense', 'punish'), paidSide('defense', 'reward'), paidSide('defense', 'punish')]).toEqual(['offense', 'defense', 'defense', 'offense']);
  });
  it('Back undoes one tap at a time, then leaves', () => {
    const f = newFlow(IDEAS[0]!, 'reward');
    f.answers.push(0, 1);
    f.rule = { when: [hurdle], then: { id: 'touchdown' } };
    expect([stepBack(f), f.rule, f.answers.length]).toEqual([true, null, 2]);
    expect([stepBack(f), stepBack(f), stepBack(f)]).toEqual([true, true, false]);
  });
});

describe('“and” and “that caused”', () => {
  it('a saved rule opens as it was and is written back the same', () => {
    const saved: RuleCondition[][] = [[caused], [hurdle, broken], [caused, td], [td, caused, { id: 'down', n: 4 }], [{ id: 'moveBeat' }], [{ id: 'caughtBy', role: 'TE' }, td], [{ id: 'lateral' }, { id: 'groundBall' }]];
    for (const when of saved) expect(whenOf(partsOf(when))).toEqual(when);
    // Every condition there is.
    for (const c of RULE_CONDITIONS) expect(whenOf(partsOf([{ id: c.id }]))).toEqual([{ id: c.id }]);
  });
  it('a tap switches a joint the engine can judge, back and forth, mixed with others', () => {
    const three = partsOf([hurdle, broken, td]), on = flipLink(three, 1)!;
    expect(whenOf(on)).toEqual([caused, td]);
    expect(on.map((p) => p.link)).toEqual(['and', 'caused', 'and']);
    expect(whenOf(flipLink(on, 1)!)).toEqual([hurdle, broken, td]);
    // The wrong way round is put right.
    expect(whenOf(flipLink(partsOf([broken, hurdle]), 1)!)).toEqual([caused]);
  });
  it('a pair it can’t judge stays “and”; a cause whose half was changed or removed goes back to “and”', () => {
    expect(flipLink(partsOf([hurdle, td]), 1)).toBeNull();
    expect(flipLink(partsOf([broken, td]), 1)).toBeNull();
    const pair = partsOf([caused]);
    expect(whenOf(settled([{ ...pair[0]!, cond: { id: 'run' } }, pair[1]!]))).toEqual([{ id: 'run' }, broken]);
    expect(settled([pair[1]!])).toEqual([{ cond: broken, link: 'and' }]);
    // Two moves, one broken tackle: only one of them can be its cause.
    const spin: RuleCondition = { id: 'move', n: 1 };
    expect(flipLink(partsOf([caused, spin]), 2)).toBeNull();
  });
  it('the joined pairs are the engine’s own conditions and are not offered whole', () => {
    for (const c of CAUSES) for (const id of [c.cause, c.result, c.as]) expect(RULE_CONDITIONS.some((x) => x.id === id), id).toBe(true);
    expect(PART_ITEMS.length).toBe(RULE_CONDITIONS.length - CAUSES.length);
  });
  it('every condition and outcome has its words', () => {
    for (const c of RULE_CONDITIONS) { expect(clauseOf({ id: c.id }), c.id).not.toBe(c.id); expect(clauseOf({ id: c.id })).not.toMatch(/undefined|NaN|\{/); }
    for (const o of RULE_OUTCOMES) { expect(resultOf({ id: o.id }), o.id).not.toBe(o.id); expect(resultOf({ id: o.id })).not.toMatch(/undefined|NaN|\{/); }
    const r: CustomRule = { when: [caused, { id: 'down', n: 4 }, { id: 'redZone' }], then: { id: 'offensePoints', n: 1 } };
    expect(plainRule(r)).toBe('When a hurdle causes a broken tackle, it’s 4th down and the snap is inside the opponent’s 20, the offense gets 1\u00a0extra point.');
  });
});

describe('practice snaps', () => {
  const T = DEFAULT_USAGE_CONFIG.traits;
  it('the standard is today’s practice and saves nothing; fewer keep the bar for believing a trait', () => {
    expect(PRACTICE_SIZES).toEqual([100, 300, 500, 1000]);
    expect(practiceTraitsConfig(1000)).toEqual({});
    expect(T.firstSnaps).toBe(1000);
    expect(tidySandbox({ practiceSnaps: 1000 })).toEqual({});
    expect(tidySandbox({ practiceSnaps: 300 })).toEqual({ practiceSnaps: 300 });
    expect(tidySandbox({ practiceSnaps: 7 as never })).toEqual({});
    expect(practiceSizeOf(undefined)).toBe(1000);
    for (const n of [100, 300, 500] as const) {
      const c = { ...T, ...practiceTraitsConfig(n) };
      expect(c.firstSnaps).toBe(n);
      expect(c.snaps).toBeLessThanOrEqual(n);
      expect(c.maxSnaps).toBe(2 * n);
      expect([c.minEach, c.minZ]).toEqual([T.minEach, T.minZ]);
    }
  });
  it('fewer snaps leave a wider range; nothing seen is not never', () => {
    const w = PRACTICE_SIZES.map((n) => { const [lo, hi] = shareRange(n / 10, n); expect(lo).toBeLessThan(0.1); expect(hi).toBeGreaterThan(0.1); return hi - lo; });
    for (let i = 1; i < w.length; i++) expect(w[i]!).toBeLessThan(w[i - 1]!);
    expect(rangeWords(0, 100)).toBe('0 to 4 in 100');
    expect(shareRange(100, 100)[1]).toBe(1);
  });
});
