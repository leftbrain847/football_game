/**
 * The words while a try is up: a try has no down and gains no yards, so the score bug
 * says which try it is and the whistle says whether it was good, not "4th & Goal" and "No gain". Presentation only. Pure.
 */
import type { GameState, PlayRecord } from './session';

export const TRY_WORDS = {
  /** Before an option is picked. */
  pending: 'Try',
  /** Once it is. */
  points: (n: number): string => `${n}-pt try`,
  good: 'Try good',
};

/** What the score bug shows in the down's place while a try is up; null: no try, the down and distance as ever. */
export const trySituation = (g: Pick<GameState, 'try'>, w = TRY_WORDS): string | null => (!g.try ? null : g.try.option ? w.points(g.try.option.points) : w.pending);

/** Whether a finished try's record scored. */
export const tryGood = (r: Pick<PlayRecord, 'headline'>, w = TRY_WORDS): boolean => r.headline.startsWith(w.good);

/** The whistle's banner on a try: its own record's words (never the play's yards), and whose good news it is. */
export function tryBanner(r: PlayRecord, w = TRY_WORDS): { words: { headline: string; detail: string }; good: boolean; bad: boolean } {
  const scored = tryGood(r, w), yours = r.offense === 0;
  return { words: { headline: r.headline, detail: r.detail }, good: scored === yours, bad: scored !== yours };
}
