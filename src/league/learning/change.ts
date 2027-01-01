/**
 * What a new league, and a changed one, works out before the season's first game (lane NR), after the practice classic
 * does there. `changeDue`: is there any (cheap: reads only)? `changing`: does it, a step at a time, as `practicing` does.
 * What it works out goes in a field of its own on `world.adaptNew`, named in `EXTRAS` (./state.ts): hosts save those
 * with the practice (`learningRules`, ../store/rewind.ts; `withLearned`, src/client/league/learn.ts), and nothing else of it.
 * `changeDue` must be false once it is there.
 */
import { labOf, rulesKey } from '../lab';
import type { LeagueSimConfig } from '../config';
import type { EpLearning } from '../ep_bootstrap';
import type { Dealt } from '../trait_practice';
import type { LeagueWorld } from '../world';
import { newLearning, type LearningConfig } from './config';

export const changeDue = (_w: LeagueWorld, _now: LearningConfig): boolean => false;

export function* changing(w: LeagueWorld, _now: LearningConfig, _cfg: Pick<LeagueSimConfig, 'traits'>, _dealt: boolean): Dealt<EpLearning, LeagueWorld> {
  return w;
}

/** Does the new system do its part in this league about a changed game? */
export const changeOn = (w: Pick<LeagueWorld, 'franchise'>): boolean => newLearning(w.franchise)?.change.enabled === true;

/**
 * Do the staffs still read the rules lab's values of each position (../usage/model.ts)? They are a guess from before
 * anyone had played, about the rules of that day: the new system reads them until there is a season of film, and only
 * while the league still plays by those rules. Classic reads them for good.
 */
export function labStands(w: Pick<LeagueWorld, 'franchise' | 'rules' | 'usage'>): boolean {
  if (!changeOn(w)) return true;
  const lab = labOf(w.franchise);
  return !!lab && (w.usage?.seasons ?? 0) === 0 && lab.rulesKey === rulesKey(w.rules);
}
