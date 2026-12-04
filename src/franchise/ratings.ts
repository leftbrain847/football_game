/**
 * Franchise ratings and how they reach the engine.
 *
 * A franchise player carries every engine rating key (`RATING_KEYS`: speed … kickAccuracy) on an absolute 0–100
 * scale, comparable across positions. The engine wants ratings relative to the player's role (50 = the role's
 * default disk). `toEngineRatings` does that mapping:
 *
 *   engine = neutral + (rating − baseline[position][key]) × scale        (clamped to 0…max, rounded)
 *
 * so a league-average starter plays exactly like the engine's tuned defaults (its box score stays put), and a
 * player 20 points better than the average starter at his position is 20 points over neutral (with `scale` 1).
 */
import { DEFAULT_RATINGS, RATING_KEYS, type Ratings, type RatingKey } from '../../engine/src';
import { POSITION_SPECS, RATING_FLOOR, type Position } from './positions';

export interface RatingMapConfig {
  /** Engine points per franchise point away from the position baseline (1 = one for one). */
  scale: number;
  /** The engine's neutral rating (a league-average starter maps here). */
  neutral: number;
  /** Top of both scales. */
  max: number;
  /** Bottom of both (0 when absent; the sandbox lowers it). */
  min?: number;
}

export const DEFAULT_RATING_MAP: RatingMapConfig = { scale: 1, neutral: DEFAULT_RATINGS.neutral, max: DEFAULT_RATINGS.max };

/** A league-average starter's rating at this position (the generator's mean, the engine's neutral). */
export const baselineOf = (pos: Position, key: RatingKey): number => POSITION_SPECS[pos].baseline[key] ?? RATING_FLOOR;

/** Every rating at its position baseline: a league-average starter. */
export function baselineRatings(pos: Position): Ratings {
  const out = {} as Ratings;
  for (const k of RATING_KEYS) out[k] = baselineOf(pos, k);
  return out;
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** One rating clamped to the scale and rounded to a whole number. */
export const clampRating = (v: number, max = DEFAULT_RATING_MAP.max, min = 0): number => clamp(Math.round(Number.isFinite(v) ? v : 0), min, max);

/** A player's ratings as the engine reads them (`PlaySetup.ratings[playerId]`). */
export function toEngineRatings(pos: Position, ratings: Ratings, map: RatingMapConfig = DEFAULT_RATING_MAP): Ratings {
  const out = {} as Ratings;
  for (const k of RATING_KEYS) out[k] = clampRating(map.neutral + (ratings[k] - baselineOf(pos, k)) * map.scale, map.max, map.min ?? 0);
  return out;
}

/** The position's overall: the weighted mean of its weighted ratings, rounded. Display and sorting only. */
export function overallOf(pos: Position, ratings: Ratings): number {
  let sum = 0, w = 0;
  for (const [k, wk] of Object.entries(POSITION_SPECS[pos].overall) as [RatingKey, number][]) { sum += ratings[k] * wk; w += wk; }
  return w > 0 ? Math.round(sum / w) : 0;
}
