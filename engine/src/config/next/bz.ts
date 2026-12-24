/**
 * Every body size (lane BZ of docs/away/queue.md): very small and very big players that move and hit like it.
 *
 * The laws only start past `ordinary`, a band wide enough for any real player: a man inside it plays exactly as he
 * does with this off, and each effect grows smoothly from the band's edge. So a man's size here is two shares: his
 * height and his weight over (or under) the nearest edge, 1 inside the band. A 13 ft man is 156/84 = 1.86 tall, a
 * 1,500 lb one 3.95 heavy; a 1 ft man is 0.19, a 100 lb one 0.67. "Log" strengths below are per natural log of those
 * shares (ln 3.95 = 1.37), and chances move on the log-odds scale, so none ever leaves 0–1.
 *
 * Off by default: with `enabled` false nothing here is read.
 */
export interface NextBzConfig {
  enabled: boolean;
  /** Sizes that play exactly as before. */
  ordinary: { heightIn: { min: number; max: number }; weightLb: { min: number; max: number } };
  /**
   * How he moves. `load` is his weight share over his height share to the `loadHeightPower` (never under 1): how much
   * he carries for his frame, so a lean giant is quick and a 6 ft, 1,500 lb man is not. Powers of the shares; the
   * product is held to `min`–`max`.
   */
  move: {
    loadHeightPower: number;
    speed: { height: number; load: number; min: number; max: number };
    accel: { height: number; load: number; min: number; max: number };
    turn: { height: number; load: number; min: number; max: number };
  };
  /** The room he takes up: his ordinary radius × √(weight share / height share), at most half his height and `maxRadiusYds`. */
  room: { maxRadiusYds: number };
  /** Arms (tackles, sacks): their reach × his height share to this power. */
  armPower: number;
  /** Catch: reach × his height share to `reachPower` (at least `minScale`); the jump ball's score per log of height. */
  catch: { reachPower: number; minScale: number; highPointPerLog: number };
  /** Mass past the usual clamp (`body.maxUnits`), in units per log of weight: blocks, contact moves. */
  massUnitsPerLog: number;
  /**
   * A block's shed rate × e^(`shedPerLog` × log of the rusher's bulk / his blockers' average bulk). Bulk is a man's
   * weight share, and for a small man × his height share to `perSmallHeightLog` (nothing to lean on).
   */
  block: { shedPerLog: number; perSmallHeightLog: number };
  /**
   * Log-odds of a tackle or sack per log of (tackler's weight share / carrier's), and per log of a small tackler's
   * height share (he only gets the ankles).
   */
  tackle: { perWeightLog: number; perSmallHeightLog: number };
  /** Yards he falls on for at the tackle: per log of (his weight share / the tackler's), and per yard he is over the band (he is longer lying down). At most `maxYds` more, either way. */
  fall: { perWeightLog: number; perTallYd: number; maxYds: number };
  /** A beaten man's shove × the weight shares' ratio to `power`, held to `min`–`max`. */
  shove: { power: number; min: number; max: number };
  /** Log-odds of a hurdle per log of (carrier's height share / tackler's). */
  hurdlePerLog: number;
  /** A pass batted at the line: a defender over the passer by more than `freeIn` inches, close and in the lane, gets one roll. */
  bat: { freeIn: number; perInch: number; maxChance: number; reachYds: number; laneDeg: number };
}

export const DEFAULT_NEXT_BZ: NextBzConfig = {
  enabled: false,
  ordinary: { heightIn: { min: 64, max: 84 }, weightLb: { min: 150, max: 380 } },
  move: {
    loadHeightPower: 1.5,
    // Legs: top speed goes with about the square root of leg length, a little less for a man who has to turn and stop.
    speed: { height: 0.4, load: -0.45, min: 0.4, max: 1.2 },
    accel: { height: -0.15, load: -0.35, min: 0.5, max: 1.3 },
    turn: { height: -0.3, load: -0.2, min: 0.5, max: 1.5 },
  },
  room: { maxRadiusYds: 0.85 },
  armPower: 1,
  catch: { reachPower: 0.8, minScale: 0.25, highPointPerLog: 1.2 },
  massUnitsPerLog: 2,
  block: { shedPerLog: 1.5, perSmallHeightLog: 0.6 },
  tackle: { perWeightLog: 1.8, perSmallHeightLog: 0.6 },
  fall: { perWeightLog: 1, perTallYd: 0.5, maxYds: 2.5 },
  shove: { power: 0.6, min: 0.15, max: 2.5 },
  hurdlePerLog: 2,
  bat: { freeIn: 24, perInch: 0.008, maxChance: 0.5, reachYds: 2.5, laneDeg: 25 },
};
