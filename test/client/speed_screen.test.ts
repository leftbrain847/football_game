import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { newWorld, rulesLog } from '../../src/league';
import { coachTraits, ideasOf } from '../../src/league/adapt/coach';
import { leagueStyle } from '../../src/league/adapt/learn';
import { ADAPT_SIDES, ADAPT_SPEEDS, DEFAULT_SPEED_CONFIG, NORMAL_RATES, type LeagueSpeed, type SpeedStamp } from '../../src/league/adapt/speed';
import { SPEED_SAYS, SPEED_WHEN, speedLines } from '../../src/league/adapt/speed_words';
import { ruleChangeWords, ruleChanges } from '../../src/league/insight';
import { applySandbox, sandboxOf } from '../../src/league/sandbox';
import { franchiseOf } from '../../src/league/saved';
import { rulesSummary, setupChanges } from '../../src/client/lab/rules_summary';
import { speedCard } from '../../src/client/sandbox/speed';
import { mountSandbox } from '../../src/client/sandbox';
import { smallFranchise } from '../league/fixtures';
import { fakePage, type FakeNode } from './fake_dom';

/** Adaptation speed on the screens (docs/decisions/adaptation_speed.md): the rules screen, setup's summary, the season's record and trends, a coach's words. */

let page: ReturnType<typeof fakePage>;
beforeEach(() => { page = fakePage(); });
afterEach(() => page.restore());
const NOW = { offense: 'normal', defense: 'normal' } as const;

describe('the card', () => {
  it('two rows of four, each with its line, Normal picked in a league that never chose', () => {
    const got: [string, string][] = [];
    let speed: LeagueSpeed | undefined;
    const card = speedCard(() => speed, (side, v) => { got.push([side, v]); speed = { ...speed, [side]: v }; }, { setup: false, was: NOW, underWay: true }) as unknown as FakeNode;
    const rows = card.byClass('sb-speed-row');
    expect(rows.map((r) => r.buttons().map((b) => b.textContent))).toEqual([['Off', 'Slow', 'Normal', 'Fast'], ['Off', 'Slow', 'Normal', 'Fast']]);
    expect(rows.map((r) => r.byClass('on').map((b) => b.textContent))).toEqual([['Normal'], ['Normal']]);
    expect(rows.map((r) => r.byClass('ds-seg-note')[0]!.textContent)).toEqual([SPEED_SAYS.offense.normal, SPEED_SAYS.defense.normal]);
    expect(card.byClass('sb-speed-when')[0]!.textContent).toBe(SPEED_WHEN.league);
    rows[1]!.button('Off').click();
    expect(got).toEqual([['defense', 'off']]);
    expect(rows[1]!.byClass('ds-seg-note')[0]!.textContent).toBe(SPEED_SAYS.defense.off);
    // Off with a season under way: what it goes back to.
    expect(card.byClass('sb-speed-when')[0]!.textContent).toContain(SPEED_WHEN.offNow('defense'));
  });

  it('every choice says something of its own, and the sizes said are the ones used', () => {
    for (const side of ADAPT_SIDES) expect(new Set(ADAPT_SPEEDS.map((v) => SPEED_SAYS[side][v])).size).toBe(4);
    expect(DEFAULT_SPEED_CONFIG.rates).toEqual({ off: 0, slow: 0.5, normal: 1, fast: 2 });
    for (const side of ADAPT_SIDES) { expect(SPEED_SAYS[side].slow.toLowerCase()).toContain('half'); expect(SPEED_SAYS[side].fast.toLowerCase()).toContain('twice'); }
  });
});

