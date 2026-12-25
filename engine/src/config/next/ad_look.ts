import type { CoverageType, Shell } from '../defense';

/**
 * Disguised shells and simulated pressure (lane AD): every number `sim/next/ad_look.ts` uses. It only builds config
 * layers from knobs the engine already has. The outer `next.ad.enabled` (default false) is the real switch.
 * Spots are yards: across from the ball (mirrored by side), and past the line of scrimmage.
 */
export interface AdLookConfig {
  enabled: boolean;
  /** No look with fewer yards to the goal than this (11 = none at or inside the 10). */
  minYardsToGoal: number;
  /** Chance of a look by yardage band (the bands are `defenseCaller`'s short and long yardage). */
  chance: { short: number; medium: number; long: number };
  /** The band's chance is multiplied by `passFloor + passScale × passShare`, then held to `maxChance`. */
  passFloor: number;
  passScale: number;
  maxChance: number;
  /** Relative pick weights among the looks the call and package allow. */
  weights: { mug: number; creeper: number; twoHigh: number; oneHigh: number };
  /** The shells a look can hide. Man calls show what they are: their men have to follow motion. */
  shells: Shell[];
  /** Keep the shown alignment until the snap (`defense.realign` off): else each man slides over his real job pre-snap. */
  holdLook: boolean;
  /** A moved man must end at least this far from every other defender, or the look is not used. */
  minSpacingYds: number;
  /** Both inside linebackers walk into the A gaps: `gapXYds` either side of the ball, `depthYds` off it. */
  mug: { gapXYds: number; depthYds: number };
  /**
   * On these calls (the underneath zone calls with no special jobs of their own) an end drops to a hook or a flat on his side (chosen by `flatChance`); a linebacker, or with none free a slot
   * corner, rushes instead, from his own spot. `sameSideChance`: the rusher comes from the dropping end's side. With `walkUp` he creeps
   * to `depthYds` off the ball, `outsideYds` outside the end on his side (off by default: measured worse against the run).
   */
  creeper: { coverages: CoverageType[]; flatChance: number; sameSideChance: number; walkUp: { depthYds: number; outsideYds: number } | null; hook: { x: number; y: number }; flat: { x: number; y: number } };
  /** One-high calls shown two-high: both safeties level. The one bound for the deep middle is `tieYds` deeper (the engine takes the deepest). */
  twoHigh: { depthYds: number; splitYds: number; tieYds: number };
  /** Two-deep calls shown one-high: one safety in the middle, one down; both then run to their halves. */
  oneHigh: { middleDepthYds: number; downXYds: number; downDepthYds: number };
  /** Mixed into the seed so these rolls are their own stream. */
  salt: number;
}

export const DEFAULT_AD_LOOK: AdLookConfig = {
  enabled: true,
  minYardsToGoal: 11,
  chance: { short: 0.05, medium: 0.25, long: 0.4 },
  passFloor: 0.5,
  passScale: 1,
  maxChance: 0.6,
  weights: { mug: 1, creeper: 1, twoHigh: 1, oneHigh: 1 },
  shells: ['zone', 'cover3', 'quarters'],
  holdLook: true,
  minSpacingYds: 1,
  mug: { gapXYds: 0.52, depthYds: 1.55 },
  creeper: { coverages: ['zone', 'cover3', 'quarters'], flatChance: 1, sameSideChance: 0, walkUp: null, hook: { x: 7, y: 5 }, flat: { x: 11, y: 5 } },
  twoHigh: { depthYds: 12.5, splitYds: 9, tieYds: 0.05 },
  oneHigh: { middleDepthYds: 13, downXYds: 7, downDepthYds: 9 },
  salt: 0x41444c4b,
};
