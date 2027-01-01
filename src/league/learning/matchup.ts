/**
 * The value a call's film against a play is pulled toward: what was tried (./matrix/memory.ts), else what it borrows
 * (./borrow.ts), else classic's `mean`. With borrowing on, what was tried is laid over what the play makes and what the
 * call does to every play, in place of the call's raw average: nearer the truth, and both are on the same scale.
 */
import type { CounterMemo, TeamStaff } from '../adapt/staff';
import { borrowMemo, borrowed, usualOf } from './borrow';
import { matrixValue } from './matrix/memory';

export function matchupStart(staff: TeamStaff, call: string, pid: string, mean: number, memo: CounterMemo): number {
  const now = staff.learning;
  if (!now) return mean;
  const film = now.config.borrow.enabled ? (memo.borrow ??= borrowMemo(now, staff.defense)) : null;
  const tried = now.config.matrix.enabled ? matrixValue(now, staff, call, pid, film ? usualOf(film, call, pid) : mean) : null;
  return tried ?? (film ? borrowed(now, staff.defense, call, pid, film) : mean);
}
