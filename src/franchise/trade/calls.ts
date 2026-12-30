/**
 * The phone: now and then another team calls with an offer for one of your men. A call is worked out from the seed,
 * the year and the week, never drawn as you look, so opening the page again or loading the file changes nothing. It is
 * an offer you could have got by shopping him (./shop.ts) that also makes sense for your side; when there isn't one
 * that week, nobody calls.
 */
import { pinsOf } from '../pins';
import type { FranchiseState, PlayerId, TeamId } from '../types';
import { playerAsset } from './assets';
import type { TradeContext } from './context';
import { evaluateTrade } from './evaluate';
import { hashUnit } from './noise';
import { offerFrom, type ShopOffer } from './shop';

export interface CallConfig {
  /** Chance that a team tries you in a given week. */
  weekly: number;
  /** Teams that pick up the phone that week before it goes quiet: each looks for one deal. */
  teams: number;
}

export const DEFAULT_CALL_CONFIG: CallConfig = { weekly: 0.35, teams: 3 };

export interface TradeCall { key: string; playerId: PlayerId; offer: ShopOffer }

/** Where the franchise keeps the last call answered (`extra`). No game, staff or offseason reads it. */
export const PHONE_KEY = 'phone';

const answeredOf = (state: FranchiseState): string | null => {
  const v = state.extra?.[PHONE_KEY] as { answered?: unknown } | undefined;
  return typeof v?.answered === 'string' ? v.answered : null;
};

/** A week's name on the phone. `week`: games already played this season. */
export const callKey = (year: number, week: number): string => `${year}.${week}`;

/** The week's call, or null: nobody rang, you've answered, or no deal is good for both. */
export function weekCall(ctx: TradeContext, me: TeamId, week: number, cfg: CallConfig = DEFAULT_CALL_CONFIG): TradeCall | null {
  const { state } = ctx, year = state.clock.year, key = callKey(year, week);
  if (answeredOf(state) === key || hashUnit(state.seed, 'trade-call', year, week) >= cfg.weekly) return null;
  const pinned = new Set(pinsOf(state, me).map((p) => p.id));
  const by = (label: string) => (a: string, b: string): number => hashUnit(state.seed, label, year, week, a) - hashUnit(state.seed, label, year, week, b);
  const teams = state.league.teams.map((t) => t.id).filter((id) => id !== me).sort(by('trade-caller')).slice(0, cfg.teams);
  const men = state.rosters[me]!.active.filter((id) => !pinned.has(id)).sort(by('trade-call-man'));
  for (const them of teams) for (const id of men) {
    const { offer } = offerFrom(ctx, me, them, [playerAsset(id)]);
    // They want him to play, not to fill a bench, and your own staff would take it.
    if (!offer || offer.verdict.incoming[0]?.valuation.kind !== 'player' || offer.verdict.incoming[0].valuation.role !== 'starter') continue;
    if (evaluateTrade(ctx, { teamId: me, otherTeamId: them, gives: [playerAsset(id)], gets: offer.gives }).accept) return { key, playerId: id, offer };
  }
  return null;
}

/** The franchise with this week's call answered: it doesn't ring again. */
export const answerCall = (state: FranchiseState, key: string): FranchiseState => ({ ...state, extra: { ...state.extra, [PHONE_KEY]: { answered: key } } });
