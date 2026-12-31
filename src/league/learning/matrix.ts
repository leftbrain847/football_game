/**
 * Plays against calls, tried ahead of the season (lane NX). `matrixValue`: what the tries say a call allows a play, the
 * value the film is pulled toward, ahead of what it would borrow (./borrow.ts); null: not tried. `matrixSummer`: a
 * summer's tries, before the staffs' own offseason, so what they invent can be tried on them.
 */
import type { GameSimConfig } from '../config';
import type { TeamStaff } from '../adapt/staff';
import type { Tape } from '../match';
import type { LeagueWorld } from '../world';
import type { LearningConfig } from './config';
import type { LearningNow, LearningState } from './state';

export function matrixValue(_now: LearningNow, _staff: Pick<TeamStaff, 'teamId'>, _call: string, _pid: string): number | null {
  return null;
}

export interface MatrixSummer { world: LeagueWorld; tape: Tape; year: number; game: GameSimConfig; config: LearningConfig }
export function matrixSummer(state: LearningState, _in: MatrixSummer): LearningState {
  return state;
}
