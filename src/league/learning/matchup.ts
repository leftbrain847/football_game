/** The value a call's film against a play is pulled toward: what was tried (./matrix/memory.ts), else what it borrows (./borrow.ts), else classic's `mean`. */
import type { TeamStaff } from '../adapt/staff';
import { borrowed } from './borrow';
import { matrixValue } from './matrix/memory';

export function matchupStart(staff: TeamStaff, call: string, pid: string, mean: number): number {
  const now = staff.learning;
  if (!now) return mean;
  return (now.config.matrix.enabled ? matrixValue(now, staff, call, pid, mean) : null) ?? (now.config.borrow.enabled ? borrowed(now, staff, call, pid, mean) : null) ?? mean;
}
