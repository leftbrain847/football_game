/**
 * What a season was learned by, kept on its record as its speeds are (../adapt/speed.ts `stampSpeed`): from this week
 * on, the system and its two sliders. A season on classic throughout has none; classic has no sliders, so its stamp says 1 and 1.
 */
import type { FranchiseState } from '../../franchise/types';
import { PLAYOFFS } from '../adapt/speed';
import { learningOf, type LearningSystem } from './config';

export type LearningStamp = [week: number, system: LearningSystem, coaches: number, players: number];

const CLASSIC: LearningStamp = [0, 'classic', 1, 1];
const same = (a: LearningStamp, b: LearningStamp): boolean => a[1] === b[1] && a[2] === b[2] && a[3] === b[3];

/** The season with the league's way of learning now, from the next week on: itself when nothing changed, or when it is over. */
export function stampLearning<T extends { week: number; learning?: LearningStamp[]; champion?: string | null; schedule?: { weeks: number } }>(season: T, state: Pick<FranchiseState, 'extra'>): T {
  const l = learningOf(state), week = season.schedule && season.week > 0 && season.week >= season.schedule.weeks ? PLAYOFFS : season.week + 1;
  const now: LearningStamp = l.system === 'new' ? [week, 'new', l.coaches, l.players] : [week, 'classic', 1, 1];
  if (season.champion || same(season.learning?.at(-1) ?? CLASSIC, now)) return season;
  // Set again before a game was played at the last one: only what was played is kept (in the playoffs both stand, as for the speeds).
  const before = (season.learning ?? []).filter((s) => s[0] < week || week === PLAYOFFS), all = same(before.at(-1) ?? CLASSIC, now) ? before : [...before, now];
  const { learning: _l, ...rest } = season;
  return (all.length ? { ...season, learning: all } : rest) as T;
}
