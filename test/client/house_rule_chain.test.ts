/** The house rule as a chain of cards (src/client/sandbox/chain.ts): what it reads from a saved rule, and writes back. */
import { describe, expect, it } from 'vitest';
import { RULE_CONDITIONS, RULE_GROUPS, RULE_OUTCOMES, type RuleCondition } from '../../engine/src';
import { SENTENCE_IDS, canCause, canSwap, chainItems, chainOf, condOf, pickId, ruleSentence, whenOf, type Link } from '../../src/client/sandbox/chain';
import { PRACTICE_FOUND, certaintyWords, offBy } from '../../src/client/sandbox/practice';
import { listLabel } from '../../src/client/sandbox/picker';
import { PRACTICE_SNAPS, SANDBOX_PRESETS, practiceSize, tidySandbox } from '../../src/league/sandbox';

const hurdle: RuleCondition = { id: 'move', n: 3 }, broken: RuleCondition = { id: 'brokenTackle' }, td: RuleCondition = { id: 'touchdown' };

describe('chain and engine rule', () => {
  it('a saved rule of any condition, alone or paired with any other, opens and is written back as it was', () => {
    const all: RuleCondition[] = RULE_CONDITIONS.map((c) => ({ id: c.id, ...(c.param.kind === 'number' ? { n: c.param.max } : {}), ...(c.param.kind === 'role' ? { role: 'WR' as const } : {}) }));
    for (const a of all) for (const b of all) expect(whenOf(chainOf([a, b]))).toEqual([a, b]);
    for (const p of SANDBOX_PRESETS) for (const r of p.settings.houseRules ?? []) expect(whenOf(chainOf(r.when))).toEqual(r.when);
    expect(whenOf(chainOf([]))).toEqual([]);
  });
  it('"that caused" is the engine\'s one condition, "and" is two, and both mix in one rule', () => {
    const chain = (join: 'and' | 'caused'): Link[] => [{ c: hurdle, join: 'and' }, { c: broken, join }, { c: td, join: 'and' }];
    expect(whenOf(chain('caused'))).toEqual([{ id: 'moveBeat', n: 3 }, td]);
    expect(whenOf(chain('and'))).toEqual([hurdle, broken, td]);
    expect(chainOf(whenOf(chain('caused')))).toEqual(chain('caused'));
  });
  it('is offered only for a pair the engine can judge, in that order, and never for a card that is a result already', () => {
    const l = (...cs: RuleCondition[]): Link[] => cs.map((c) => ({ c, join: 'and' }));
    expect(canCause(l(hurdle, broken), 1)).toBe(true);
    expect(canCause(l(broken, hurdle), 1)).toBe(false);
    expect(canSwap(l(broken, hurdle), 1)).toBe(true);
    expect(canCause(l(broken, td), 1)).toBe(false);
    expect(canCause(l(hurdle, broken), 0)).toBe(false);
    // Asked for anyway: the engine gets "and", never a cause it can't judge.
    expect(whenOf([{ c: broken, join: 'and' }, { c: td, join: 'caused' }])).toEqual([broken, td]);
  });
});

describe('the picker and the sentence', () => {
  it('lists every condition once; what the card before can have caused comes first', () => {
    const items = chainItems(listLabel, RULE_GROUPS), ids = items.map((x) => x.id);
    expect(new Set(ids).size).toBe(ids.length);
    const covered = new Set(items.map((x) => condOf(x.id).id));
    for (const c of RULE_CONDITIONS) expect(covered.has(c.id) || c.id === 'moveBeat', c.id).toBe(true);
    for (const id of ids) expect(pickId(condOf(id))).toBe(id);
    const after = chainItems(listLabel, RULE_GROUPS, hurdle);
    expect(after[0]).toMatchObject({ id: 'brokenTackle', group: 'A hurdle can have caused' });
    expect(after).toHaveLength(items.length);
  });
  it('reads as plain sentences', () => {
    const say = (when: RuleCondition[], id: string, n?: number) => ruleSentence({ when, then: n === undefined ? { id } : { id, n } });
    expect(say([{ id: 'moveBeat', n: 3 }], 'offensePoints', 3)).toBe('When there is a hurdle that caused a broken tackle, the offense gets 3 extra points.');
    expect(say([{ id: 'moveBeat', n: 3 }, td], 'offensePoints', 1)).toBe('When there is a hurdle that caused a broken tackle, and a touchdown, the offense gets 1 extra point.');
    expect(say([hurdle, td, { id: 'gainAtLeast', n: 20 }], 'replayDown')).toBe('When there is a hurdle, a touchdown, and a gain of 20+ yards, the down is played again.');
    expect(say([hurdle, broken], 'firstDown')).toBe('When there is a hurdle and a broken tackle, the offense gets a first down.');
    expect(say([{ id: 'down', n: 4 }, { id: 'caughtBy', role: 'OL' }], 'touchdown')).toBe('When it is 4th down and the pass is caught by an OL, the offense scores a touchdown.');
    // Every condition reads as a clause or as a thing with its article.
    for (const c of RULE_CONDITIONS) expect(say([{ id: c.id }], 'firstDown'), c.id).toMatch(/^When (there is an? |there are |the |it is )/);
    expect(say([], 'touchdown')).toContain('Pick');
    for (const o of RULE_OUTCOMES) expect(SENTENCE_IDS.outcomes, o.id).toContain(o.id);
    for (const id of SENTENCE_IDS.clauses) expect(RULE_CONDITIONS.some((c) => c.id === id), id).toBe(true);
  });
});

describe('practice snaps', () => {
  it('the standard is saved as nothing and changes nothing; a picked size is exactly that many', () => {
    expect(tidySandbox({ practiceSnaps: PRACTICE_SNAPS.standard })).toEqual({});
    expect(tidySandbox({ practiceSnaps: 123 })).toEqual({});
    expect(tidySandbox({ practiceSnaps: 300 })).toEqual({ practiceSnaps: 300 });
    expect(practiceSize({})).toEqual({});
    expect(practiceSize({ practiceSnaps: 1000 })).toEqual({});
    expect(practiceSize({ practiceSnaps: 300 })).toEqual({ firstSnaps: 300, snaps: 300, minPaid: 0, maxSnaps: 300 });
  });
  it('says more doubt for fewer snaps', () => {
    const off = PRACTICE_SNAPS.sizes.map((n) => offBy(n));
    for (let i = 1; i < off.length; i++) expect(off[i]!).toBeLessThan(off[i - 1]!);
    expect(offBy(100)).toBeCloseTo(5.88, 2);
    for (const n of PRACTICE_SNAPS.sizes) for (const league of [true, false]) expect(certaintyWords(n, league).join(' ')).toContain(`over ${n.toLocaleString('en-US')} snaps`);
    // Every size offered was measured, and more snaps never found less.
    const found = PRACTICE_SNAPS.sizes.map((n) => PRACTICE_FOUND.found[n]!);
    expect(found).toEqual([...found].sort((a, b) => a - b));
    expect(certaintyWords(500, true)[0]).toBe('Teams spot who a new rule suits about 5 times in 10 in its first season.');
  });
});
