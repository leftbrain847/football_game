/**
 * What a thin matchup starts from (lane ND). Classic pulls a call's film against a play toward the call's average
 * against every play. This gives the value to pull it toward instead: the same kind of play from the same men first
 * (`LearningNow.plays`). `mean`: classic's. Null: that. Called for every call and play once a game: keep it cheap.
 */
import type { TeamStaff } from '../adapt/staff';
import type { LearningNow } from './state';

export function borrowed(_now: LearningNow, _staff: Pick<TeamStaff, 'defense'>, _call: string, _pid: string, _mean: number): number | null {
  return null;
}
