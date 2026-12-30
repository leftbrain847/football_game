/** Getting the person's team down to the roster limit after the draft: what his staff would cut, and his own cuts. Pure. */
import { DEFAULT_ROSTER_CONFIG, DEFAULT_FRANCHISE_CONFIG, type RosterConfig } from '../../franchise/config';
import { cutDown, DEFAULT_DRAFT_CONFIG } from '../../franchise/draft';
import type { FranchiseState, PlayerId, Roster } from '../../franchise/types';
import type { SummerMove } from './types';

/** What his staff would do with `r` to get it within the limits, as moves (`trimBy` makes them, to the same roster). */
export function cutIdeas(state: FranchiseState, r: Roster, points?: Record<PlayerId, number>): SummerMove[] {
  const after: Roster = { ...r, active: [...r.active], practice: [...r.practice] };
  cutDown(state, after, DEFAULT_DRAFT_CONFIG, DEFAULT_FRANCHISE_CONFIG, points);
  const active = new Set(after.active), practice = new Set(after.practice);
  const out: SummerMove[] = [...r.active, ...r.practice].filter((id) => !active.has(id) && !practice.has(id)).map((player) => ({ kind: 'cut', player }));
  // Those who stay on the practice squad, in the order they joined it.
  const down = new Set(r.active.filter((id) => practice.has(id)));
  return [...out, ...after.practice.filter((id) => down.has(id)).map((player): SummerMove => ({ kind: 'cut', player, to: 'practice' }))];
}

/** May he go to the practice squad (young enough)? */
export const practiceOk = (state: FranchiseState, id: PlayerId): boolean => (state.players[id]?.experience ?? Infinity) <= DEFAULT_DRAFT_CONFIG.cut.practiceMaxExperience;

/** His cuts, on a roster the caller owns: a man sent to a full practice squad, or too old for it, is let go. */
export function trimBy(state: FranchiseState, r: Roster, moves: readonly SummerMove[], limits: RosterConfig = DEFAULT_ROSTER_CONFIG): void {
  for (const m of moves) {
    if (m.kind !== 'cut') continue;
    const was = r.active.includes(m.player);
    r.active = r.active.filter((id) => id !== m.player);
    if (!m.to) r.practice = r.practice.filter((id) => id !== m.player);
    else if (was && practiceOk(state, m.player) && r.practice.length < limits.practiceMax) r.practice.push(m.player);
  }
}
