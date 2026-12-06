import type { OffenseRole } from './disk';
import type { LearnedChoice } from './learning';
import type { RatingKey } from './ratings';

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
  /** A lineman lined up further than this from the ball (yards, across; a designed line only) is a split blocker: downfield, not in the trenches. */
  splitReachYds: number;
  /** A blocker engages a rusher within (both radii + this), in yards. */
  engageMarginYds: number;
  /** Most blockers on one rusher (2 = a double team). */
  maxBlockersPerRusher: number;
  /**
   * A double team's second man stands beside the first: on a run on the side away from the hole (the carrier, or the
   * play's hole before the handoff), on a pass the side he came from, picked when he joins. On a run he moves over
   * only once the hole is more than `flipYds` across the block's line on his side, and he slides over at
   * `slideYdsPerS`, so he never flickers from side to side.
   */
  double: { flipYds: number; slideYdsPerS: number };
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
  /**
   * Rush moves (decision `rush`, config/learning.ts): when a blocker first engages an engine-run rusher in pass
   * protection he calls one for the play (a `LearnedChoice`: the model's `power` at `modelWeight`, `speed` and `bull` at
   * `otherPrior`, leaned by his record, which earns the snap's EPA negated). The pick is a side draw (`sideDraw`): it
   * spends none of the play's rolls, so a `power` call plays exactly as every rush did before. Each move, while he's
   * engaged: `ratingWeight` × (his `rating` Δ − the first blocker's Δ) is added to the matchup (`diff`, so to the shed
   * and the push alike), the shed rate is multiplied by `shedFactor` and the pocket push by `pushFactor` (when it
   * moves toward the passer). `enabled: false`: no call, every rush is `power`.
   */
  rushMoves: LearnedChoice & { enabled: boolean; moves: Record<'power' | 'speed' | 'bull', RushMove> };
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

/** One rush move's effect on his block (`LineConfig.rushMoves`). */
export interface RushMove {
  shedFactor: number;
  pushFactor: number;
  /** The rating this move is won with (`null` = none beyond the matchup), his against the blocker's. */
  rating: RatingKey | null;
  ratingWeight: number;
}

export const DEFAULT_LINE: LineConfig = {
  power: { passRush: 0.7, passBlock: 0.7, strength: 0.3 },
  protectors: ['OL'],
  splitReachYds: 8,
  engageMarginYds: 0.3,
  maxBlockersPerRusher: 2,
  double: { flipYds: 1, slideYdsPerS: 4 },
  doubleTeamWeight: 0.6,
  push: { baseYdsPerS: 0.35, perPowerYdsPerS: 0.8, collapseYdsPerS2: 0.25, maxYdsPerS: 3, minYdsPerS: -1, stopShortYds: 0.2 },
  // growthPerS2 0.03 (was 0.02): with the quicker ball (qb.ballSpeed 22) the QB got it out before the rush got home
  // (1.9 sacks a game in the realism batch, test/realism); 0.03 puts it back at about 2.2.
  shed: { basePerS: 0.01, growthPerS2: 0.03, perPower: 1.5, minFactor: 0.1, doubleTeamFactor: 0.35, freeMs: 600, burstYdsPerS: 5 },
  // `power` is the rush as it was. `speed` gets off more (×1.25) but around the man, so the pocket gives less (×0.6);
  // `bull` gets off less (×0.75) but walks the man back into the passer (×1.5). Their rating terms (0.3 a point of Δ)
  // let a fast rusher's speed rush and a strong one's bull rush win more. 3 vs 0: 91% power with no record.
  rushMoves: {
    enabled: true, priorTries: 12, modelWeight: 3, otherPrior: 0, leanPerEpa: 4, maxShift: 2.5,
    moves: {
      power: { shedFactor: 1, pushFactor: 1, rating: null, ratingWeight: 0 },
      speed: { shedFactor: 1.25, pushFactor: 0.6, rating: 'speed', ratingWeight: 0.3 },
      bull: { shedFactor: 0.75, pushFactor: 1.5, rating: 'strength', ratingWeight: 0.3 },
    },
  },
  sack: { marginYds: 0.2, chancePerTick: 0.6, perTackling: 0.3, perElusiveness: 0.3, missStunMs: 400, engagedReachYds: 1.6, engagedFactor: 0.1 },
};
