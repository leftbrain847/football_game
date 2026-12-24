/**
 * Recovery (lane MN, `next.mn.recover`; sim/next/mn_recover.ts). A man defender who has lost a step gets some of it back:
 * a receiver running a long, straight line eases while he looks for the ball, and the man behind him doesn't.
 */
export interface NextMnRecoverConfig {
  enabled: boolean;
  /** Makes up ground once his man has run on for `afterMs` since the snap and is at least `lostYds` away, at `runShare` or more of his top speed. */
  afterMs: number;
  lostYds: number;
  runShare: number;
  /** His speed × this for an average man, plus `perSpeed` × his speed Δ over his man's (held to `min`…`max`). */
  factor: number;
  perSpeed: number;
  min: number;
  max: number;
  /**
   * A ball in the air to his man, who is running on to it: within `rideYds` of him the defender stays on him and plays
   * through his hands, instead of running to where it comes down and slowing to wait there while his man goes by. 0 = he always goes.
   */
  rideYds: number;
}

// 1.12 (150 snaps each in man, a scripted throw 2.5 s after the snap to the slot man): slants 31.4 to 24.8 yds a snap, smash 26.3 to 19.8;
// A throw on time (slants at 1.8 s, verticals at 1.4 s) moves by a yard or less.
export const DEFAULT_NEXT_MN_RECOVER: NextMnRecoverConfig = { enabled: true, afterMs: 1400, lostYds: 1.5, runShare: 0.8, factor: 1.12, perSpeed: 0.05, min: 1, max: 1.18, rideYds: 3 };
