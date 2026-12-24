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
   * A ball in the air to his man, who is running on to it: a defender behind him, within `rideYds`, stays on him and plays
   * through his hands, instead of running to where it comes down and slowing to wait there while his man goes by. 0 = he always goes.
   */
  rideYds: number;
  /** …and only while his man runs straight at that spot (cosine of the angle between). */
  rideCos: number;
}

// Scripted throws, 120 snaps each in man (lane off, then on): the slot's slant at 2.5 s 22.6 to 14.4 yds a snap, his corner
// route at 2.5 s 18.5 to 16.2; averaged over twelve throws 12.1 to 10.3 (Cover 1 12.4 to 11.0). Riding from in front (tried)
// gave up a ball he could have tipped: verticals to the tight end at 1.4 s went from 8 to 14.
export const DEFAULT_NEXT_MN_RECOVER: NextMnRecoverConfig = { enabled: true, afterMs: 1400, lostYds: 1.5, runShare: 0.8, factor: 1.12, perSpeed: 0.05, min: 1, max: 1.18, rideYds: 3, rideCos: 0.95 };
