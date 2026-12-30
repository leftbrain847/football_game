/** What you know of a man in this franchise: his character read through the seasons he has been in the league and on your team, and your interview with him if there was one. Pure. */
import { characterOf, seasonsIn, type Character, type Looks } from '../../franchise/mind/character';
import { wasInterviewed } from '../../franchise/mind/interviews';
import type { FranchiseState, PlayerId } from '../../franchise/types';
import { seasonsWith } from './years';

export function looksAt(state: FranchiseState, id: PlayerId): Looks {
  const p = state.players[id];
  if (!p) return { seasons: [], own: [] };
  const seasons = seasonsIn(p, state.clock.year), had = new Set(state.userTeamId ? seasonsWith(state, state.userTeamId, id) : []);
  return { seasons, own: seasons.filter((y) => had.has(y)), ...(wasInterviewed(state, id) ? { interviewed: true } : {}) };
}

/** His scores as you know them, and what that rests on; null for a man who isn't in the franchise. */
export function characterIn(state: FranchiseState, id: PlayerId): { character: Character; looks: Looks } | null {
  const p = state.players[id];
  if (!p) return null;
  const looks = looksAt(state, id);
  return { character: characterOf(state.seed, p, looks), looks };
}
