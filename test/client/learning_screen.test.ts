import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { newWorld, rulesLog } from '../../src/league';
import { changeKind, ruleChangeWords, ruleChanges } from '../../src/league/insight/model';
import type { LearningStamp } from '../../src/league/learning/stamp';
import { DEFAULT_LEARNING, fullLearning, learningOf, trimLearning, type LeagueLearning } from '../../src/league/learning/config';
import { weightsAt } from '../../src/league/learning/film';
import { SLIDERS_SAY, SYSTEM_SAYS, SYSTEM_SWITCH, learningChanges, learningLines, sliderNow } from '../../src/league/learning/words';
import { sandboxOf, tidySandbox } from '../../src/league/sandbox';
import { franchiseOf } from '../../src/league/saved';
import { DEFAULT_SHARED_FILM } from '../../src/league/shared_film';
import { rulesSummary, setupChanges } from '../../src/client/lab/rules_summary';
import { mountSandbox } from '../../src/client/sandbox';
import { learningCard } from '../../src/client/sandbox/learning';
import { lookWordsOf } from '../../src/client/league/look_page';
import { smallFranchise } from '../league/fixtures';
import { fakePage, type FakeNode } from './fake_dom';

/** What the league learns from, on the rules screen (src/client/sandbox/learning.ts, docs/decisions/new_learning.md). */

let page: ReturnType<typeof fakePage>;
beforeEach(() => { page = fakePage(); });
afterEach(() => page.restore());

const slide = (row: FakeNode, v: number): void => { const r = row.byClass('sb-range')[0]!; r.value = String(v); r.fire('input'); };

describe('the card', () => {
  const mount = (start: LeagueLearning = {}, teams = 32) => {
    let set = start;
    const card = learningCard(() => fullLearning(set), (c) => { set = trimLearning({ ...set, ...c }); }, teams) as unknown as FakeNode;
    return { card, saved: () => set };
  };

  it('opens on Classic with no sliders; New brings both, at 1.0, and says how to come back', () => {
    const { card, saved } = mount();
    expect(card.byClass('on').map((b) => b.textContent)).toEqual(['Classic']);
    expect(card.byClass('sb-range')).toEqual([]);
    expect(card.textContent).toContain(SYSTEM_SAYS.classic);
    card.button('New').click();
    expect(saved()).toEqual({ system: 'new' });
    expect(card.byClass('sb-range').map((r) => r.value)).toEqual(['1', '1']);
    expect(card.textContent).toContain(SYSTEM_SWITCH.new);
    expect(card.textContent).toContain(SLIDERS_SAY);
    for (const m of card.byClass('sb-learn-marks')) expect(m.byClass('std').map((x) => x.textContent)).toEqual(['1.0']);
  });

  it('a slider says what its number means as it moves, and goes back to 1.0', () => {
    const { card, saved } = mount({ system: 'new' }), [coaches, players] = card.byClass('sb-speed-row') as [FakeNode, FakeNode];
    slide(coaches, 1.5); slide(players, 0.3);
    expect(saved()).toEqual({ system: 'new', coaches: 1.5, players: 0.3 });
    expect(coaches.byClass('sb-dial-val')[0]!.textContent).toBe('1.5');
    expect(coaches.byClass('sb-learn-now')[0]!.textContent).toBe(sliderNow('coaches', 1.5, 32));
    expect(players.byClass('sb-learn-now')[0]!.textContent).toBe(sliderNow('players', 0.3, 32));
    coaches.button('Back to 1.0').click(); players.button('Back to 1.0').click();
    expect(saved()).toEqual({ system: 'new' });
  });

  it('back on Classic the sliders go, and come back where they were', () => {
    const { card, saved } = mount({ system: 'new', players: 2 });
    card.button('Classic').click();
    expect(saved()).toEqual({});
    expect(card.byClass('sb-range')).toEqual([]);
    card.button('New').click();
    expect(card.byClass('sb-range').map((r) => r.value)).toEqual(['1', '2']);
  });
});

describe('the words', () => {
  it('say the sizes the code uses', () => {
    expect(sliderNow('players', 1, 32)).toContain(`${DEFAULT_SHARED_FILM.tries} tries`);
    expect(sliderNow('players', 1, 32)).toContain('same as on Classic');
    expect(sliderNow('players', 2, 32)).toContain(`${2 * DEFAULT_SHARED_FILM.tries} tries`);
    expect(sliderNow('coaches', 0.4, 32)).toContain('40%');
    for (const teams of [12, 32]) expect(sliderNow('coaches', 1.5, teams)).toContain(`${Math.round(100 * weightsAt(1.5, teams / 2).far)}%`);
  });

  it('say something of their own at each end, in the middle and between', () => {
    for (const s of ['coaches', 'players'] as const) expect(new Set([0, 0.5, 1, 1.5, 2].map((v) => sliderNow(s, v, 12))).size).toBe(5);
  });

  it('League setup names New among what is bent, and not Classic, whatever its sliders were left at', () => {
    const f = smallFranchise(11);
    expect(setupChanges(f, { learning: { system: 'new', coaches: 1.5 } })).toEqual(['New learning: coaches 1.5, players 1.0']);
    expect(rulesSummary(setupChanges(f, { learning: { coaches: 1.5 } }))).toBe('The standard rules. Nothing bent.');
    expect(learningLines(undefined)).toEqual([]);
  });
});

