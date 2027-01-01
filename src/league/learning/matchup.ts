/**
 * What a staff's film is pulled toward when it is thin: what was tried (./matrix/memory.ts), else what it borrows
 * (./borrow.ts), else classic's own average. Called for every call and play once a game: keep it cheap.
 */
import { shrink, type Belief } from '../adapt/choose';
import type { TeamStaff } from '../adapt/staff';
import { borrowed } from './borrow';
import { matrixGain, matrixLevel, matrixValue } from './matrix/memory';

/**
 * Snaps of film the tries' word on one matchup is worth. Classic gives its average 20 (`sitPriorSnaps`). Measured on
 * 16 seasons of film against the season after: 40 to 80 told best what a call would allow a play, 20 and 160 worse.
 */
export const TRIED_SNAPS = 60;

/** What a call allows a play: the staff's film of it, pulled toward what it starts from. `mean`: the call's own average; `snaps`: classic's pull. */
export function matchupWorth(staff: TeamStaff, film: Readonly<Belief> | undefined, call: string, pid: string, mean: number, snaps: number): number {
  const now = staff.learning;
  if (!now) return shrink(film, mean, snaps);
  const tried = now.config.matrix.enabled ? matrixValue(now, staff, call, pid, mean) : null;
  if (tried !== null) return shrink(film, tried, TRIED_SNAPS);
  return shrink(film, (now.config.borrow.enabled ? borrowed(now, staff, call, pid, mean) : null) ?? mean, snaps);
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
