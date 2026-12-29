/** House rules, format "Sentence" (src/client/sandbox/formats/sentence): its words, what a tap on each changes, and "and" / "that caused" (joins.ts). */
import { describe, expect, it } from 'vitest';
import { RULE_CONDITIONS, RULE_OUTCOMES, conditionSpec, type CustomRule, type RuleCondition } from '../../engine/src';
import { CAUSES, addPart, causeResult, closeRule, flipJoin, openRule, removePart, replacePart, resultsFor } from '../../src/client/sandbox/formats/sentence/joins';
import { plainSentence, practiceWords, sentenceOf, whatCounts } from '../../src/client/sandbox/formats/sentence/wording';
import { PRACTICE, SANDBOX_PRESETS } from '../../src/league/sandbox';

const rule = (when: CustomRule['when'], then: CustomRule['then'] = { id: 'offensePoints', n: 3 }): CustomRule => ({ when, then });

describe('the sentence', () => {
  it('reads as J says it', () => {
    const spot = RULE_CONDITIONS.find((c) => c.label === 'inside the opponent 20')!;
    expect(plainSentence(rule([{ id: spot.id }]))).toBe('When it’s inside the opponent 20, the offense gets 3 points.');
    expect(plainSentence(rule([{ id: 'moveBeat', n: 3 }]))).toBe('When there’s a hurdle that caused a broken tackle, the offense gets 3 points.');
    expect(plainSentence(rule([{ id: 'move', n: 3 }, { id: 'brokenTackle' }]))).toBe('When there’s a hurdle and a broken tackle, the offense gets 3 points.');
    expect(plainSentence(rule([{ id: 'moveBeat', n: 0 }, { id: 'down', n: 4 }, { id: 'gainAtLeast', n: 20 }], { id: 'touchdown' }))).toBe('When there’s a juke that caused a broken tackle and it’s 4th down and there’s a gain of 20+ yards, it’s a touchdown.');
    expect(plainSentence(rule([{ id: 'caughtBy', role: 'OL' }], { id: 'defensePoints', n: 1 }))).toBe('When the pass is caught by an OL, the defense gets 1 point.');
  });
  it('has words for every condition and outcome, with no blanks left in', () => {
    for (const c of RULE_CONDITIONS) for (const o of RULE_OUTCOMES) expect(plainSentence(rule([{ id: c.id }], { id: o.id }))).toMatch(/^When [^{}]+, [^{}]+\.$/);
  });
  it('every word but the punctuation is a tap', () => {
    for (const c of RULE_CONDITIONS) for (const w of sentenceOf(rule([{ id: c.id }, { id: 'touchdown' }]))) if (!/^[,.]$/.test(w.text)) expect(w.tap, w.text).not.toBeNull();
  });
  it('says what "that caused" counts that "and" does not', () => {
    expect(whatCounts(rule([{ id: 'moveBeat', n: 3 }]))[0]).toMatch(/hurdle has to beat the tackler/);
    expect(whatCounts(rule([{ id: 'move', n: 3 }, { id: 'brokenTackle' }]))[0]).toMatch(/even if the one didn’t lead to the other/);
  });
  it('a practice size says what it costs; the teams’ part only in a league', () => {
    for (const n of PRACTICE.sizes) { expect(practiceWords(n, true)).toMatch(/Teams/); expect(practiceWords(n, false)).not.toMatch(/Teams/); }
    expect(practiceWords(100, false)).toBe('You’d see 12 to 28; a tenth of the wait.');
  });
});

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
