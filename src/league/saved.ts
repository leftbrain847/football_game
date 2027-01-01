/**
 * The league world inside a franchise save. A `LeagueWorld` is a franchise plus everything the league remembers
 * (history, careers, the hall, the rulebook, the adaptive staffs); the save keeps the franchise as it always has and
 * the rest under `extra.league` (franchise save version 5; version 6 slims old seasons' film, film.ts). Simming a year takes the franchise into a world, runs it,
 * and puts it back: the user's team plays that year as the AI runs it, and stays the user's team after. Pure.
 */
import type { FranchiseState, TeamId } from '../franchise/types';
import { DEFAULT_ADAPT_CONFIG, type AdaptConfig, type AdaptState } from './adapt/learn';
import { withContracts } from '../franchise/contracts';
import { newLearning } from './learning/config';
import { adaptInUse, learningNow, type LearningNow } from './learning/state';
import { newWorld, ruledOf, type LeagueWorld } from './world';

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
 * book) when it has none. Every team is AI-run inside a world.
 */
export function worldOf(state: FranchiseState, acfg: AdaptConfig = DEFAULT_ADAPT_CONFIG): LeagueWorld {
  const saved = leagueOf(state);
  if (!saved) return newWorld(bare(state), { adaptive: true }, acfg);
  return { ...saved, franchise: { ...bare(contracted(state)), userTeamId: null } };
}

/**
 * Every rostered man has a deal, as `newWorld` sees to in a new league. A league's file can be saved before its first
 * draft ends (its rules, its practice games), and the men drafted after that joined their teams with none: the
 * offseason read them as expired and most walked after one year. Everyone signed already: the franchise as it is.
 */
export function contracted(state: FranchiseState): FranchiseState {
  for (const r of Object.values(state.rosters)) for (const ids of [r.active, r.practice, r.reserve]) for (const id of ids) {
    const p = state.players[id];
    if (p && !p.contract) return withContracts(state);
  }
  return state;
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

/**
 * The league's staffs, plays and film as its coaches go by them (./learning/state.ts): what every screen shows and every
 * game reads. Null: no league saved yet, or a standard one.
 */
export function adaptNow(state: FranchiseState): AdaptState | null {
  const l = leagueOf(state);
  return l && adaptInUse({ ...l, franchise: state });
}

/**
 * `adaptNow` for the pages that tell the league's story: with the plays only the other memory knows, so a season played
 * before a switch keeps its plays' names. No team runs those now: each is gone since the last season it was on film.
 * `adaptNow` itself in a league that never switched.
 */
export function adaptTold(state: FranchiseState): AdaptState | null {
  const l = leagueOf(state), now = adaptNow(state), other = l && (now === l.adapt ? l.adaptNew : l.adapt);
  if (!now || !other) return now;
  const gone = Object.entries(other.lore).filter(([id]) => !now.lore[id]);
  if (!gone.length) return now;
  const last = (id: string): number | undefined => l.history.reduce<number | undefined>((y, h) => (h.tape.plays[id] ? Math.max(y ?? h.year, h.year) : y), undefined);
  return { ...now, lore: { ...Object.fromEntries(gone.map(([id, p]) => [id, { ...p, teams: 0, died: p.died ?? last(id) ?? p.born }])), ...now.lore } };
}

/** A league with a person's change made in both its memories (./learning/state.ts): a play he gives a team is there whichever makes the calls. */
export const inBothMemories = (league: LeagueSave, change: (a: AdaptState) => AdaptState): LeagueSave =>
  ({ ...league, ...(league.adapt ? { adapt: change(league.adapt) } : {}), ...(league.adaptNew ? { adaptNew: change(league.adaptNew) } : {}) });

/** The new system for this file's next games, under the league's rules now in force (./learning/state.ts); undefined in a classic league. */
export function learningIn(state: FranchiseState): LearningNow | undefined {
  const l = leagueOf(state) ?? worldOf(state), w = { ...l, franchise: state };
  return newLearning(state) && learningNow(w, adaptInUse(w), ruledOf(l).game.engine);
}
