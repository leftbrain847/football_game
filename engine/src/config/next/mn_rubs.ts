/**
 * Rubs (lane MN, `next.mn.rubs`; sim/next/mn_rubs.ts). In man coverage, when another receiver's route crosses between a
 * defender and his man, the defender has to get round him: he loses a step, or he and the man covering that receiver
 * trade assignments on the run. Nobody on offense does anything but run his route, so there is nothing here to flag.
 * Bodies already bump (`body.collision`); this is the time it takes to pick a way through traffic.
 */
export interface NextMnRubsConfig {
  enabled: boolean;
  /** The traffic: a receiver on his route within `nearYds` of the defender, no further than `wideYds` off the line from him to his man, with his man no further than `manYds` beyond. */
  nearYds: number;
  wideYds: number;
  manYds: number;
  /** The two routes cross by at least this many degrees, and both men run at least `minSpeed` yd/s (two verticals side by side don't rub anyone). */
  crossDeg: number;
  minSpeed: number;
  /** Going round: his speed × `slow` for `ms`, less `perAwareness` and `perCoverage` of it for a rating Δ of 1, held to `minMs`…`maxMs`. Then `againMs` before traffic can catch him again. */
  round: { slow: number; ms: number; perAwareness: number; perCoverage: number; minMs: number; maxMs: number; againMs: number };
  /**
   * Trading men instead: only with the defender on that receiver, within `apartYds` of him and no more than `worseYds`
   * further from the new man than he was himself. The chance is `chance` + `perAwareness` × the two men's average awareness Δ, held to 0…`max`.
   */
  trade: { apartYds: number; worseYds: number; chance: number; perAwareness: number; max: number };
}

// About 0.6 yd lost by an average man. A harder rub (0.55 for 300 ms, 1.7 yds) took slants in man from 6.3 to 9.5 yds a play.
export const DEFAULT_NEXT_MN_RUBS: NextMnRubsConfig = {
  enabled: true,
  nearYds: 2,
  wideYds: 1.1,
  manYds: 7,
  crossDeg: 40,
  minSpeed: 3,
  round: { slow: 0.75, ms: 250, perAwareness: 0.35, perCoverage: 0.25, minMs: 100, maxMs: 400, againMs: 1000 },
  trade: { apartYds: 5, worseYds: 1.5, chance: 0.35, perAwareness: 0.35, max: 0.7 },
};
