/**
 * Per-player ratings, 0–100. Every field is optional: a missing rating is
 * `RatingsConfig.neutral` (50), and a player with `{}` plays exactly like the
 * role defaults. This is the hook for scouting and franchise depth: sim logic
 * reads ratings only through `sim/ratings.ts`, never special-cases a player.
 *
 * What each rating does (the size of each effect is in `RatingsConfig.effects`):
 */
export interface Ratings {
  /** Top speed (`DiskParams.maxSpeed`). */
  speed: number;
  /** How fast he gets up to speed and stops (`DiskParams.accel`). */
  acceleration: number;
  /** How sharply he turns (`DiskParams.turnRate`). */
  agility: number;
  /** Raw power: part of every engagement (pass protection, pass rush) and of tackling. */
  strength: number;
  /** Holding up a pass rusher (offensive line, backs and tight ends in protection). */
  passBlock: number;
  /** Moving a defender on a run play (read by run blocking). */
  runBlock: number;
  /** Beating a pass block: pushing the pocket and shedding the blocker. */
  passRush: number;
  /** Getting off a run block (read by run defense). */
  blockShedding: number;
  /** Finishing a tackle or a sack. */
  tackling: number;
  /** Catching: added to the receiver's contest score. */
  hands: number;
  /** Crisp cuts: turn rate while running a route. */
  routeRunning: number;
  /** Playing the ball in coverage: added to the defender's contest score. */
  coverage: number;
  /** Reading the play: a defender's reaction delay shrinks as it rises. */
  awareness: number;
  /** Ball speed. */
  throwPower: number;
  /** Throw scatter (higher = tighter). */
  throwAccuracy: number;
  /** Holding on to the ball (fumbles, when they are on). */
  ballSecurity: number;
  /** Making a tackler miss. */
  elusiveness: number;
  /** Kicker / punter: distance (field-goal range, punt length). */
  kickPower: number;
  /** Kicker / punter: hitting it true (field-goal and extra-point make chance). */
  kickAccuracy: number;
  /** Getting off the ground. Nothing in the sim reads it yet; the hurdle (`moves.moves.hurdle.carrier`, the AI's lean to it) is first (docs/decisions/jumping.md). */
  jumping: number;
}

export type RatingKey = keyof Ratings;

export const RATING_KEYS: readonly RatingKey[] = [
  'speed',
  'acceleration',
  'agility',
  'strength',
  'passBlock',
  'runBlock',
  'passRush',
  'blockShedding',
  'tackling',
  'hands',
  'routeRunning',
  'coverage',
  'awareness',
  'throwPower',
  'throwAccuracy',
  'ballSecurity',
  'elusiveness',
  'kickPower',
  'kickAccuracy',
  'jumping',
];

/**
 * How far each rating moves the sim. A rating is turned into `delta` =
 * `(rating − neutral) / (max − neutral)`, so −1 at 0, 0 at neutral, +1 at max.
 * Multipliers are `1 + effect · delta` (a 100 is `1 + effect`, a 0 is `1 − effect`);
 * additive effects add `effect · delta`.
 */
export interface RatingEffects {
  /** Top speed multiplier at the extremes (0.12 = ±12%). */
  speed: number;
  /** Acceleration multiplier. */
  acceleration: number;
  /** Turn-rate multiplier. */
  agility: number;
  /** Extra turn-rate multiplier while running a route. */
  routeRunning: number;
  /** Added to a receiver's contest attribute. */
  hands: number;
  /** Added to a defender's contest attribute. */
  coverage: number;
  /** Reaction-delay divisor (0.4 = a 100 reacts in 1/1.4 of the time, a 0 in 1/0.6). */
  awareness: number;
  /** Ball-speed multiplier. */
  throwPower: number;
  /** Throw-error divisor. */
  throwAccuracy: number;
}

export interface RatingsConfig {
  /** The rating every missing field takes; plays exactly like the role defaults. */
  neutral: number;
  /** Top of the scale. */
  max: number;
  /**
   * How far past `max` a rating may still count, in spans of `max − neutral` (1, the standard: nothing above `max`
   * counts; 3: a 200 counts as three times a 100's edge over neutral). Only the sandbox raises it.
   */
  overdrive?: number;
  /**
   * How far below 0 a rating may still count, in spans of `neutral` (1, the standard: nothing below 0 counts; 2: a −50
   * counts as twice a 0's deficit). Only the sandbox lowers ratings past 0. With it set, every rating multiplier is held
   * at `minFactor` or more.
   */
  underdrive?: number;
  /** The smallest a rating multiplier may be when `underdrive` is set. */
  minFactor?: number;
  effects: RatingEffects;
}

export const DEFAULT_RATINGS: RatingsConfig = {
  neutral: 50,
  max: 100,
  effects: {
    speed: 0.12,
    acceleration: 0.2,
    agility: 0.2,
    routeRunning: 0.25,
    hands: 0.2,
    coverage: 0.2,
    awareness: 0.4,
    throwPower: 0.2,
    throwAccuracy: 0.5,
  },
};
