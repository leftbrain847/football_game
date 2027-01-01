/**
 * What a defense expects of an opponent in season (lane ND). Classic adds this season's snaps to last season's, which
 * stay whole all year: 100 snaps of a new play against last year's 1,000 and a defense still expects it one time in
 * eleven. Here last season is worth only so many snaps (`lastSeason`), shared out as he called them, so what he runs now
 * soon says more than what he ran then. Before his first game it is all there is, as ever.
 */
import type { LearningNow } from './state';

export interface FadeConfig {
  /** Most snaps of this season that last season's calls are worth, however many there were. */
  lastSeason: number;
}
/** What guessed a team's next game best (docs/decisions/what_defenses_see.md). */
export const DEFAULT_FADE: FadeConfig = { lastSeason: 50 };

/** `shown`: his snaps this season, by play, at the rate defenses learn. Null: classic's (nothing shown yet, or nothing to fade). */
export function fadedMix(_now: LearningNow, lastSeason: Readonly<Record<string, number>>, shown: Readonly<Record<string, number>>, cfg: FadeConfig = DEFAULT_FADE): Record<string, number> | null {
  const sum = (m: Readonly<Record<string, number>>): number => Object.values(m).reduce((a, b) => a + b, 0), last = sum(lastSeason);
  if (last <= cfg.lastSeason || sum(shown) <= 0) return null;
  const out: Record<string, number> = {};
  for (const [pid, n] of Object.entries(lastSeason)) out[pid] = (n * cfg.lastSeason) / last;
  for (const [pid, n] of Object.entries(shown)) out[pid] = (out[pid] ?? 0) + n;
  return out;
}
