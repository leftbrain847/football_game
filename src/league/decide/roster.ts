/** Getting the person's team down to the roster limit after the draft: what his staff would cut, and his own cuts. Pure. */
import { DEFAULT_ROSTER_CONFIG, DEFAULT_FRANCHISE_CONFIG, type RosterConfig } from '../../franchise/config';
import { cutDown, DEFAULT_DRAFT_CONFIG, draftOf, finishDraft } from '../../franchise/draft';
import type { FranchiseState, PlayerId, Roster } from '../../franchise/types';
import { decidesOf } from './settings';
import type { SummerAsk, SummerMove } from './types';

/** What his staff would do with `r` to get it within the limits, as moves (`trimBy` makes them, to the same roster). */
export function cutIdeas(state: FranchiseState, r: Roster, points?: Record<PlayerId, number>): SummerMove[] {
  const after: Roster = { ...r, active: [...r.active], practice: [...r.practice] };
  cutDown(state, after, DEFAULT_DRAFT_CONFIG, DEFAULT_FRANCHISE_CONFIG, points, new Set(draftOf(state)?.hold));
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

/** The draft ended with the person's own cuts for his team (none said: his staff's, as every other team's). */
export function finishWith(state: FranchiseState, cuts?: readonly SummerMove[]): FranchiseState {
  const team = state.userTeamId;
  return finishDraft(state, undefined, undefined, undefined, cuts && team ? (s, t, r) => { if (t === team) trimBy(s, r, cuts); } : undefined);
}

/** A new franchise's first draft is done: does his team have someone to cut, and is that his to decide? What his staff would do, and the league as it stands then; null: nothing to ask. */
export function firstCuts(state: FranchiseState): SummerAsk | null {
  const team = state.userTeamId, who = decidesOf(state).who.cut;
  if (!team || who === 'staff' || draftOf(state)?.kind !== 'rookie') return null;
  let full: Roster | null = null, ideas: SummerMove[] = [];
  const done = finishDraft(state, undefined, undefined, undefined, (s, t, r, points) => { if (t === team) { full = { ...r, active: [...r.active], practice: [...r.practice] }; ideas = cutIdeas(s, r, points); } });
  return full && ideas.length ? { step: 'roster', year: done.clock.year, team, ideas: who === 'ask' ? ideas : [], first: true, state: { ...done, rosters: { ...done.rosters, [team]: full } } } : null;
}
