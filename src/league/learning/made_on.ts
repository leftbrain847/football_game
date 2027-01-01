/**
 * What a league made in the app learns by from its first season (docs/decisions/new_learning.md). Only the new-franchise
 * screen asks (`withNewLearning`): a league that exists, a save that says nothing, a Monthly Challenge and every
 * league made in code stay as they say, which is classic when they say nothing (`DEFAULT_LEARNING`).
 *
 * To make new leagues classic again, set `NEW_LEAGUE.system` to `classic`. Leagues already made keep what they have.
 */
import type { FranchiseState } from '../../franchise/types';
import { LEARNING_SYSTEMS, trimLearning, type LeagueLearning, type LearningSystem } from './config';

export const NEW_LEAGUE: { system: LearningSystem } = { system: 'new' };

/** Where a league keeps the system it was made on: what its screens call its standard. Absent: classic. */
const MADE_ON = 'madeOn';

/** The system this league was made on: on it, with both sliders at 1.0, nothing is changed from its standard. */
export const madeOn = (state: Pick<FranchiseState, 'extra'>): LearningSystem => {
  const v = state.extra?.[MADE_ON];
  return (LEARNING_SYSTEMS as readonly unknown[]).includes(v) ? (v as LearningSystem) : 'classic';
};

/** The league with this way of learning saved, and nothing else touched. */
export function withLearningOf(state: FranchiseState, learning: LeagueLearning | undefined): FranchiseState {
  const { learning: _was, ...rest } = (state.extra?.['sandbox'] ?? {}) as Record<string, unknown>, now = trimLearning(learning);
  if (!Object.keys(now).length && !state.extra?.['sandbox']) return state;
  return { ...state, extra: { ...state.extra, sandbox: { ...rest, ...(Object.keys(now).length ? { learning: now } : {}) } } };
}

/** A league just made, set to learn by `NEW_LEAGUE`. */
export function withNewLearning(state: FranchiseState): FranchiseState {
  if (NEW_LEAGUE.system === 'classic') return state;
  const set = withLearningOf(state, { system: NEW_LEAGUE.system });
  return { ...set, extra: { ...set.extra, [MADE_ON]: NEW_LEAGUE.system } };
}
