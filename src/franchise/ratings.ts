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

/**
 * Jumping (J, 2026-12-25: "add jumping as an attribute with a rating"). It is worked out from the player, never
 * drawn, so adding it moved no other random number: his agility and acceleration against his position's, his height
 * and weight against its averages, and a spread of his own (a hash of his other ratings, the same every time).
 * A position's baseline is the mean of its agility and acceleration baselines (the floor where it lists neither).
 */
export const JUMPING = {
  /** Points of jumping per point a rating sits over his position's baseline. */
  share: { agility: 0.5, acceleration: 0.5 } as Partial<Record<RatingKey, number>>,
  /** Points per inch over his position's average height. */
  perInch: 0.5,
  /** Points per 10 lb over his position's average weight. */
  per10Lb: -1,
  /** His own spread, points either way (a hash of his other ratings). */
  spread: 6,
  /** A season's development: points of jumping per point each rating moved. */
  grow: { agility: 0.5, acceleration: 0.5 } as Partial<Record<RatingKey, number>>,
};

/** Every rating that is drawn (all but jumping, which is worked out from them: `jumpingOf`). */
export const DRAWN_RATING_KEYS: readonly RatingKey[] = RATING_KEYS.filter((k) => k !== 'jumping');

/** A league-average starter's rating at this position (the generator's mean, the engine's neutral). */
export const baselineOf = (pos: Position, key: RatingKey): number => {
  const b = POSITION_SPECS[pos].baseline;
  if (key !== 'jumping' || b.jumping !== undefined) return b[key] ?? RATING_FLOOR;
  return b.agility === undefined && b.acceleration === undefined ? RATING_FLOOR : Math.round(((b.agility ?? RATING_FLOOR) + (b.acceleration ?? RATING_FLOOR)) / 2);
};

/** Every rating at its position baseline: a league-average starter. */
export function baselineRatings(pos: Position): Ratings {
  const out = {} as Ratings;
  for (const k of RATING_KEYS) out[k] = baselineOf(pos, k);
  return out;
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** One rating clamped to the scale and rounded to a whole number. */
export const clampRating = (v: number, max = DEFAULT_RATING_MAP.max, min = 0): number => clamp(Math.round(Number.isFinite(v) ? v : 0), min, max);

/** A player's jumping from the rest of him (see `JUMPING`); `max` and `min` are the scale he is on. */
export function jumpingOf(pos: Position, ratings: Partial<Ratings>, body: { heightIn: number; weightLb: number }, max = DEFAULT_RATING_MAP.max, min = 0, cfg = JUMPING): number {
  const spec = POSITION_SPECS[pos];
  let v = baselineOf(pos, 'jumping'), h = 2166136261;
  for (const [k, w] of Object.entries(cfg.share) as [RatingKey, number][]) v += w * ((ratings[k] ?? baselineOf(pos, k)) - baselineOf(pos, k));
  v += cfg.perInch * (body.heightIn - spec.heightIn.mean) + cfg.per10Lb * (body.weightLb - spec.weightLb.mean) / 10;
  for (const k of DRAWN_RATING_KEYS) h = Math.imul(h ^ Math.round(ratings[k] ?? 0), 16777619);
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12;
  v += ((h >>> 0) / 4294967296 - 0.5) * 2 * cfg.spread;
  return clampRating(v, max, min);
}

/** A player's ratings as the engine reads them (`PlaySetup.ratings[playerId]`). */
export function toEngineRatings(pos: Position, ratings: Ratings, map: RatingMapConfig = DEFAULT_RATING_MAP): Ratings {
  const out = {} as Ratings;
  for (const k of RATING_KEYS) out[k] = clampRating(map.neutral + (ratings[k] - baselineOf(pos, k)) * map.scale, map.max, map.min ?? 0);
  // Copied: an object filled key by key this long is kept as a hash table (V8), a copy has a fixed shape, and the engine reads ratings all play long.
  return { ...out };
}

/** The position's overall: the weighted mean of its weighted ratings, rounded. Display and sorting only. */
export function overallOf(pos: Position, ratings: Ratings): number {
  let sum = 0, w = 0;
  for (const [k, wk] of Object.entries(POSITION_SPECS[pos].overall) as [RatingKey, number][]) { sum += ratings[k] * wk; w += wk; }
  return w > 0 ? Math.round(sum / w) : 0;
}
