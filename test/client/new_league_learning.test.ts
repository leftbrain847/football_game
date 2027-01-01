/** A league made on the new-franchise screen learns by New; every other league stays as it says (src/league/learning/made_on.ts). */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { draftOf, readSave, startFranchise, writeSave, type FranchiseState } from '../../src/franchise';
import { franchiseOf, newWorld, rulesLog, worldOf } from '../../src/league';
import { newLeague } from '../../src/client/franchise/new_league';
import { openLeagueSetup } from '../../src/client/lab/setup';
import { rulesSummary, setupChanges } from '../../src/client/lab/rules_summary';
import { mountSandbox } from '../../src/client/sandbox';
import { challengeLeague, monthlyChallenge, startChallenge } from '../../src/league/challenge';
import { ruleChanges } from '../../src/league/insight/model';
import { labOf } from '../../src/league/lab/index';
import { withNewDecides } from '../../src/league/decide';
import { learningOf, newLearning } from '../../src/league/learning/config';
import { NEW_LEAGUE, madeOn, withLearningOf } from '../../src/league/learning/made_on';
import { stampLearning, type LearningStamp } from '../../src/league/learning/stamp';
import { learningCount, learningLines } from '../../src/league/learning/words';
import { sandboxOf } from '../../src/league/sandbox';
import { generateLeague } from '../../src/teams';
import { smallFranchise } from '../league/fixtures';
import { fakePage } from './fake_dom';

const league = generateLeague(5), team = league.teams[0]!.id;
const wait = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

describe('what a league learns by from the start', () => {
  it('New, with both sliders at 1.0, when it is made on the new-franchise screen, and it stays so through the save', () => {
    for (const mode of ['pre_draft', 'post_draft'] as const) {
      const s = newLeague(5, mode, league, team);
      expect(newLearning(s)).toMatchObject({ system: 'new', coaches: 1, players: 1 });
      const back = readSave(writeSave(s, 'x', '2027-01-01T00:00:00Z'));
      if (!back.ok) throw new Error('unreadable');
      expect(learningOf(back.state)).toEqual(learningOf(s));
      expect(madeOn(back.state)).toBe('new');
      expect(newLearning(worldOf(s).franchise)).toBeDefined();
    }
  });

  it('Classic for every league that says nothing: one that exists, one made in code, and the Monthly Challenge', () => {
    for (const s of [startFranchise(5, 'post_draft', { leagueSpec: league, userTeamId: team }), smallFranchise(11), franchiseOf(newWorld(smallFranchise(11), { adaptive: true }), null)]) {
      expect(newLearning(s)).toBeUndefined();
      expect(madeOn(s)).toBe('classic');
    }
    const ch = monthlyChallenge('2027-01');
    expect(newLearning(startChallenge(ch, ch.choices[0]!.id, challengeLeague(ch)))).toBeUndefined();
  });

  it('is one word to take back: leagues made after it are Classic, the ones already made keep New', () => {
    const before = newLeague(5, 'post_draft', league, team), was = NEW_LEAGUE.system;
    try {
      NEW_LEAGUE.system = 'classic';
      const after = newLeague(5, 'post_draft', league, team);
      expect(newLearning(after)).toBeUndefined();
      expect('sandbox' in after.extra!).toBe(false);
      expect(madeOn(after)).toBe('classic');
      expect(newLearning(before)).toBeDefined();
    } finally { NEW_LEAGUE.system = was; }
  });

  it('differs from what was made before in nothing else', () => {
    const s = newLeague(5, 'post_draft', league, team), { sandbox: _s, madeOn: _m, ...extra } = s.extra!;
    expect({ ...s, extra }).toEqual(withNewDecides(startFranchise(5, 'post_draft', { leagueSpec: league, userTeamId: team, pastDrafts: 'held' })));
    expect(s.extra!['sandbox']).toEqual({ learning: { system: 'new' } });
  });
});

describe('League setup of a new league', () => {
  let page: ReturnType<typeof fakePage>, saved: FranchiseState, done: FranchiseState | null;
  beforeEach(() => { page = fakePage(); done = null; });
  afterEach(() => page.restore());
  const open = (s: FranchiseState): void => { saved = s; openLeagueSetup(s, { save: async (n) => { saved = n; }, onDone: (n) => { done = n; }, onLeave: () => {} }); };

  it('New is its standard: nothing is bent, and it goes to the draft without running the lab', async () => {
    const s = newLeague(5, 'pre_draft', league, team);
    expect(rulesSummary(setupChanges(s, sandboxOf(s)))).toBe('The standard rules. Nothing bent.');
    open(s);
    page.app.button('To the draft').click();
    await wait();
    expect(newLearning(done!)).toBeDefined();
    expect(draftOf(done!)).toBeTruthy();
    expect(labOf(done!)).toBeNull();
    expect(newLearning(saved)).toBeDefined();
  });

  it('Classic picked there is kept, by both ways on', async () => {
    for (const go of ['To the draft', 'Standard rules']) {
      open(newLeague(5, 'pre_draft', league, team));
      page.app.button('Open the rules').click();
      page.app.byClass('ui-tab').find((t) => t.textContent === 'Coaches')!.click();
      page.app.byClass('sb-learn')[0]!.button('Classic').click();
      page.app.button('Apply from season 1').click();
      await wait();
      expect(newLearning(saved)).toBeUndefined();
      expect(setupChanges(saved, sandboxOf(saved))).toEqual(['Classic learning']);
      page.app.button('‹').click();
      page.app.button(go).click();
      await wait();
      expect(newLearning(done!), go).toBeUndefined();
      expect(madeOn(done!)).toBe('new');
    }
  });

  it('the rules screen counts from New too', () => {
    const bar = (s: FranchiseState): string => { mountSandbox(page.app as unknown as HTMLElement, { onBack: () => {}, tab: 'coaches', state: () => s, save: () => {} }); return page.app.byClass('sb-applybar-txt')[0]!.textContent; };
    const s = newLeague(5, 'post_draft', league, team);
    expect(bar(s)).toBe('Nothing bent: the standard game');
    expect(bar(withLearningOf(s, {}))).toBe('1 change in effect');
    expect(bar(withLearningOf(s, { system: 'new', coaches: 1.5 }))).toBe('1 change in effect');
    expect([learningCount({ system: 'new' }), learningCount({}), learningCount({ coaches: 2 })]).toEqual([1, 0, 0]);
    expect(learningLines({ system: 'new', players: 2 }, 'new')).toEqual(['New learning: coaches 1.0, players 2.0']);
  });
});

describe('the record of a league that began on New', () => {
  const season = (year: number, learning?: LearningStamp[]) => ({ season: year, year, rules: {}, ...(learning ? { learning } : {}) });
  it('starting on New is no change; a slider moved, or going back to Classic, is', () => {
    const on: LearningStamp[] = [[1, 'new', 1, 1]];
    expect(stampLearning({ week: 0, champion: null }, newLeague(5, 'post_draft', league, team))).toMatchObject({ learning: on });
    expect(ruleChanges([season(2026, on), season(2027, on)])).toEqual([]);
    expect(rulesLog([season(2026, on), season(2027, on)])).toEqual([]);
    expect(ruleChanges([season(2026, [[1, 'new', 1.5, 1]]), season(2027)]).map((c) => [c.season, c.edits.map((e) => `${e.before} → ${e.after}`)])).toEqual([[2026, ['1.0 → 1.5']], [2027, ['New → Classic']]]);
    // Switched on during its first season: that is one.
    expect(ruleChanges([season(2026, [[4, 'new', 1, 1]])])).toHaveLength(1);
  });
});
