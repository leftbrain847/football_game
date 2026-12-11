/**
 * The league world inside a franchise save. A `LeagueWorld` is a franchise plus everything the league remembers
 * (history, careers, the hall, the rulebook, the adaptive staffs); the save keeps the franchise as it always has and
 * the rest under `extra.league` (franchise save version 5; version 6 slims old seasons' film, film.ts). Simming a year takes the franchise into a world, runs it,
 * and puts it back: the user's team plays that year as the AI runs it, and stays the user's team after. Pure.
 */
import type { FranchiseState, TeamId } from '../franchise/types';
import { DEFAULT_ADAPT_CONFIG, type AdaptConfig } from './adapt/learn';
import { newWorld, type LeagueWorld } from './world';

/** What the save holds: the world without its franchise (the save's own franchise is it). */
export type LeagueSave = Omit<LeagueWorld, 'franchise'>;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The league the franchise has saved, or null before its first simmed season. */
export function leagueOf(state: FranchiseState): LeagueSave | null {
  const l = state.extra?.['league'];
  return isObj(l) && l['kind'] === 'league-world' && Array.isArray(l['history']) ? (l as unknown as LeagueSave) : null;
}

/** The franchise with no league inside it (a world's franchise never carries a stale copy of its own league). */
const bare = (state: FranchiseState): FranchiseState => ({ ...state, extra: { ...state.extra, league: null } });

/**
 * The franchise as a league world: its saved league, or a new adaptive one (every staff starts from the standard
 * book; coaches flip plays, `AdaptState.flip`) when it has none. Every team is AI-run inside a world.
 */
export function worldOf(state: FranchiseState, acfg: AdaptConfig = DEFAULT_ADAPT_CONFIG): LeagueWorld {
  const saved = leagueOf(state);
  if (!saved) return newWorld(bare(state), { adaptive: true, flip: true }, acfg);
  return { ...saved, franchise: { ...bare(state), userTeamId: null } };
}

/** Back into the franchise: the world's franchise (aged, drafted, traded), the user's team, and the league in `extra`. */
export function franchiseOf(world: LeagueWorld, userTeamId: TeamId | null): FranchiseState {
  const { franchise, ...league } = world;
  return { ...franchise, userTeamId, extra: { ...franchise.extra, league } };
}

/** The franchise with this league saved in it; the franchise itself is untouched (a rule change before the first season). */
export const withLeague = (state: FranchiseState, league: LeagueSave): FranchiseState => ({ ...state, extra: { ...state.extra, league } });

/** The franchise's league as it would be saved, without touching the franchise (a new one if it has none yet). */
export function leagueFor(state: FranchiseState, acfg: AdaptConfig = DEFAULT_ADAPT_CONFIG): LeagueSave {
  const saved = leagueOf(state);
  if (saved) return saved;
  const { franchise: _f, ...league } = worldOf(state, acfg);
  return league;
}
