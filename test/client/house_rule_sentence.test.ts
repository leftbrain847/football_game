/** The house rule as a sentence (src/client/sandbox/wording.ts): its words, and what a tap on each changes. */
import { describe, expect, it } from 'vitest';
import { RULE_CONDITIONS, RULE_OUTCOMES, type CustomRule } from '../../engine/src';
import { PRACTICE } from '../../src/league/sandbox';
import { plainSentence, practiceWords, sentenceOf, whatCounts } from '../../src/client/sandbox/wording';

const rule = (when: CustomRule['when'], then: CustomRule['then'] = { id: 'offensePoints', n: 3 }): CustomRule => ({ when, then });

describe('the sentence', () => {
  it('reads as J says it', () => {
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
