/** "Who decides" through a run of seasons: where it stops, what an answer does, and what a run that doesn't stop does with the questions. */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { toggleFollow, type FranchiseState } from '../../src/franchise';
import { decidesIn, NEW_FRANCHISE_WHO, STAFF_DECIDES, withDecides, withNewDecides, type SummerMove, type Who, type Area } from '../../src/league/decide';
import { summerForRun, summerNext, summerOf, summerReady, withDealCall, withSummer, wordOf, withAutoDraft, withDeals, withStep, withSummerDone, type SummerNext } from '../../src/league/myseason';
import { leagueOf } from '../../src/league';
import { transactionsOf } from '../../src/league/transactions';
import { openPool } from '../../src/client/league/pool';
import { simSeasons, type SimOptions, type SimResult } from '../../src/client/league/sim';
import { openSeason } from '../../src/client/franchise/season';
import type { SimHost, SimJob } from '../../src/client/league/job';
import { fakePage } from './fake_dom';
import { mine, standIn, TINY } from './sim_fixtures';

async function run(state: FranchiseState, seasons: number, o: SimOptions = {}): Promise<{ state: FranchiseState; r: SimResult }> {
  let cur = state;
  const r = await simSeasons(state, seasons, () => {}, async (f) => { cur = f; }, { config: TINY, workers: 0, onWeek: async (f) => { cur = f; }, ...o }).done;
  return { state: cur, r };
}
const stop = (s: FranchiseState, summers = false): SimOptions => ({ stop: { year: s.clock.year, team: s.userTeamId!, draft: true, ...(summers ? { summers: true } : {}) } });
const set = (s: FranchiseState, who: Partial<Record<Area, Who>>): FranchiseState => withDecides(s, { team: s.userTeamId!, who: { ...STAFF_DECIDES, ...who }, simming: 'stop' });
/** Answer the summer to its end: yes to his staff (`say` changes a step's answer). */
function answer(state: FranchiseState, say: (n: SummerNext, yes: SummerMove[]) => SummerMove[] = (_n, yes) => yes): { state: FranchiseState; steps: string[] } {
  const steps: string[] = [];
  for (let s = state, guard = 0; guard < 12; guard++) {
    const n = summerNext(s, TINY);
    if (!n) return { state: withSummerDone(s), steps };
    steps.push(n.step === 'ask' ? n.ask.step : n.step);
    s = n.step === 'deals' ? withDeals(s, n.room, new Set(n.room.rows.filter((r) => r.staff === 'wants').map((r) => r.player))) : n.step === 'draft' ? withAutoDraft(s) : withStep(s, n.ask.step, say(n, n.ask.ideas));
  }
  throw new Error('still asking');
}
/** The file without the settings, to hold two runs side by side. */
const bare = (s: FranchiseState): string => { const { decides: _d, ...extra } = s.extra!; return JSON.stringify({ ...s, extra }); };

