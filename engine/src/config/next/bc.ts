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

/** Moves that flow into each other (`sim/next/bc_chain.ts`). */
export interface ChainConfig {
  /** A different contact move may follow once this share of the first one's length is over (its hop and shove done). */
  fromShare: number;
  /** Pressed up to this much too early, ms, it waits and goes on the first tick it can. */
  bufferMs: number;
  /** Moves that may be chained onto one fresh one; then the usual cooldown. */
  maxLinks: number;
  /** A chained move costs its stamina × this, slows him by only `slowShare` of what the move takes fresh, and its odds are × `chance`. */
  costFactor: number;
  slowShare: number;
  chance: number;
  /** The same move again in one carry: its odds × this for each time before, never under `repeatFloor`. */
  repeatFactor: number;
  repeatFloor: number;
  /** …and at that floor's far end (no surprise left) it takes this share of his speed on top of the move's own. */
  repeatSlow: number;
}

/** A change of pace: a jog of his own choosing, then full speed again, on a man standing in front of him. */
export interface HesitationConfig {
  /** A `pace` at or under this is a jog; held between `minMs` and `maxMs` and let go, it is a hesitation. */
  slowShare: number;
  minMs: number;
  maxMs: number;
  /** One hesitation every this long, ms. */
  againMs: number;
  /** The man it works on: the nearest free tackler this close, at least this square in front (cosine off his run). */
  rangeYds: number;
  minHeadOn: number;
  /** The chance a neutral man standing still freezes, less the faster he is moving (none at `fullYps`)… */
  chance: number;
  fullYps: number;
  /** …plus these times the carrier's rating deltas, minus these times the tackler's; at most `maxChance`. */
  carrier: Partial<Record<RatingKey, number>>;
  tackler: Partial<Record<RatingKey, number>>;
  maxChance: number;
  /** Frozen: his speed × this for this long, ms. */
  freezeSpeed: number;
  freezeMs: number;
  /** …and the carrier explodes out of his jog: at once up to this share of his top speed. */
  burstTo: number;
}

/** Reaching for the goal line or the line to gain (`sim/next/bc_reach.ts`). */
export interface ReachConfig {
  /** Whether the line to gain counts (off where there are no downs: lessons, Oklahoma Run). */
  sticks: boolean;
  /** The line must be this close ahead of him, yd. */
  rangeYds: number;
  /** The ball this far ahead of his body in the dive, yd, plus this per inch over his role's usual height. */
  armYds: number;
  armPerInch: number;
  /** How long he is in the air, ms, and at least how fast, yd/s. */
  diveMs: number;
  lungeYps: number;
  /** Running across, he still goes at least this much upfield (against 1 across). */
  minUpfield: number;
  /** Tackled with the ball out, he fumbles this many times likelier. */
  fumbleFactor: number;
  /** A truck press is a truck when a man this square in front (cosine) is this soon, ms; else, in range, a reach. */
  truckHeadOn: number;
  truckMs: number;
  /** An engine-run carrier dives this close to it, yd, with a tackler this soon, ms: this chance each tick of it. */
  aiYds: number;
  aiMs: number;
  aiChance: number;
  /** The line to gain counts from this down on (a dive ends the run). */
  sticksDown: number;
}

/** Covering the ball (`protect`): his body between others × `bodyShare`. */
export interface SkinnyConfig {
  bodyShare: number;
}

/** Ball carrier (lane BC of docs/away/queue.md). Stumbles, chained moves and change of pace. Off by default: with `enabled` false nothing here is read (another feature may still start a stumble). */
export interface NextBcConfig {
  enabled: boolean;
  stumble: StumbleConfig;
  chain: ChainConfig;
  pace: HesitationConfig;
  reach: ReachConfig;
  skinny: SkinnyConfig;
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
  // A juke (350 ms) can flow from 260 ms: its hop has just landed. Third move on: the usual cooldown. A move works as well
  // the tenth time in a carry as the first, chained or not (J, 2026-12-29); what tires him is `cost`.
  chain: { fromShare: 0.74, bufferMs: 250, maxLinks: 2, costFactor: 1.5, slowShare: 0.4, chance: 1, repeatFactor: 1, repeatFloor: 1, repeatSlow: 0 },
  // 0.65: just over the two-speed stick's jog (0.6).
  pace: {
    slowShare: 0.65, minMs: 150, maxMs: 700, againMs: 1500, rangeYds: 7, minHeadOn: 0.5, chance: 0.8, fullYps: 9,
    carrier: { agility: 0.15, elusiveness: 0.15 }, tackler: { awareness: 0.3 }, maxChance: 0.95,
    freezeSpeed: 0.25, freezeMs: 500, burstTo: 0.9,
  },
  // Arms and ball: about 0.9 yd on a 6-foot man lying out.
  reach: {
    sticks: true, rangeYds: 2.5, armYds: 0.9, armPerInch: 0.015, diveMs: 300, lungeYps: 5.5, minUpfield: 0.6, fumbleFactor: 5,
    truckHeadOn: 0.8, truckMs: 400, aiYds: 2.2, aiMs: 300, aiChance: 0.3, sticksDown: 3,
  },
  // At 0.6, with the traffic's slowing cut too, covering up all the way was the best play at every distance.
  skinny: { bodyShare: 0.9 },
};
