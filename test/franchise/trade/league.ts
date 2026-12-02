/** The test league for trade tests: a generated franchise (fr-gen), plus helpers to add made-up players. */
import type { Ratings } from '../../../engine/src';
import { addPlayer, assignPlayer, baselineRatings, generateFranchise, type FranchiseState, type Player, type Position } from '../../../src/franchise';
import { testPlayer } from '../helpers';

export const YEAR = 2026;

const cache = new Map<number, FranchiseState>();

/** A generated league (cached per seed: generation is the slow part; states are never mutated). */
export function tradeLeague(seed = 11): FranchiseState {
  let s = cache.get(seed);
  if (!s) cache.set(seed, (s = generateFranchise(seed, { year: YEAR })));
  return s;
}

/** Add a made-up player to a team's active roster. */
export function signTo(s: FranchiseState, teamId: string, pos: Position, over: Omit<Partial<Player>, 'ratings'> & { ratings?: Partial<Ratings> } = {}): { state: FranchiseState; id: string } {
  const res = addPlayer(s, testPlayer(pos, { ...over, ratings: { ...baselineRatings(pos), ...(over.ratings ?? {}) } }));
  return { state: assignPlayer(res.state, res.id, teamId), id: res.id };
}

/** The team's active players at a (listed) position. */
export const atPosition = (s: FranchiseState, teamId: string, pos: Position): string[] =>
  s.rosters[teamId]!.active.filter((id) => s.players[id]!.position === pos);
