/**
 * Height in play (`body.height`): what being taller or shorter than his role's neutral body does. Every effect is per
 * inch from that neutral height (clamped to ±`maxInches`) and every strength is 0 by default, so an untouched game
 * plays exactly as before (and makes no extra random rolls). `HEIGHT_FULL` is one sensible set of strengths, the "1×"
 * the sandbox scales.
 *  - catch: reach for a ball (share of his catch radius per inch);
 *  - highPoint: the jump ball (contest score per inch);
 *  - bat: a defender at the line taller than the passer gets a hand on a throw;
 *  - leverage: a taller carrier carries his centre of mass higher, so he's easier to bring down (and a taller tackler
 *    tackles a little worse); tackle chance per inch of (carrier − tackler);
 *  - stride: top speed (share per inch).
 */
export interface HeightConfig {
  /** Inches either way that count. */
  maxInches: number;
  catchPerInch: number;
  highPointPerInch: number;
  bat: {
    /** Chance per inch a defender is taller than the passer (none when he isn't). */
    perInch: number;
    /** Only defenders this close to the passer, in yards… */
    reachYds: number;
    /** …and within this many degrees of the throw's line. */
    laneDeg: number;
    /** The most any one defender bats, per throw. */
    maxChance: number;
  };
  leveragePerInch: number;
  stridePerInch: number;
  /** The smallest a scale gets (a very short player still has some reach and some speed). */
  minScale: number;
}

export const DEFAULT_HEIGHT: HeightConfig = {
  maxInches: 72,
  catchPerInch: 0,
  highPointPerInch: 0,
  bat: { perInch: 0, reachYds: 2.5, laneDeg: 25, maxChance: 0.6 },
  leveragePerInch: 0,
  stridePerInch: 0,
  minScale: 0.1,
};

/** The strengths at "1×": a 6'8" receiver reaches about a sixth further than a 6'0" one; a 6'6" lineman bats a throw from a 6'0" passer about one in twelve when he's in the lane. */
export const HEIGHT_FULL = { catchPerInch: 0.02, highPointPerInch: 0.04, batPerInch: 0.012, leveragePerInch: 0.0015, stridePerInch: 0.006 } as const;
