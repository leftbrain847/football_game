/**
 * What a defense's film is pulled toward when it is thin: what was tried (./matrix/memory.ts), else what it borrows
 * (./borrow.ts), else classic's own average. With borrowing on, what was tried is laid over what the play makes and what
 * the call does to every play, in place of the call's raw average: nearer the truth, and both are on the same scale.
 * Called for every call and play once a game: keep it cheap.
 */
import { shrink, type Belief } from '../adapt/choose';
import type { CounterMemo, TeamStaff } from '../adapt/staff';
import { borrowMemo, borrowed, usualOf } from './borrow';
import { DEFAULT_MATRIX_CONFIG } from './matrix/config';
import { matrixEdge, matrixGain, matrixLevel, matrixValue } from './matrix/memory';

/** The value a call's film against a play is pulled toward. `mean`: the call's own average on this staff's film. */
export function matchupStart(staff: TeamStaff, call: string, pid: string, mean: number, memo: CounterMemo): number {
  const now = staff.learning;
  if (!now) return mean;
  const tries = now.config.matrix.enabled;
  if (!now.config.borrow.enabled) return (tries ? matrixValue(now, staff, call, pid, mean) : null) ?? mean;
  // What the play makes is this film's to say; the tries say what the call does, to every play and to this one.
  const film = (memo.borrow ??= borrowMemo(now, staff.defense)), does = (tries ? matrixLevel(now, staff, call, 0) : null) ?? 0, edge = tries ? matrixEdge(now, staff, call, pid) : null;
  return edge === null ? borrowed(now, staff.defense, call, pid, film, undefined, does) : usualOf(film, call, pid, undefined, does) + edge;
}

/** What a call allows a play: the staff's film of it pulled toward where it starts, harder when that was tried. `snaps`: classic's pull. */
export function matchupWorth(staff: TeamStaff, film: Readonly<Belief> | undefined, call: string, pid: string, mean: number, snaps: number, memo: CounterMemo): number {
  const now = staff.learning, tried = now?.config.matrix.enabled && matrixEdge(now, staff, call, pid) !== null;
  return shrink(film, matchupStart(staff, call, pid, mean, memo), tried ? DEFAULT_MATRIX_CONFIG.filmWorth : snaps);
}

/** The value a call's film against everything is pulled toward: what was tried, else classic's `pooled` (every call's average). */
export function callStart(staff: Pick<TeamStaff, 'learning' | 'book' | 'beliefs'>, call: string, pooled: number): number {
  const now = staff.learning;
  return (now?.config.matrix.enabled ? matrixLevel(now, staff, call, pooled) : null) ?? pooled;
}

/** The value a play's own film is pulled toward when its offense weighs it: what was tried, else classic's `mean` (its book's average). */
export function playStart(staff: Pick<TeamStaff, 'learning'>, pid: string, mean: number): number {
  const now = staff.learning;
  return (now?.config.matrix.enabled ? matrixGain(now, pid, mean) : null) ?? mean;
}
