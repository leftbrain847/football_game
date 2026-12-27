/**
 * Adjusted overall's settings (docs/decisions/adjusted_overall.md). Everything tunable is here, with its reason.
 */
import type { BodyKey } from '../usage/attributes';
import { DEFAULT_USAGE_CONFIG } from '../usage/config';

export interface AdjustedConfig {
  /**
   * How far each attribute is nudged up and down: a rating in rating points, a body measure in its own units. About
   * two spreads of a position's men (ratings spread 8 to 12 points, heights about 2 in, weights about 15 lb): the
   * signal grows with the step and the noise does not, and the weight is the mean slope across that range. A rating
   * stops at the ends of its scale, and the nudge counted is the one the man really got. Typed by the body's keys: a
   * new measure needs a step before it compiles.
   */
  step: { rating: number } & Record<BodyKey, number>;
  /**
   * The size of one season's measurement: `games` controlled games between the league's own teams (each team once
   * before any plays twice), the first `snapsPerGame` scrimmage snaps of each, and `draws` paired replays of every one
   * of those snaps. Engine snaps run: games × snapsPerGame × (1 + 2 × draws). The defaults are 16 × 30 × 7 = 3,360
   * snaps (1,440 pairs): measured on a 32-team league at 39 s of one thread (57 s by the clock on a shared machine),
   * about a twelfth of what the season's own games take there (272 games × 1.7 s). It does not grow with the number of
   * teams. The error falls with the root of the pairs.
   */
  games: number;
  snapsPerGame: number;
  draws: number;
  /**
   * The bar (the usage film's own rule, `clearOf` in ../usage/learn.ts): a weight within `minZ` standard errors of zero
   * is what chance gives and counts for nothing; past it, by how far past. 2.5 where the film uses 2, because 264
   * weights are read at once (12 positions × 22 attributes): at 2 a dozen would pass by chance alone, at 2.5 about three.
   */
  minZ: number;
  /**
   * Seasons read together for a weight: the newest `pool` seasons measured under the same rules, each by the inverse
   * of its error squared. One season alone clears the bar only for the strongest attributes (measured: the decision
   * file), and what pays moves slowly unless the rules change, which starts the pool over. 1 = each season alone.
   */
  pool: number;
  /** Seasons of weights the league keeps (the history "jumping's weight at RB by season" is read from them). */
  keepSeasons: number;
  /** Overall points a point of EPA a snap is worth: the usage model's own number (`UsageConfig.ratings.pointsPerEpa`). */
  pointsPerEpa: number;
  /** The most an adjusted overall may sit from overall, in points (a wild weight cannot make a 40 into a 99). */
  maxPoints: number;
}

export const DEFAULT_ADJUSTED_CONFIG: AdjustedConfig = {
  step: { rating: 20, heightIn: 4, weightLb: 30 },
  games: 16,
  snapsPerGame: 30,
  draws: 3,
  minZ: 2.5,
  pool: 4,
  keepSeasons: 30,
  pointsPerEpa: DEFAULT_USAGE_CONFIG.ratings.pointsPerEpa,
  maxPoints: 25,
};
