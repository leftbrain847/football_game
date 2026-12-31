/** What the season says about the person's trades (src/league/deals.ts): who is hurt, how much is left, where teams pick. */
import { describe, expect, it } from 'vitest';
import { answerCall, generateFranchise, shopHim, type FranchiseState } from '../../src/franchise';
import { callNow, dealContext, DEFAULT_INJURY_CONFIG, DEFAULT_LEAGUE_SIM_CONFIG, dealTerms, franchiseOf, newSeason, weekNow, worldOf, type LeagueSeason } from '../../src/league';
import { withContracts } from '../../src/franchise/contracts';
import { emptyLedger, withMoves } from '../../src/league/transactions';
import { CHECKPOINT_KEY, gameCheckOf, yearWorld } from '../../src/league/store/rewind';

const S = withContracts(generateFranchise(2031)), me = S.league.teams[3]!.id, base = newSeason(S, DEFAULT_LEAGUE_SIM_CONFIG);
const at = (over: Partial<LeagueSeason>, s: FranchiseState = S): FranchiseState => {
  const season = { ...base, ...over };
  return { ...s, extra: { ...s.extra, [CHECKPOINT_KEY]: { kind: 'year-checkpoint', v: 1, year: s.clock.year, week: season.week, season, check: 0 } } };
};
const man = S.rosters[me]!.active[0]!, other = S.rosters[me]!.active[1]!;
const hurt = (id: string, wk: number, left: number) => ({ id, team: me, vs: 'x', tier: 'weeks' as never, kind: 'ankle', weeks: 4, y: S.clock.year, wk, left, missed: 0 });
/** Half the schedule played. */
const half = base.schedule.games.slice(0, Math.floor(base.schedule.games.length / 2)) as never;

describe('dealTerms', () => {
  it('before kickoff: a whole season to go, nobody hurt, picks guessed from ratings', () => {
    const t = dealTerms(S, me);
    expect(t).toMatchObject({ user: me, seasonLeft: 1, hurt: {}, draftOpen: false });
    expect(t.draftSlot).toBeUndefined();
    expect(weekNow(S)).toBe(0);
  });

  it('in season: the season’s own injuries (the healed ones gone), its games, and half the year left', () => {
    const t = dealTerms(at({ week: 9, games: half, injuries: [hurt(man, 3, 5), hurt(other, 2, 3), hurt(other, 2, 0)], players: { [man]: { team: me, gp: 8, line: {} } } }), me);
    expect(t.hurt).toEqual({ [man]: 5 });
    expect(t.games(man)).toBe(8);
    expect(t.games(other)).toBe(0);
    expect(t.seasonLeft).toBeCloseTo(0.5, 1);
  });

  it('once the season is over only what the summer won’t heal counts', () => {
    const over = at({ week: 18, champion: S.league.teams[8]!.id, injuries: [hurt(man, 17, 9), hurt(other, 17, DEFAULT_INJURY_CONFIG.offseasonWeeks + 4)] });
    expect(dealTerms(over, me).hurt).toEqual({ [other]: 4 });
  });

  it('a team’s record moves where it picks; once the season is over it decides it, the champion last', () => {
    const ids = S.league.teams.map((t) => t.id), bad = ids[5]!, champ = ids[8]!;
    const records = Object.fromEntries(ids.map((id) => [id, { ...base.records[id]!, w: id === bad ? 0 : 9, l: id === bad ? 17 : 8 }]));
    const over = dealTerms(at({ week: 18, games: base.schedule.games as never, records, champion: champ }), me);
    expect(over.seasonLeft).toBe(0);
    expect(over.draftSlot![bad]).toBe(1);
    expect(over.draftSlot![champ]).toBe(ids.length);
    const mid = dealTerms(at({ week: 9, games: half, records }), me);
    expect(mid.draftSlot![bad]).toBeLessThanOrEqual((ids.length + 1) / 2 + 1);
  });

  it('a man your team drafted is remembered at his pick until he has played; a founding player isn’t', () => {
    const w = worldOf(S), year = S.clock.year, s0 = { ...S, players: { ...S.players, [man]: { ...S.players[man]!, draft: { year: year - 1, round: 4, pick: 111, teamId: me } } } };
    const s = franchiseOf({ ...w, franchise: s0, ledger: withMoves(w.ledger ?? emptyLedger(), year, [{ year, week: 0, kind: 'draft', player: man, team: me, from: null }], 3) }, me);
    expect([...dealTerms(s, me).drafted]).toEqual([[man, 111]]);
    expect(dealTerms(s0, me).drafted.size).toBe(0);
    expect(dealTerms(at({ week: 14, players: { [man]: { team: me, gp: 12, line: {} } } }, s), me).drafted.size).toBe(0);
  });

  it('a free agent signed this year is remembered as one until he has played', () => {
    const w = worldOf(S), year = S.clock.year;
    const signed = franchiseOf({ ...w, ledger: withMoves(w.ledger ?? emptyLedger(), year, [{ year, week: 0, kind: 'sign', player: man, team: me, from: null, apy: 900, years: 1 }], 3) }, me);
    expect(dealTerms(signed, me).signed.has(man)).toBe(true);
    expect(dealTerms(at({ week: 14, players: { [man]: { team: me, gp: 12, line: {} } } }, signed), me).signed.has(man)).toBe(false);
  });
});

it('past the real deadline nobody offers and nobody calls; before it they do', () => {
  const offers = (week: number): number => shopHim(dealContext(at({ week }), me), me, man).filter((a) => a.offer).length;
  expect(offers(8)).toBeGreaterThan(0);
  expect(offers(9)).toBe(0);
  const rings = (week: number): boolean => { const s = at({ week }); return !!callNow(s, me); };
  expect([1, 2, 3, 4, 5, 6, 7, 8].some(rings)).toBe(true);
  expect([9, 10, 11, 12, 13, 14, 15, 16].some(rings)).toBe(false);
});

it('answering the phone changes nothing a game reads', () => {
  expect(gameCheckOf(yearWorld(answerCall(S, '2031.4')))).toBe(gameCheckOf(yearWorld(S)));
});
