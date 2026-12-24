import type { RatingKey } from '../ratings';

/**
 * Stumbles (`sim/next/bc_stumble.ts`). A free tackler who misses, or a man the carrier ran over or stiff-armed, can knock
 * him off balance. `balance` runs 0–1: it starts at `start` less how hard the hit was, drains at `fallPerS`, and comes
 * back with his ratings and the stick. At 1 he has his feet under him; at 0 he goes down where he falls.
 */
export interface StumbleConfig {
  /**
   * A tackle that would have held but only clips him (`glances`): he keeps his feet for now, and stumbles. The chance
   * for a tackler at the very end of his reach (none inside `glanceFromReach` of it, a straight line between), from
   * square in front…
   */
  glance: number;
  /** …plus this from straight behind (half from the side)… */
  glanceBehind: number;
  /** …plus these weights times the carrier's rating deltas (−1 at 0, +1 at 100). */
  glanceRatings: Partial<Record<RatingKey, number>>;
  glanceFromReach: number;
  /** Chance a free tackler's miss sends him stumbling: this for a neutral man hit square… */
  chance: number;
  /** …plus this from straight behind (none from square in front, half from the side)… */
  chanceBehind: number;
  /** …plus this for a dive at his feet… */
  chanceDive: number;
  /** …minus this per `body.lbPerUnit` the carrier outweighs the tackler by… */
  chancePerWeightUnit: number;
  /** …minus these weights times his rating deltas (−1 at 0, +1 at 100), kept between `minChance` and `maxChance`. */
  chanceRatings: Partial<Record<RatingKey, number>>;
  minChance: number;
  maxChance: number;
  /** The chance after a contact move that beat its man, when the two bodies meet (moves not listed: never). */
  afterMove: Partial<Record<'truck' | 'stiffArm', number>>;
  /** Balance as it starts, before the hit's `severity` (0–1) takes up to `severityCost` of it. */
  start: number;
  severityCost: number;
  /** Another miss while he is stumbling takes this much balance. */
  hitAgainCost: number;
  /** Balance lost a second with no help… */
  fallPerS: number;
  /** …and lost on top at his full speed (slower is steadier). */
  fallAtSpeedPerS: number;
  /**
   * The stick (a carrier a person drives): balance gained a second with the stick held the way he is lurching (his feet
   * run under him), none across it, and the same lost pulling straight against it.
   */
  stickPerS: number;
  /** The stick let go: he helps himself this much (−1–1), as if it were held that well. */
  idleStick: number;
  /**
   * An engine-run carrier's own feet, as if he held the stick this well (−1–1): this, plus his awareness delta times
   * `aiPerAwareness`, give or take `aiSpread` (one seeded draw a stumble).
   */
  aiStick: number;
  aiPerAwareness: number;
  aiSpread: number;
  /** Balance gained a second per rating delta. */
  ratingsPerS: Partial<Record<RatingKey, number>>;
  /** At balance 0 his top speed is multiplied by this (1 at full balance, straight line between). */
  speedAtZero: number;
  /** His turn rate while he stumbles is multiplied by this: a hard cut has to wait. */
  turnScale: number;
  /** The hit: his speed is multiplied by this at once, and he is thrown this many yd/s away from the tackler, across his line. */
  hitSpeedKeep: number;
  lurchYps: number;
  /**
   * The way he lurches: his run plus this much of the shove across it, plus `leanPerSeverity` × the hit's severity. A
   * brush leans him mostly on along his run (keep running); a hard hit throws him wide, and only going with it saves him.
   */
  leanAcross: number;
  leanPerSeverity: number;
  /** While he stumbles tackles on him and fumbles are this many times likelier. */
  tackleFactor: number;
  fumbleFactor: number;
  /** Going down on his own he falls this far ahead at full speed, yd (forward progress; the goal line counts). */
  fallYds: number;
  /** After he recovers, no new stumble for this long, ms. */
  graceMs: number;
}

/** Ball carrier (lane BC of docs/away/queue.md). Stumbles, chained moves and change of pace. Off by default: with `enabled` false nothing here is read (another feature may still start a stumble). */
export interface NextBcConfig {
  enabled: boolean;
  stumble: StumbleConfig;
}

export const DEFAULT_NEXT_BC: NextBcConfig = {
  enabled: false,
  // First numbers, by feel: a light stumble the stick saves in about half a second, a hard one that takes him down in
  // about the same when nobody helps. How often each happens is measured in engine/test/next/bc_stumble.test.ts.
  stumble: {
    glance: 0.16, glanceBehind: 0.14, glanceRatings: { agility: 0.08, strength: 0.08 }, glanceFromReach: 0.6,
    chance: 0.3, chanceBehind: 0.2, chanceDive: 0.15, chancePerWeightUnit: 0.05,
    chanceRatings: { agility: 0.12, strength: 0.12 }, minChance: 0.05, maxChance: 0.75,
    afterMove: { truck: 0.25, stiffArm: 0.12 },
    start: 0.75, severityCost: 0.5, hitAgainCost: 0.35,
    fallPerS: 0.9, fallAtSpeedPerS: 0.4, stickPerS: 3, idleStick: 0.25, aiStick: 0.55, aiPerAwareness: 0.2, aiSpread: 0.45,
    ratingsPerS: { agility: 0.5, strength: 0.25 },
    speedAtZero: 0.6, turnScale: 0.4, hitSpeedKeep: 0.9, lurchYps: 1.6, leanAcross: 0.6, leanPerSeverity: 2.6,
    tackleFactor: 1.15, fumbleFactor: 1.5, fallYds: 1, graceMs: 500,
  },
};
