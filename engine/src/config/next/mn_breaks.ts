/**
 * Sharper routes (lane MN, `next.mn.breaks`; sim/next/mn_breaks.ts). A neutral route runner breaks a little crisper than
 * the base game, a good one plants and comes out at speed, a poor one rounds it off and drifts past the break. The stem
 * sells: over its last yards he leans away from the break, and a man defender (who sees him a reaction late) goes with it.
 * Everything lives in his path and this config, so the passer's projections stay exact.
 */
export interface NextMnBreaksConfig {
  enabled: boolean;
  /**
   * From the first break on: multipliers on his turn rate and acceleration, and the least share of his speed he slows to
   * in a cut (in place of `sim.cutSpeedFloor`). Each is `at` for a neutral route runner, plus `perRating` × his
   * route-running Δ (−1…1), held to `min`…`max`. They come on top of agility and `ratings.effects.routeRunning`.
   */
  cut: { turn: RatedNumber; accel: RatedNumber; speedFloor: RatedNumber };
  sell: {
    /** How far to the side of the break point he leans, in yards (0 = a straight stem). */
    leanYds: RatedNumber;
    /** The lean starts this far short of the break, in yards. */
    lastYds: number;
    /** Only a stem at least this deep sells anything, in yards (a slant, a drag or a 6-yard out has no time to). */
    minStemYds: number;
    /** Only breaks between these angles off the stem, in degrees: under it is a bend (seam, fade), over it a comeback. */
    minBreakDeg: number;
    maxBreakDeg: number;
    /** Only a man split at least this far from the ball, in yards: a tight end's lean crosses into the next zone's lane, and a deep half that swaps men on it is beaten every time (smash against Cover 2). */
    minSplitYds: number;
    /** He leans no nearer than this to a sideline, in yards. */
    sidelineYds: number;
  };
}

/** A number set by a rating: `at` when neutral, `perRating` more at the top and less at the bottom, held to `min`…`max`. */
export interface RatedNumber {
  at: number;
  perRating: number;
  min: number;
  max: number;
}

export const DEFAULT_NEXT_MN_BREAKS: NextMnBreaksConfig = {
  enabled: true,
  cut: {
    turn: { at: 1.1, perRating: 0.6, min: 0.6, max: 1.8 },
    accel: { at: 1.05, perRating: 0.3, min: 0.8, max: 1.4 },
    speedFloor: { at: 0.4, perRating: 0.2, min: 0.25, max: 0.7 },
  },
  sell: { leanYds: { at: 0.5, perRating: 0.7, min: 0, max: 1.2 }, lastYds: 4, minStemYds: 7, minBreakDeg: 20, maxBreakDeg: 110, minSplitYds: 6, sidelineYds: 1 },
};
