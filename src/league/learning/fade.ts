/**
 * What a defense expects of an opponent in season (lane ND): last season's snaps fading as this season's arrive.
 * `shown`: his snaps this season, by play, at the rate defenses learn. Null: classic's (last season whole, plus this).
 */
import type { LearningNow } from './state';

export function fadedMix(_now: LearningNow, _lastSeason: Readonly<Record<string, number>>, _shown: Readonly<Record<string, number>>): Record<string, number> | null {
  return null;
}
