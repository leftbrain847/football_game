/**
 * Press and trail (lane MN, item 15; `sim/next/mn_press.ts`). Before the snap a man defender on a split receiver may walk
 * up and press; at the snap they fight once at the line and somebody wins it. After it a presser plays with
 * leverage (inside; outside a slot when a free safety is inside to help) and rides the hip of a man who is past him; one playing off covers as he always has.
 * Every roll is a side draw: the play's own rolls are untouched.
 */
export interface MnPressConfig {
  enabled: boolean;
  /**
   * What the defense's man calls do: `auto` rolls each defender's press by `odds`; `press` and `off` are the call for all
   * of them (a coach's, or a person's at the line). The jam itself is physical: anyone lined up on his man in `reach`
   * gets it, however he came to stand there.
   */
  call: 'auto' | 'press' | 'off';
  /**
   * Chance a defender presses on `auto`: `base`, `short` more with `shortYds` or fewer to go, `long` less with `longYds`
   * or more, `perCoverage` × his coverage Δ, less `perSpeed` × how much faster the receiver is (speed Δ to speed Δ, only when he is), `offLine` less on a man standing more than `offLineYds` behind the line (a slot), held to `min`…`max`.
   */
  odds: { base: number; short: number; shortYds: number; long: number; longYds: number; perCoverage: number; perSpeed: number; offLine: number; offLineYds: number; min: number; max: number };
  /** Only on a receiver at least this far from the ball across the field, and no further than `offLineYds` behind the line. */
  split: { minYds: number; offLineYds: number };
  /** Where a presser stands: yards past the line. */
  depthYds: number;
  /** A presser's yards off his man's nose to the leverage side until they meet (before the snap he is head up). */
  leverageYds: number;
  /** Who can jam at the snap: a man defender no deeper than `depthYds` past the line and within `acrossYds` of his man. */
  reach: { depthYds: number; acrossYds: number };
  /** The fight: when they are within `contactYds`, no later than `windowMs` after the snap and no deeper than `maxDepthYds`. */
  contactYds: number;
  windowMs: number;
  maxDepthYds: number;
  /**
   * Who wins. Edge = `perCoverage` × his coverage Δ + `perStrength` × (his strength Δ − the receiver's) − `perRouteRunning` ×
   * the receiver's route-running Δ − `perAgility` × the receiver's agility Δ + `perSizeUnit` ×
   * how much heavier he is for his job than the receiver is for his (`body.lbPerUnit` units; at most `maxSize` either way). A clean jam: `jam` + edge; the receiver slips it: `beat` − edge
   * (each held to 0.03…0.94, the pair to 1); the rest is a draw.
   */
  fight: { jam: number; beat: number; perCoverage: number; perStrength: number; perRouteRunning: number; perAgility: number; perSizeUnit: number; maxSize: number };
  /**
   * What it costs. The receiver keeps `keep` of his speed and is held `holdMs` (his route starts that much later);
   * then for `offMs` he is off his stride, at `offAccel` × his acceleration.
   */
  jammed: { keep: number; holdMs: number; offMs: number; offAccel: number };
  draw: { keep: number; holdMs: number; offMs: number; offAccel: number };
  /** A presser who won or drew keeps his body in the way (no right of way for the receiver) up to this many yards past the line: legal contact ends there. */
  wallYds: number;
  /** The receiver slips it: the defender lunges at air and stumbles this long (a missed tackle's speed). */
  beaten: { stumbleMs: number };
  /**
   * A man who pressed, once his receiver is level with him or past him: he rides `behindYds` behind his hip on the leverage side
   * (`hipYds`) instead of trying to get back over the top, and if he is further than `lostYds` away runs to where they
   * meet. His back is to the ball: he sees a throw no sooner than `ballReactMs`. A presser who won or drew at the line
   * and is within `feelYds` feels a break after `feelMs`, not the read of a man playing off,
   * and once his man is going (`driveFrom` yd/s) runs at up to `drive` × that speed to stay with him as he speeds up.
   */
  trail: { behindYds: number; hipYds: number; lostYds: number; ballReactMs: number; feelMs: number; feelYds: number; driveFrom: number; drive: number };
}

export const DEFAULT_MN_PRESS: MnPressConfig = {
  enabled: true,
  call: 'auto',
  odds: { base: 0.4, short: 0.2, shortYds: 3, long: 0.2, longYds: 11, perCoverage: 0.2, perSpeed: 0.4, offLine: 0.2, offLineYds: 1.6, min: 0.05, max: 0.85 },
  split: { minYds: 6, offLineYds: 2.4 },
  depthYds: 1.6,
  leverageYds: 0.5,
  reach: { depthYds: 2.75, acrossYds: 1.75 },
  contactYds: 1.7,
  windowMs: 900,
  maxDepthYds: 4,
  fight: { jam: 0.34, beat: 0.3, perCoverage: 0.3, perStrength: 0.12, perRouteRunning: 0.28, perAgility: 0.1, perSizeUnit: 0.12, maxSize: 0.45 },
  jammed: { keep: 0.2, holdMs: 300, offMs: 1000, offAccel: 0.55 },
  draw: { keep: 0.6, holdMs: 100, offMs: 500, offAccel: 0.75 },
  wallYds: 5,
  beaten: { stumbleMs: 500 },
  trail: { behindYds: 0.6, hipYds: 0.8, lostYds: 3, ballReactMs: 300, feelMs: 150, feelYds: 2.5, driveFrom: 1.5, drive: 2 },
};
