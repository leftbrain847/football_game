import type { OffenseRole } from './disk';

/**
 * The trenches on a pass play: linemen block rushers, rushers try to get to
 * the passer. Every engagement is resolved from the two sides' ratings (see
 * `sim/trenches.ts`); a rusher's "power" is
 * `passRush · Δpass rush + strength · Δstrength` (each Δ in −1…1, 0 = neutral),
 * a blocker's the same with pass block. `diff` = rusher power − blocking power.
 */
export interface LineConfig {
  /** Weights of the power score. */
  power: {
    /** Weight on the rusher's pass-rush rating. */
    passRush: number;
    /** Weight on the blocker's pass-block rating. */
    passBlock: number;
    /** Weight on strength, both sides. */
    strength: number;
  };
  /** Offense roles that pass-protect. */
  protectors: OffenseRole[];
  /** A blocker engages a rusher within (both radii + this), in yards. */
  engageMarginYds: number;
  /** Most blockers on one rusher (2 = a double team). */
  maxBlockersPerRusher: number;
  /** Each extra blocker adds this share of his own power to the block. */
  doubleTeamWeight: number;
  /** How fast an engaged pair moves toward the passer, in yd/s: `base + perPower · diff + collapse · seconds since the snap`, clamped. */
  push: {
    baseYdsPerS: number;
    perPowerYdsPerS: number;
    /** The pocket collapses: the push grows this much per second of the play. */
    collapseYdsPerS2: number;
    /** Fastest the pocket is driven back, in yd/s. */
    maxYdsPerS: number;
    /** Fastest a blocker drives a rusher away from the passer (negative), in yd/s. */
    minYdsPerS: number;
    /** An engaged pair stops this far from the passer (bodies touching), in yards. */
    stopShortYds: number;
  };
  /** Getting off the block: a chance per second, rolled every tick (seeded). */
  shed: {
    /** Chance per second at the snap for an even matchup. */
    basePerS: number;
    /** Grows this much per second of the play (blocks wear down). */
    growthPerS2: number;
    /** The rate is multiplied by `1 + perPower · diff` (floored at `minFactor`). */
    perPower: number;
    minFactor: number;
    /** A double team multiplies the rate by this. */
    doubleTeamFactor: number;
    /** After shedding, a rusher can't be blocked again for this long, in ms. */
    freeMs: number;
    /** He comes off the block already running at the passer at this speed, in yd/s (0 = from where the block left him). */
    burstYdsPerS: number;
  };
  /** A free rusher reaching the passer. */
  sack: {
    /** He can bring the passer down within (both radii + this), in yards. */
    marginYds: number;
    /** Chance per tick of contact that it's a sack, for neutral players. */
    chancePerTick: number;
    /** Added to that chance at a 100 tackling (taken off at 0). */
    perTackling: number;
    /** Taken off that chance at a 100 passer elusiveness (added at 0). */
    perElusiveness: number;
    /** A missed sack leaves the rusher stumbling this long, in ms. */
    missStunMs: number;
    /** A rusher still in a block reaches this much further (round his blocker), in yards… */
    engagedReachYds: number;
    /** …with his chance multiplied by this (0 = only free rushers sack). */
    engagedFactor: number;
  };
}

export const DEFAULT_LINE: LineConfig = {
  power: { passRush: 0.7, passBlock: 0.7, strength: 0.3 },
  protectors: ['OL'],
  engageMarginYds: 0.3,
  maxBlockersPerRusher: 2,
  doubleTeamWeight: 0.6,
  push: { baseYdsPerS: 0.35, perPowerYdsPerS: 0.8, collapseYdsPerS2: 0.25, maxYdsPerS: 3, minYdsPerS: -1, stopShortYds: 0.2 },
  // growthPerS2 0.03 (was 0.02): with the quicker ball (qb.ballSpeed 22) the QB got it out before the rush got home
  // (1.9 sacks a game in the realism batch, test/realism); 0.03 puts it back at about 2.2.
  shed: { basePerS: 0.01, growthPerS2: 0.03, perPower: 1.5, minFactor: 0.1, doubleTeamFactor: 0.35, freeMs: 600, burstYdsPerS: 5 },
  sack: { marginYds: 0.2, chancePerTick: 0.6, perTackling: 0.3, perElusiveness: 0.3, missStunMs: 400, engagedReachYds: 1.6, engagedFactor: 0.1 },
};
