/**
 * Ball-flight physics (`qb.flight`; absent, the standard: the engine's calibrated flight, untouched). The engine times
 * a pass as distance over the arm's ball speed, calibrated in ordinary air at Earth's gravity. These three dials move
 * it away from there, each as a factor on that calibrated flight, so the standard values give exactly 1:
 *  - gravity: a throw keeps its arc (each style its own launch angle), so its time aloft goes as 1/√g, and the arm's
 *    longest throw (`rangeYds` at the standard) as 1/g; past it the ball comes down short;
 *  - air: drag in thicker air slows the ball over its flight (time × (e^{kd} − 1)/(kd), k = `dragPerYd` × (air − 1));
 *    0 is no air at all (a faster ball, and no wind can push it);
 *  - spiral: a tight spiral holds its line (less scatter, less wind push); a wobbler sprays.
 * Wind's push on kicks lives with the wind (`qb.wind.kick`).
 */
export interface FlightConfig {
  /** yd/s². The standard, `FLIGHT_STANDARD.gravity`, is Earth's 9.81 m/s². */
  gravityYdsPerS2: number;
  /** Air density against the standard (1). */
  air: number;
  /** Spiral quality against a normal spiral (1). */
  spiral: number;
}

/** The standard values and the model's constants. */
export const FLIGHT_STANDARD = {
  gravity: 10.73,
  air: 1,
  spiral: 1,
  /** Extra drag per yard for each unit of air past the standard. */
  dragPerYd: 0.006,
  /** The arm's longest throw at the standard gravity, at a neutral arm (scaled by the arm), in yards. */
  rangeYds: 75,
  /** Scatter scales by 1 + this × (1/spiral − 1), held to at least `minScatter`. */
  spiralScatter: 1,
  minScatter: 0.2,
  /** Wind push scales by (1/spiral)^this (and by the air). */
  spiralWind: 0.5,
  /** The smallest spiral and gravity the model reads (a 0 would divide by zero). */
  minSpiral: 0.05,
  minGravity: 0.05,
} as const;
