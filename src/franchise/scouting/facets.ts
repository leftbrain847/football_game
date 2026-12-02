/** Which facets matter for a position, and the value of a prospect (truth or estimate). */
import { RATING_KEYS, type RatingKey } from '../../../engine/src';
import { PERSONALITY_KEYS } from '../config';
import { POSITION_SPECS, type Position } from '../positions';
import { baselineRatings, overallOf } from '../ratings';
import { DEFAULT_SCOUTING_CONFIG, PHYSICAL_KEYS, type FacetKey, type ValueConfig } from './config';

/** Ratings that count at a position: its overall's keys, the four physical keys and football IQ. */
export function ratingKeysFor(pos: Position): RatingKey[] {
  const w = POSITION_SPECS[pos].overall;
  return RATING_KEYS.filter((k) => (w[k] ?? 0) > 0 || PHYSICAL_KEYS.includes(k) || k === 'awareness');
}

/** Every facet scouted at a position: its ratings, the ceiling, character and injury risk. */
export function facetsFor(pos: Position): FacetKey[] {
  return [...ratingKeysFor(pos), 'potential', ...PERSONALITY_KEYS, 'injuryRisk'];
}

/** A league-average starter's overall at a position (positions differ on the absolute scale). */
export const baselineOverall = (pos: Position): number => overallOf(pos, baselineRatings(pos));

/**
 * A prospect's draft value: the number every board sorts by. Overall and potential are measured against the
 * position's average starter (moved to `anchor`), so a passer and a corner of the same standing are worth the same
 * before the position bonus.
 */
export function prospectValue(o: { overall: number; potential: number; position: Position; age: number }, cfg: ValueConfig = DEFAULT_SCOUTING_CONFIG.value): number {
  const old = Math.max(0, o.age - cfg.ageFree), shift = cfg.anchor - baselineOverall(o.position);
  return cfg.now * (o.overall + shift) + cfg.ceiling * (Math.max(o.overall, o.potential) + shift) + cfg.positionBonus[o.position] - cfg.agePenalty * old;
}
