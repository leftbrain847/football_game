/**
 * The person's trades, as the league stands today: every team's prices (its film and its style as it calls it, ./trade_rules.ts),
 * with what this season says about them: who is hurt, how much of the year is left, where each team will really pick,
 * and how many games a man has played. Pure; the rules are src/franchise/trade/terms.ts.
 */
import { DEFAULT_DEAL_RULES, DEFAULT_TRADE_CONFIG, tradeContext, weekCall, type DealRules, type DealTerms, type TradeCall, type TradeContext } from '../franchise/trade';
import type { FranchiseState, TeamId } from '../franchise/types';
import { DEFAULT_INJURY_CONFIG } from './config';
import { seasonDraftOf } from './myseason';
import { hurtNow } from './myseason/hurt';
import { leagueOf } from './saved';
import { rankTeams } from './season';
import { checkpointIn } from './store/rewind';
import { transactionsOf } from './transactions';
import { atSeasonClock, sheetTradeModels } from './trade_rules';

/** Everything known about a deal `user` might make now. */
export function dealTerms(state: FranchiseState, user: TeamId, rules: DealRules = DEFAULT_DEAL_RULES): DealTerms {
  const year = state.clock.year, cp = checkpointIn(state), season = cp && cp.year === year ? cp.season : null, careers = leagueOf(state)?.careers ?? {};
  // Who is out as every other screen says it; once the season is over, only what the summer won't have healed.
  const hurt = Object.fromEntries([...hurtNow(state)].map(([id, h]) => [id, h.weeks]));
  if (season?.champion) for (const i of season.injuries) { const left = i.left - DEFAULT_INJURY_CONFIG.offseasonWeeks; if (left > 0) hurt[i.id] = left; else delete hurt[i.id]; }
  // Games on the field: the ones a man only kicked in weren't on record when these prices were settled, so they prove nothing here yet.
  const onField = (x: { gp: number; kicked?: number } | undefined): number => (x ? x.gp - (x.kicked ?? 0) : 0);
  const games = (id: string): number => onField(season?.players[id]), ledger = leagueOf(state)?.ledger;
  const signed = new Set((ledger ? transactionsOf(ledger, year) : []).filter((t) => t.kind === 'sign' && t.team === user && games(t.player) < rules.provenGames).map((t) => t.player));
  // Drafted in the summers the league still has on record (a league's founding players aren't: nobody passed on them).
  const drafted = new Map((ledger?.tx ?? []).flatMap((t) => transactionsOf(ledger!, t.year)).flatMap((t): [string, number][] => {
    const d = t.kind === 'draft' && t.team === user ? state.players[t.player]?.draft : null;
    return d && onField(careers[t.player]) + games(t.player) < rules.provenGames ? [[t.player, d.pick]] : [];
  }));
  const total = season ? season.schedule.games.length : 0, share = season && total ? Math.min(1, season.games.length / total) : 0;
  return {
    user, rules, hurt, signed, drafted,
    seasonLeft: season?.champion ? 0 : 1 - share,
    games: (id) => onField(careers[id]) + games(id),
    draftOpen: (seasonDraftOf(state, year)?.picks.length ?? 0) > 0,
    ...(season && share > 0 ? { draftSlot: slotsSoFar(state, season, share) } : {}),
  };
}

/** Where each team picks next (1 = first): the guess from its ratings, giving way to its record as games are played. */
function slotsSoFar(state: FranchiseState, season: NonNullable<ReturnType<typeof checkpointIn>>['season'], share: number): Record<TeamId, number> {
  const guess = tradeContext(state).draftSlot, worst = [...rankTeams(state, season, state.league.teams.map((t) => t.id))].reverse();
  if (season.champion) { worst.splice(worst.indexOf(season.champion), 1); worst.push(season.champion); }
  return Object.fromEntries(worst.map((id, i) => [id, guess[id]! * (1 - share) + (i + 1) * share]));
}

/** The trade context for the person's deals: the league's own prices, with `dealTerms`. */
export const dealContext = (state: FranchiseState, user: TeamId): TradeContext =>
  tradeContext(atSeasonClock(state), DEFAULT_TRADE_CONFIG, sheetTradeModels(state), { terms: dealTerms(state, user) });

/** Games of this season already played, as the phone counts weeks. */
export function weekNow(state: FranchiseState): number {
  const cp = checkpointIn(state);
  if (!cp || cp.year !== state.clock.year) return 0;
  return cp.season.champion ? 99 : cp.season.week;
}

/** This week's call for the person's team (src/franchise/trade/calls.ts), or null. */
export const callNow = (state: FranchiseState, user: TeamId, ctx: TradeContext = dealContext(state, user)): TradeCall | null => weekCall(ctx, user, weekNow(state));
