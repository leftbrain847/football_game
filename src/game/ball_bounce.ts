/**
 * A pass that hits the turf (the graphics pass, 2026-12-25): the drawn ball used to stop dead where it came down. It
 * hops on along its flight, each hop lower, tumbling, and comes to rest. Presentation only: the engine's ball is dead
 * where it landed and the next snap is from the old line either way. Pure.
 */
export interface BallBounceConfig {
  /** The share of its flight's ground speed it keeps off the first bounce. */
  keep: number;
  /** It rolls on no faster than this off the bounce, m/s (a bullet does not skid ten yards). */
  maxMps: number;
  /** Its ground speed dies away over this, s (e-folding). */
  slowS: number;
  /** The first hop's height, m, and how long a hop takes, s; each hop is `hopKeep` of the one before. */
  hopM: number;
  hopS: number;
  hopKeep: number;
  /** It tumbles end over end at this, rad per metre travelled. */
  spinRadPerM: number;
  /** After this, s, it lies still. */
  restS: number;
}

export const DEFAULT_BALL_BOUNCE: BallBounceConfig = { keep: 0.22, maxMps: 4.5, slowS: 0.45, hopM: 0.38, hopS: 0.34, hopKeep: 0.45, spinRadPerM: 5, restS: 1.6 };

/**
 * Where the ball is `tS` seconds after it hit the turf with ground speed `mps`: how far on along its flight (m), how
 * high off its resting height (m), and how far it has tumbled (rad). At rest after `restS`.
 */
export function ballBounce(tS: number, mps: number, c: BallBounceConfig = DEFAULT_BALL_BOUNCE): { along: number; up: number; spin: number } {
  const t = Math.min(Math.max(0, tS), c.restS);
  const v0 = Math.min(c.maxMps, Math.max(0, mps) * c.keep);
  const along = c.slowS > 0 ? v0 * c.slowS * (1 - Math.exp(-t / c.slowS)) : 0;
  let up = 0;
  if (c.hopS > 0 && tS < c.restS) {
    const n = Math.floor(t / c.hopS), u = t / c.hopS - n;
    up = c.hopM * Math.pow(c.hopKeep, n) * 4 * u * (1 - u);
    if (up < 0.01) up = 0;
  }
  return { along, up, spin: along * c.spinRadPerM };
}