describe('a change of it, in a list of changes', () => {
  it('names the system, then the sliders that moved, and nothing that does nothing', () => {
    expect(learningChanges({}, { system: 'new' })).toEqual(['Learning: Classic → New']);
    expect(learningChanges({}, { system: 'new', coaches: 1.5 })).toEqual(['Learning: Classic → New', 'Coaches learn from others: 1.0 → 1.5']);
    expect(learningChanges({ system: 'new', players: 2 }, { system: 'new' })).toEqual(['Players learn from others: 2.0 → 1.0']);
    expect(learningChanges({ system: 'new', players: 2 }, { players: 2 })).toEqual(['Learning: New → Classic']);
    expect(learningChanges({}, { coaches: 2 })).toEqual([]);
  });

  it('is enough on its own for a Look ahead to list', () => {
    const f0 = smallFranchise(11), f = franchiseOf(newWorld(f0, { adaptive: true }), f0.league.teams[0]!.id);
    expect(lookWordsOf(f, { sandbox: { learning: { system: 'new' } }, book: {}, rulebook: {}, bodies: 'changed', setup: false }).changes).toEqual(['Learning: Classic → New']);
  });
});

describe('what a season was learned by', () => {
  const season = (year: number, learning?: LearningStamp[]) => ({ season: year, year, rules: {}, ...(learning ? { learning } : {}) });
  const history = [season(2026), season(2027, [[1, 'new', 1, 1]]), season(2028, [[1, 'new', 1, 1], [5, 'new', 1.5, 1]]), season(2029)];

  it('marks the trends where it changed', () => {
    expect(ruleChanges(history).map((c) => [c.season, ruleChangeWords(c), changeKind(c)])).toEqual([
      [2027, 'Learning: Classic → New', 'change of learning'],
      [2028, 'Coaches learn from others: 1.0 → 1.5 from week 5', 'change of learning'],
      [2029, 'Learning: New → Classic', 'change of learning'],
    ]);
  });

  it('and stands in the rulebook’s list of changes, newest first', () => {
    expect(rulesLog(history).map((e) => [e.year, e.week, e.changes.map((c) => c.text)])).toEqual([
      [2029, undefined, ['Learning: New → Classic']],
      [2028, 5, ['Coaches learn from others: 1.0 → 1.5']],
      [2027, undefined, ['Learning: Classic → New']],
    ]);
  });
});

describe('on the League rules screen', () => {
  it('sits on the Coaches tab, is saved with Apply, and switches back', async () => {
    const f0 = smallFranchise(11);
    let f = franchiseOf(newWorld(f0, { adaptive: true }), f0.league.teams[0]!.id);
    const open = (): void => { mountSandbox(page.app as unknown as HTMLElement, { state: () => f, save: (n) => { f = n; }, onBack: () => {}, tab: 'coaches' }); };
    const card = (): FakeNode => page.app.byClass('sb-learn')[0]!, apply = async (): Promise<void> => { page.app.button('Apply from the next game').click(); await Promise.resolve(); await Promise.resolve(); };
    open();
    card().button('New').click();
    expect(page.app.byClass('sb-applybar-txt')[0]!.textContent).toBe('1 change not applied yet');
    slide(card().byClass('sb-speed-row')[0]!, 2);
    expect(page.app.byClass('sb-applybar-txt')[0]!.textContent).toBe('2 changes not applied yet');
    await apply();
    expect(learningOf(f)).toEqual({ ...DEFAULT_LEARNING, system: 'new', coaches: 2 });
    open();
    // Looked at and put back: nothing to apply. Classic instead of what is saved: something is.
    card().button('Classic').click();
    expect(page.app.byClass('sb-applybar-txt')[0]!.textContent).toBe('Changes not applied yet');
    card().button('New').click();
    expect(page.app.byClass('sb-applybar-txt')[0]!.textContent).toBe('2 changes in effect');
    card().button('Classic').click();
    await apply();
    expect(learningOf(f).system).toBe('classic');
    expect(tidySandbox(sandboxOf(f)).learning?.system).toBeUndefined();
  });
});
