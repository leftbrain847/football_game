/**
 * Plays against calls, tried ahead of the season (lane NX). `matrixValue`: what the tries say a call allows a play, the
 * value the film is pulled toward, ahead of what it would borrow (./borrow.ts); null: not tried. `matrixSummer`: a
 * summer's tries, before the staffs' own offseason: what it leaves in `LearningState.matrix` is on `LearningNow.matrix` for
 * that summer and every game after it. The state handed in may be classic's own (a league's first summer on new): never
 * change it, give back a new one. Threads that practice ahead (`practiceAhead`, ../world.ts) don't run it, so practice
 * that goes by new tries must say so in its memo key; it is then worked out again, never wrong.
 */
import type { GameSimConfig } from '../config';
import type { TeamStaff } from '../adapt/staff';
import type { Tape } from '../match';
import type { LeagueWorld } from '../world';
import type { LearningConfig } from './config';
import type { LearningNow, LearningState } from './state';

/** What the tries keep from year to year: plain data (it is saved, and sent to workers). */
export interface MatrixMemory { v: 1 }

export function matrixValue(_now: LearningNow, _staff: Pick<TeamStaff, 'teamId'>, _call: string, _pid: string): number | null {
  return null;
}

export interface MatrixSummer { world: LeagueWorld; tape: Tape; year: number; game: GameSimConfig; config: LearningConfig }
export function matrixSummer(state: LearningState, _in: MatrixSummer): LearningState {
  return state;
}