describe('who decides, season by season', () => {
  let over: FranchiseState, plain: string;
  beforeAll(async () => {
    const x = await run(withNewDecides(mine()), 1, stop(mine()));
    expect(x.r.paused).toBe('summer');
    over = x.state;
    plain = bare((await run(withDecides(over, { ...decidesIn(over)!, who: { ...STAFF_DECIDES } }), 1)).state);
  }, 300_000);

  it('a new franchise asks about re-signing, cuts and trades; a file from before the settings asks nothing', async () => {
    expect(decidesIn(over)!.who).toEqual(NEW_FRANCHISE_WHO);
    expect([NEW_FRANCHISE_WHO.resign, NEW_FRANCHISE_WHO.cut, NEW_FRANCHISE_WHO.trade]).toEqual(['ask', 'ask', 'ask']);
    expect([NEW_FRANCHISE_WHO.sign, NEW_FRANCHISE_WHO.draft, NEW_FRANCHISE_WHO.depth]).toEqual(['staff', 'staff', 'staff']);
    expect(decidesIn(mine())).toBeNull();
    expect(summerReady(mine()).waits).toBe(false);
    const old = await run(mine(), 1, stop(mine()));
    expect(old.r.paused).toBe('draft');
  }, 300_000);

  it('yes to everything is the summer his staff would have had; the settings stay, the answers go with the year', async () => {
    const { state, steps } = answer(set(over, { resign: 'ask', sign: 'ask', cut: 'ask', trade: 'ask' }));
    expect(steps.slice(0, 2)).toEqual(['deals', 'draft']);
    expect(steps).toContain('sign');
    const here = await run(state, 1, stop(state)), there = await run(state, 1, { ...stop(state), workers: 2, pool: (n) => openPool(n, standIn([])) });
    expect(here.r).toMatchObject({ seasons: 1, stopped: false });
    expect(bare(here.state) === plain).toBe(true);
    expect(JSON.stringify(there.state) === JSON.stringify(here.state)).toBe(true);
    expect(decidesIn(here.state)!.who.sign).toBe('ask');
    expect(summerOf(here.state, over.clock.year)).toBeNull();
  }, 300_000);

  it('Me and no to everything: nobody is signed for him', async () => {
    const asked = set(over, { resign: 'me', sign: 'me', cut: 'me', trade: 'me' }), was = asked.rosters[asked.userTeamId!]!.active;
    let s = asked;
    for (let n = summerNext(s, TINY); n; n = summerNext(s, TINY)) s = n.step === 'deals' ? withDeals(s, n.room, new Set()) : n.step === 'draft' ? withAutoDraft(s) : withStep(s, n.ask.step, []);
    const after = (await run(withSummerDone(s), 1, stop(s))).state, team = s.userTeamId!;
    for (const id of after.rosters[team]!.active) expect(was.includes(id) || after.players[id]!.draft?.teamId === team).toBe(true);
    // Nobody re-signed, cut, or traded either: every move of his team's is a retirement, a deal that ran out, or his own pick.
    const kinds = new Set(transactionsOf(leagueOf(after)!.ledger!, after.clock.year).filter((m) => m.week === 0 && (m.team === team || m.from === team)).map((m) => m.kind));
    for (const k of ['resign', 'sign', 'release', 'trade'] as const) expect(kinds.has(k), k).toBe(false);
  }, 300_000);

  it('several seasons in one go: stops at every summer, or his staff answers and it goes straight through', async () => {
    const first = answer(over).state, next = await run(first, 3, stop(first, true));
    expect(next.r).toMatchObject({ seasons: 1, paused: 'summer' });
    expect(next.state.clock.year).toBe(over.clock.year + 1);
    // No stop: what he hasn't answered is his staff's, exactly as if he had never been asked.
    const through = await run(over, 2);
    expect(through.r).toMatchObject({ seasons: 2, stopped: false });
    expect(decidesIn(through.state)!.who).toEqual(NEW_FRANCHISE_WHO);
    expect(bare((await run(over, 1)).state) === plain).toBe(true);
  }, 300_000);

  it('a summer half answered: a run that doesn’t stop keeps his word and leaves the rest to his staff', async () => {
    const n = summerNext(over, TINY)!;
    if (n.step !== 'deals') throw new Error(n.step);
    const kept = n.room.rows.find((r) => r.ends === 'signed')!.player, half = withDeals(over, n.room, new Set([kept]));
    const after = (await run(half, 1)).state, team = over.userTeamId!;
    const others = n.room.rows.filter((r) => r.ends === 'signed' && r.player !== kept);
    expect(others.length).toBeGreaterThan(0);
    expect(after.players[kept]!.contract!.startYear).toBe(n.room.year);
    // Let go, he can only come back as a free agent, never on the deal he was offered.
    const resigned = transactionsOf(leagueOf(after)!.ledger!, n.room.year).filter((m) => m.kind === 'resign' && m.team === team).map((m) => m.player);
    expect(resigned).toEqual([kept]);
    expect(after.rosters[team]!.active.length).toBeGreaterThan(40);
  }, 300_000);

  it('an answer is good only for what it was given on', () => {
    const all = set(over, { resign: 'ask', sign: 'ask', cut: 'ask', trade: 'ask' }), full = answer(all).state;
    expect(summerReady(full)).toEqual({ waits: true, done: true });
    // Everything on Staff now: only his word on the deals is left, and nothing holds the staff back.
    const staff = summerForRun(set(full, {}))!;
    expect(staff.who).toBeUndefined();
    expect(staff.said).toBeUndefined();
    // A setting, or his word on a deal, changed: the steps after the draft are asked again; the deals stand.
    for (const s of [set(full, { resign: 'ask', sign: 'me', cut: 'ask', trade: 'ask' }), withDealCall(full, Object.keys(wordOf(full).deals)[0]!, 'go')]) {
      expect(summerReady(s).done).toBe(false);
      expect(wordOf(s).said).toBeUndefined();
      expect(wordOf(s).dealt).toBeDefined();
    }
    // A man gone since: the deals are asked again too.
    const team = full.userTeamId!, r = full.rosters[team]!, less = { ...full, rosters: { ...full.rosters, [team]: { ...r, active: r.active.slice(1) } } };
    expect(wordOf(less).dealt).toBeUndefined();
    expect(summerNext(less, TINY)!.step).toBe('deals');
    // Left to his staff now, a man who joined since isn't one of "everyone else goes".
    expect(summerForRun(full)!.rest).toBe('go');
    expect(summerForRun(less)!.rest).toBeUndefined();
    expect(summerForRun(set(less, {}))!.rest).toBeUndefined();
    // Nothing but a follow: it all stands. The draft on Me: what his staff drafted isn't his.
    expect(summerReady(toggleFollow(full, r.active[0]!)).done).toBe(true);
    expect(wordOf(set(full, { resign: 'ask', draft: 'me' })).autoDraft).toBeUndefined();
  });

  it('an earlier step answered again asks the later ones again', () => {
    const full = answer(set(over, { sign: 'ask', cut: 'ask', trade: 'ask' })).state;
    const again = withStep(full, 'sign', []);
    expect(Object.keys(wordOf(again).said!)).not.toContain('trade');
    expect(wordOf(again).done).toBeUndefined();
  });

  it('a file with nonsense for an answer is a file with none', async () => {
    const s = answer(set(over, { sign: 'ask', cut: 'ask', trade: 'ask' })).state, word = summerOf(s, s.clock.year)!;
    const bad = withSummer(s, { ...word, said: { roster: { moves: 5 }, sign: { moves: [{ kind: 'sign' }, null] }, trade: { moves: [{ kind: 'trade' }] } } } as never);
    expect(wordOf(bad).said).toEqual({ roster: { moves: [] }, sign: { moves: [] }, trade: { moves: [] } });
    expect((await run(bad, 1)).r).toMatchObject({ seasons: 1, stopped: false });
  }, 300_000);

  it('one summer left to the staff in a run of several: that one goes by, the next one stops', async () => {
    const r = await run(over, 3, { stop: { year: over.clock.year, team: over.userTeamId!, draft: true, summers: true, staffYear: over.clock.year } });
    expect(r.r).toMatchObject({ seasons: 1, paused: 'summer' });
  }, 300_000);

  it('the Team page: finish plays the seasons the run had left; the staff’s summer skips only this one', () => {
    const page = fakePage();
    try {
      const press = (state: FranchiseState, left: number, text: string): unknown[] => {
        const start = vi.fn(() => true), F = { bar: () => document.createElement('div'), top: () => [], sim: () => document.createElement('div'), middle: () => [], bottom: () => [] };
        const sim = { start, left: () => left, busy: () => false, on: () => () => {} } as unknown as SimJob;
        openSeason({ state: () => state, save: async () => {}, sim, host: { world: 'w' } as SimHost, frame: F });
        page.app.button(text).click();
        return (start.mock.calls[0] as unknown[]).slice(1);
      };
      const full = answer(over).state, at = { year: over.clock.year, team: over.userTeamId! };
      expect(press(full, 10, 'Finish the offseason')).toEqual([10, { ...at, draft: true, summers: true }]);
      expect(press(full, 0, 'Finish the offseason')).toEqual([1, { ...at, draft: true }]);
      expect(press(over, 10, 'Let my staff do the rest')).toEqual([10, { ...at, draft: true, summers: true, staffYear: at.year }]);
      expect(press(over, 0, 'Let my staff do the rest')).toEqual([1, at]);
      expect(press(set(over, {}), 10, 'Auto-draft for me')).toEqual([10]);
      expect(press(set(over, {}), 0, 'Auto-draft for me')).toEqual([1, at]);
    } finally { page.restore(); }
  });
});
