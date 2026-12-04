/**
 * The user's watchlist of prospects: players to keep an eye on through scouting and the draft. Plain ids in the
 * franchise's `extra.watch` (no save version bump: an absent or broken list reads as empty). Separate from following
 * (career pages, src/franchise/career): watching is for deciding, following is for a player you already care about.
 * Pure: no DOM, no clock.
 */
import type { FranchiseState, PlayerId } from '../types';
import { DEFAULT_DRAFT_CONFIG, type DraftConfig } from './config';

/** The watched ids still in the franchise, in the order they were added. */
export function watchlistOf(state: FranchiseState): PlayerId[] {
  const raw = state.extra?.['watch'];
  if (!Array.isArray(raw)) return [];
  const seen = new Set<PlayerId>();
  for (const id of raw) if (typeof id === 'string' && state.players[id] && !seen.has(id)) seen.add(id);
  return [...seen];
}

export const isWatched = (state: FranchiseState, id: PlayerId): boolean => watchlistOf(state).includes(id);

/** Watch or unwatch a player. Past `watchMax` a new watch is refused (same state back). */
export function toggleWatch(state: FranchiseState, id: PlayerId, cfg: DraftConfig = DEFAULT_DRAFT_CONFIG): FranchiseState {
  const w = watchlistOf(state);
  if (w.includes(id)) return { ...state, extra: { ...state.extra, watch: w.filter((x) => x !== id) } };
  if (!state.players[id] || w.length >= cfg.watchMax) return state;
  return { ...state, extra: { ...state.extra, watch: [...w, id] } };
}
