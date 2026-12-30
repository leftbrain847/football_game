import { describe, expect, it } from 'vitest';
import { DEFAULT_TRADE_CONFIG, DEFAULT_TRADE_MODELS, evaluateTrade, pickAsset, playerAsset, playerValueTo, tradeContext } from '../../src/franchise/trade';
import { boardsFor, draftOf, startDraft } from '../../src/franchise/draft';
import { withSchemes } from '../../src/franchise/draft/draft';
import type { FranchiseState } from '../../src/franchise/types';
import { calledSchemes, schemeWords, withCalledSchemes } from '../../src/league/called_scheme';
import { DEFAULT_LEAGUE_SIM_CONFIG } from '../../src/league/config';
import { newSeason, type LeagueSeason } from '../../src/league/season';
import { withCheckpoint } from '../../src/league/store/rewind';
import { atSeasonClock, sheetTradeModels, tradeDeadline } from '../../src/league/trade_rules';
import { smallFranchise } from './fixtures';

const base: FranchiseState = (() => { const f = smallFranchise(); return { ...f, userTeamId: f.league.teams[0]!.id }; })();
/** The file after `week` weeks of its season. */
const after = (week: number, over: Partial<LeagueSeason> = {}): FranchiseState =>
  withCheckpoint(base, { kind: 'year-checkpoint', v: 1, year: base.clock.year, week, season: { ...newSeason(base), week, ...over }, check: 0 });
const D = DEFAULT_TRADE_CONFIG.window.deadlineWeek, WEEKS = DEFAULT_LEAGUE_SIM_CONFIG.calendar.regularSeasonWeeks;

describe('the trade deadline', () => {
  it('comes: open through its week, shut from the next one, shut in the playoffs, open once the season is over', () => {
    expect(tradeDeadline(base)).toEqual({ open: true, text: `Trade deadline: the end of week ${D}.` });
    expect(tradeDeadline(after(3))).toEqual({ open: true, text: `Trade deadline: the end of week ${D}. This is week 4.` });
    expect(tradeDeadline(after(D - 1))).toEqual({ open: true, text: `Trade deadline: the end of week ${D}. That is this week.` });
    expect(tradeDeadline(after(D)).open).toBe(false);
    expect(tradeDeadline(after(WEEKS))).toEqual({ open: false, text: 'Trades are closed during the playoffs. They reopen after the season.' });
    expect(tradeDeadline(after(WEEKS, { champion: base.league.teams[1]!.id })).open).toBe(true);
  });

  it('the other team refuses past it, whatever you offer, and picks are the same picks all season', () => {
    const [me, them] = [base.league.teams[0]!.id, base.league.teams[1]!.id];
    const sides = { teamId: them, otherTeamId: me, gives: [playerAsset(base.rosters[them]!.active.at(-1)!)], gets: [pickAsset(base.clock.year, 1, me)] };
    const verdict = (s: FranchiseState) => evaluateTrade(tradeContext(atSeasonClock(s)), sides);
    expect(verdict(after(D - 1)).accept).toBe(true);
    expect(verdict(after(D - 1)).valueIn).toBe(evaluateTrade(tradeContext(base), sides).valueIn);
    expect(verdict(after(D)).blockers.map((b) => b.code)).toEqual(['window_closed']);
  });

  it('last season’s checkpoint says nothing about this one', () => {
    const cp = after(D + 2);
    expect(tradeDeadline({ ...cp, clock: { ...cp.clock, year: cp.clock.year + 1 } }).open).toBe(true);
  });
});

describe('the style a team trades by', () => {
  const ids = base.league.teams.map((t) => t.id);
  const records = (runs: Record<string, number>, n = 400): LeagueSeason['records'] => {
    const r = newSeason(base).records;
    return Object.fromEntries(ids.map((id) => [id, { ...r[id]!, run: Math.round((n * (runs[id] ?? 45)) / 100), pass: Math.round((n * (100 - (runs[id] ?? 45))) / 100) }]));
  };

  it('is what it calls against the league, this season’s once there is enough of it, else last season’s', () => {
    const now = calledSchemes(records({ [ids[1]!]: 60, [ids[2]!]: 30 }), null);
    expect([ids[1]!, ids[2]!, ids[3]!].map((t) => now[t]!.scheme)).toEqual(['power', 'spread', 'balanced']);
    const last = { records: Object.fromEntries(ids.map((id) => [id, [0, 0, 0, 0, 0, id === ids[3] ? 58 : 45] as [number, number, number, number, number, number]])) };
    const early = calledSchemes(records({ [ids[1]!]: 60 }, 50), last);
    expect(early[ids[1]!]!.scheme).toBe('balanced');
    expect(early[ids[3]!]).toMatchObject({ scheme: 'power', season: 'last' });
    expect(calledSchemes(null, null)).toEqual({});
    // Every game of a team's played by the person: no calls, so no style, and the league's share is the others'.
    const none = calledSchemes(null, { records: { ...last.records, [ids[0]!]: [0, 0, 0, 0, 0, 0], [ids[3]!]: [0, 0, 0, 0, 0, 45] } });
    expect(none[ids[0]!]).toBeUndefined();
    expect(none[ids[1]!]).toMatchObject({ scheme: 'balanced', league: 45 });
  });

  it('says the numbers it was counted from', () => {
    expect(schemeWords({ scheme: 'power', run: 51.6, league: 44.2, season: 'this' }, 'running back', true)).toBe('They ran on 52% of their plays this season (the league: 44%), so a running back is worth more to them.');
    expect(schemeWords({ scheme: 'spread', run: 36, league: 44, season: 'last' }, 'offensive guard', false)).toBe('They threw on 64% of their plays last season (the league: 56%), so an offensive guard is worth less to them.');
  });

  it('moves the price on your trade sheet, and a league with no games yet has no style to claim', () => {
    const s = after(6, { records: records({ [ids[1]!]: 60, [ids[2]!]: 30 }) });
    const back = Object.values(s.players).find((p) => p.position === 'RB' && s.rosters[ids[4]!]!.active.includes(p.id))!;
    const codes = (state: FranchiseState, team: string): string[] => playerValueTo(tradeContext(state, DEFAULT_TRADE_CONFIG, sheetTradeModels(state)), team, back.id).reasons.map((r) => r.code);
    expect(codes(s, ids[1]!)).toContain('scheme_fit');
    expect(codes(s, ids[2]!)).toContain('scheme_misfit');
    for (const t of ids) expect(codes(base, t).some((c) => c.startsWith('scheme'))).toBe(false);
  });

  it('is off for the other teams’ own trades and boards; a board given styles prices by them', () => {
    expect(DEFAULT_LEAGUE_SIM_CONFIG.trades.calledSchemes ?? false).toBe(false);
    const started = startDraft(base, 'rookie'), t = draftOf(started)!.order[0]!;
    const priced = (scheme: string): number => { const s = withSchemes(started, { [t]: scheme }); return boardsFor(s, draftOf(s)!).teams[t]!.byPos.RB[0]!.value; };
    expect(priced('power') / priced('balanced')).toBeCloseTo(DEFAULT_TRADE_CONFIG.schemes['power']!.positionMultiplier.RB!, 6);
    expect(withCalledSchemes(DEFAULT_TRADE_MODELS, {}).fit.schemeOf(base, t, DEFAULT_TRADE_CONFIG)).toBe('balanced');
  });
});
