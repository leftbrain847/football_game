/**
 * The person's word on the coming summer (pure): what he said about the men whose deals end, kept in the file beside the
 * draft room's picks (`extra.seasonSummer`, a `YEAR_KEYS` key, so the season being played never reads it) and handed to
 * the offseason with them (`YearJob.summer`). Nothing said: the offseason is the league's own, bit for bit.
 *
 * Once the season is over, `dealsRoomOf` says what each of those men really answers: the offseason run as far as its
 * deals, the same aging, retirements, market and prices it will use when it runs on.
 */
import type { FranchiseState, PlayerId } from '../../franchise/types';
import type { SummerCalls } from '../cap';
import { DEFAULT_LEAGUE_SIM_CONFIG, type LeagueSimConfig } from '../config';
import { resumeYear } from '../runner';
import { checkpointIn, SEASON_SUMMER_KEY, yearWorld } from '../store/rewind';
import { dealsOpening, type DealsRoom } from '../world';
import { seasonDraftOf, seasonOver } from './draft';

export type { DealCall, SummerCalls } from '../cap';

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** What he has said about the summer after season `year` (null: nothing). */
export function summerOf(state: FranchiseState, year: number): SummerCalls | null {
  const v = state.extra?.[SEASON_SUMMER_KEY];
  return isObj(v) && v['year'] === year && v['team'] === state.userTeamId && isObj(v['deals']) ? (v as unknown as SummerCalls) : null;
}

/** The franchise with his word on the summer kept (null: none). */
export function withSummer(state: FranchiseState, s: SummerCalls | null): FranchiseState {
  const extra = { ...state.extra };
  if (s) extra[SEASON_SUMMER_KEY] = s; else delete extra[SEASON_SUMMER_KEY];
  return { ...state, extra };
}

/** His word on one man whose deal ends (null: back to his staff). The last word taken back leaves the file as it was. */
export function withDealCall(state: FranchiseState, id: PlayerId, call: SummerCalls['deals'][string] | null): FranchiseState {
  const year = state.clock.year, team = state.userTeamId;
  if (!team) return state;
  const had = summerOf(state, year) ?? { year, team, deals: {} }, { [id]: _was, ...others } = had.deals;
  const next: SummerCalls = { ...had, deals: call ? { ...others, [id]: call } : others };
  const { year: _y, team: _t, deals, ...rest } = next;
  return withSummer(state, Object.keys(deals).length || Object.keys(rest).length ? next : null);
}

/** The deals are settled as the draft opens: with a pick made, his word on them is in. */
export const dealsSettled = (state: FranchiseState): boolean => (seasonDraftOf(state, state.clock.year)?.picks.length ?? 0) > 0;

/** Each of his men whose deal ends, and what he answers, once the season is over. Throws before that. */
export const dealsRoomOf = (state: FranchiseState, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG): DealsRoom => dealsRoomFor(state, cfg)(summerOf(state, state.clock.year));

/** `dealsRoomOf` for a screen that asks again after every word: the summer is run up to its deals once (a second or two on a phone), and each answer after that is quick. */
export function dealsRoomFor(state: FranchiseState, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG): (summer: SummerCalls | null) => DealsRoom {
  const cp = checkpointIn(state), year = seasonOver(state), team = state.userTeamId;
  if (!cp || year === null || !team) throw new Error('the season isn’t over yet');
  const j = resumeYear(yearWorld(state), cfg, cp.season), room = dealsOpening(j.start, j.season, j.ruled, j.cfg, team);
  return (summer) => room(summer ?? { deals: {} });
}
