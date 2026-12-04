/**
 * The sandbox's limits, all in one place. Every range is a planned range widened `factor`× around today's median (J:
 * "triple your extremes proportionally"), clamped only where a value stops meaning anything: a weight, a height or a
 * time stays above zero, a rating no further below nothing than the engine can play, a chance never past certain.
 */
export const SANDBOX_LIMITS = {
  /** How far past the planned ranges the sandbox reaches (J: 3×). */
  factor: 3,
  players: {
    heightIn: { planned: [54, 96] as [number, number], floor: 6 },
    weightLb: { planned: [100, 500] as [number, number], floor: 20 },
    /**
     * Ratings: the 0–100 scale, widened (a 200 counts in the engine through `engine.overdrive`, a −40 through
     * `engine.underdrive`). The floor is as far below nothing as the engine can still play: every rating multiplier stays
     * positive there.
     */
    rating: { planned: [0, 100] as [number, number], floor: -50, ceiling: 250 },
  },
  /** What the engine is told when any shape reaches past today's: room for the widest bodies and ratings above. */
  engine: {
    /** Ratings past 100 count up to this many spans of (100 − 50) above neutral (a 250 at most). */
    overdrive: 4,
    /** Ratings below 0 count down to this many spans of 50 below neutral (a −50 at most). */
    underdrive: 2,
    /** Weight counts up to this many `body.lbPerUnit` units from a role's neutral (30 × 40 lb = 1,200 lb). */
    maxUnits: 30,
    /** The top and bottom of the franchise → engine rating map when ratings reach past 100 or below 0. */
    ratingMapMax: 250,
    ratingMapMin: -50,
  },
} as const;
