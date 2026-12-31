/**
 * What a new league, and a changed one, works out before the season's first game (lane NR), after the practice classic
 * does there. `changeDue`: is there any (cheap: reads only)? `changing`: does it, a step at a time, as `practicing` does.
 * What it works out goes in a field of its own on `world.adaptNew`, named in `EXTRAS` (./state.ts): hosts save those
 * with the practice (`learningRules`, ../store/rewind.ts; `withLearned`, src/client/league/learn.ts), and nothing else of it.
 * `changeDue` must be false once it is there.
 */
import type { LeagueSimConfig } from '../config';
import type { EpLearning } from '../ep_bootstrap';
import type { Dealt } from '../trait_practice';
import type { LeagueWorld } from '../world';
import type { LearningConfig } from './config';

export const changeDue = (_w: LeagueWorld, _now: LearningConfig): boolean => false;

export function* changing(w: LeagueWorld, _now: LearningConfig, _cfg: Pick<LeagueSimConfig, 'traits'>, _dealt: boolean): Dealt<EpLearning, LeagueWorld> {
  return w;
}
