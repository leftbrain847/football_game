import type { RatingKey, Ratings, RatingsConfig } from '../config/ratings';

/** Anything that may carry ratings (a player, or a bare `{ ratings }`). */
export interface Rated {
  ratings?: Partial<Ratings>;
}

/** A rating, with the neutral value for a missing one. The only place ratings are read. */
export const ratingOf = (p: Rated, key: RatingKey, cfg: RatingsConfig): number => p.ratings?.[key] ?? cfg.neutral;

/** −1 at 0, 0 at neutral, +1 at max (clamped; above max only as far as `overdrive` allows). */
export function ratingDelta(p: Rated, key: RatingKey, cfg: RatingsConfig): number {
  const r = ratingOf(p, key, cfg);
  const span = r >= cfg.neutral ? cfg.max - cfg.neutral : cfg.neutral;
  if (span <= 0) return 0;
  return Math.max(-1, Math.min(cfg.overdrive ?? 1, (r - cfg.neutral) / span));
}

/** `1 + effect · delta`: a multiplier that is exactly 1 for a neutral player. */
export const ratingFactor = (p: Rated, key: RatingKey, effect: number, cfg: RatingsConfig): number => 1 + effect * ratingDelta(p, key, cfg);

/** Whether a player has any rating set (neutral players share cached params). */
export const hasRatings = (p: Rated): boolean => !!p.ratings && Object.keys(p.ratings).length > 0;

/** Whether a player's route tree allows `routeId` (`null` tree = every route). */
export const canRun = (p: { routeTree?: string[] | null }, routeId: string): boolean => !p.routeTree || p.routeTree.includes(routeId);
