/**
 * Trade assets (players and draft picks) and who owns a pick.
 *
 * A pick is named by the draft year, the round and the team it originally belonged to; it belongs to that team until
 * a trade moves it. Moves are kept in the franchise's `extra.trade.pickOwners` (only traded picks are listed), so a
 * save without trades has nothing extra in it.
 */
import { PHASES } from '../config';
import { whereIs } from '../roster';
import type { FranchiseState, PlayerId, TeamId } from '../types';
import type { TradeConfig } from './config';

export interface PickRef {
  /** The draft it is in: the draft held in the `draft` phase of this year. */
  year: number;
  round: number;
  originalTeamId: TeamId;
}

export type Asset = { kind: 'player'; playerId: PlayerId } | ({ kind: 'pick' } & PickRef);

export const playerAsset = (playerId: PlayerId): Asset => ({ kind: 'player', playerId });
export const pickAsset = (year: number, round: number, originalTeamId: TeamId): Asset => ({ kind: 'pick', year, round, originalTeamId });

export const pickId = (p: PickRef): string => `${p.year}-r${p.round}-${p.originalTeamId}`;
export const assetKey = (a: Asset): string => (a.kind === 'player' ? `player:${a.playerId}` : `pick:${pickId(a)}`);

/** The trade part of the franchise's `extra`. Later trade PRs add fields here. */
export interface TradeLedger {
  /** Traded picks only: pick id → the team that owns it now. */
  pickOwners: Record<string, TeamId>;
  /** What the person paid for what he got in trades (./terms.ts), by asset key. */
  paid?: Record<string, Paid>;
}

/** One thing the person traded for: what the other team counted his side as, and the man's games when he came. */
export interface Paid { value: number; games: number }

export const emptyLedger = (): TradeLedger => ({ pickOwners: {} });

/** The franchise's trade ledger (an empty one if it has none yet). */
export function ledgerOf(state: FranchiseState): TradeLedger {
  const raw = state.extra?.['trade'] as Partial<TradeLedger> | undefined;
  return { ...emptyLedger(), ...(raw ?? {}) };
}

/** Who owns a pick now. */
export const pickOwner = (state: FranchiseState, p: PickRef): TeamId => ledgerOf(state).pickOwners[pickId(p)] ?? p.originalTeamId;

/** The next draft to be held: this year's until its draft phase is over, then next year's. */
export function nextDraftYear(state: FranchiseState): number {
  return PHASES.indexOf(state.clock.phase) <= PHASES.indexOf('draft') ? state.clock.year : state.clock.year + 1;
}

/** Draft years whose picks may be traded now. */
export function tradeableYears(state: FranchiseState, cfg: TradeConfig): number[] {
  const first = nextDraftYear(state);
  return Array.from({ length: cfg.picks.futureYears + 1 }, (_, i) => first + i);
}

/** Every pick a team owns in the tradeable drafts, soonest and earliest round first. */
export function picksOwnedBy(state: FranchiseState, teamId: TeamId, cfg: TradeConfig): PickRef[] {
  const out: PickRef[] = [];
  for (const year of tradeableYears(state, cfg)) for (let round = 1; round <= cfg.picks.rounds; round++)
    for (const t of state.league.teams) {
      const p = { year, round, originalTeamId: t.id };
      if (pickOwner(state, p) === teamId) out.push(p);
    }
  return out;
}

/** Which team holds an asset now (`null`: a free agent or a pick outside the tradeable drafts). */
export function holderOf(state: FranchiseState, a: Asset, cfg: TradeConfig): TeamId | null {
  if (a.kind === 'pick') {
    if (!tradeableYears(state, cfg).includes(a.year) || a.round < 1 || a.round > cfg.picks.rounds) return null;
    if (!state.rosters[a.originalTeamId]) return null;
    return pickOwner(state, a);
  }
  return whereIs(state, a.playerId)?.teamId ?? null;
}