describe('on the League rules screen', () => {
  const click = (text: string): void => page.app.button(text).click();
  it('sits on the Coaches tab, is saved with Apply, and is there again when it opens', async () => {
    const f0 = smallFranchise(11);
    let f = franchiseOf(newWorld(f0, { adaptive: true }), f0.league.teams[0]!.id);
    const open = (): void => { mountSandbox(page.app as unknown as HTMLElement, { state: () => f, save: (n) => { f = n; }, onBack: () => {}, tab: 'coaches' }); };
    open();
    page.app.byClass('sb-speed-row')[0]!.button('Slow').click();
    expect(page.app.byClass('sb-applybar-txt')[0]!.textContent).toBe('1 change not applied yet');
    click('Apply from the next game');
    await Promise.resolve(); await Promise.resolve();
    expect(sandboxOf(f).speed).toEqual({ offense: 'slow' });
    open();
    expect(page.app.byClass('sb-speed-row').map((r) => r.byClass('on')[0]!.textContent)).toEqual(['Slow', 'Normal']);
    // The dials below say how the two go together.
    expect(page.app.textContent).toContain(SPEED_WHEN.dials);
  });

  it('League setup names it among what is bent', () => {
    const f = smallFranchise(11);
    expect(setupChanges(f, { speed: { offense: 'off', defense: 'fast' } })).toEqual(['Offenses don’t adapt', 'Defenses adapt fast']);
    expect(rulesSummary(setupChanges(f, { speed: { defense: 'slow' } }))).toBe('1 rule bent: Defenses adapt slowly.');
    expect(speedLines({ offense: 'normal' })).toEqual([]);
  });
});

describe('what a season was played at', () => {
  const season = (year: number, speeds?: SpeedStamp[]) => ({ season: year, year, rules: {}, ...(speeds ? { speeds } : {}) });
  const history = [season(2026), season(2027, [[1, 'normal', 'slow']]), season(2028, [[1, 'normal', 'slow'], [5, 'off', 'slow']]), season(2029)];

  it('marks the trends where it changed, with the week when it was during a season', () => {
    expect(ruleChanges(history).map((c) => [c.season, ruleChangeWords(c)])).toEqual([
      [2027, 'Defenses adapt: Normal → Slow'],
      [2028, 'Offenses adapt: Normal → Off from week 5'],
      [2029, 'Offenses adapt: Off → Normal · Defenses adapt: Slow → Normal'],
    ]);
  });

  it('and stands in the rulebook’s list of changes, newest first', () => {
    expect(rulesLog(history).map((e) => [e.year, e.week, e.changes.map((c) => c.text)])).toEqual([
      [2029, undefined, ['Offenses adapt: Off → Normal', 'Defenses adapt: Slow → Normal']],
      [2028, 5, ['Offenses adapt: Normal → Off']],
      [2027, undefined, ['Defenses adapt: Normal → Slow']],
    ]);
  });
});

describe('a coach’s words', () => {
  it('at Off never say he comes up with, copies or learns anything', () => {
    const list = coachTraits({ ...leagueStyle(7, 'a'), risk: 2 }, true, { offense: 0, defense: 0 });
    expect(list.map((t) => t.id)).not.toContain('mutation');
    expect(new Set(list.map((t) => t.says)).size).toBe(list.length);
    for (const t of list) expect(t.says).not.toContain('until film says otherwise');
  });

  it('say what he does at the league’s speed, not what he would at Normal', () => {
    const s = { ...leagueStyle(7, 'a'), curiosity: 1, copycat: 0.8 }, says = (o: number, d: number, id: string): string => coachTraits(s, true, { offense: o, defense: d }).find((t) => t.id === id)!.says;
    expect(coachTraits(s, true)).toEqual(coachTraits(s, true, NORMAL_RATES));
    expect(says(0.5, 1, 'curiosity')).toContain(`Tries ${ideasOf({ curiosity: 0.5 })} new plays an offseason`);
    expect(says(0.5, 1, 'copycat')).toContain('40% of the time');
    expect(says(2, 1, 'copycat')).toContain('100% of the time');
    for (const id of ['curiosity', 'copycat']) expect(says(0, 1, id)).toContain('don’t adapt');
    for (const id of ['scheme', 'drift']) { expect(says(1, 0, id)).toContain('don’t adapt'); expect(says(0, 1, id)).not.toContain('don’t adapt'); }
  });

  it('the sentence over the dials is true: Invent rate 1 at Slow is 0.5 at Normal', () => {
    expect(SPEED_WHEN.dials).toContain('invent rate of 1 in a league at Slow tries as many as 0.5 does at Normal');
    expect(DEFAULT_SPEED_CONFIG.rates.slow * 1).toBe(0.5);
  });

  it('a league with it set still opens and applies', () => {
    const w = applySandbox(newWorld(smallFranchise(11), { adaptive: true }), { speed: { offense: 'fast' } });
    expect(sandboxOf(applySandbox(w, { ...sandboxOf(w.franchise), aiLaterals: 0.01 }).franchise).speed).toEqual({ offense: 'fast' });
  });
});
