/**
 * The sandbox's limits, all in one place. Every range is a planned range widened `factor`× around today's median (J:
 * "triple your extremes proportionally"), clamped only where a value stops meaning anything: a weight, a height or a
 * time stays above zero, a rating doesn't go below nothing, a chance doesn't go past certain.
 */
export const SANDBOX_LIMITS = {
  /** How far past the planned ranges the sandbox reaches (J: 3×). */
  factor: 3,
  players: {
    heightIn: { planned: [54, 96] as [number, number], floor: 6 },
    weightLb: { planned: [100, 500] as [number, number], floor: 20 },
    /** Ratings: the 0–100 scale, widened (a 200 counts in the engine through `engine.overdrive`). */
    rating: { planned: [0, 100] as [number, number], floor: 0 },
  },
  /** What the engine is told when any shape reaches past today's: room for the widest bodies and ratings above. */
  engine: {
    /** Ratings past 100 count up to this many spans of (100 − 50) above neutral (a 225 at most). */
    overdrive: 3.5,
    /** Weight counts up to this many `body.lbPerUnit` units from a role's neutral (30 × 40 lb = 1,200 lb). */
    maxUnits: 30,
    /** The top of the franchise → engine rating map when ratings reach past 100. */
    ratingMapMax: 225,
  },
} as const;
