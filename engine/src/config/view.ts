/**
 * What a renderer needs that the rules don't: ball heights and how long a
 * pose (throw, catch, tackle) is shown. Read only by `view/renderView.ts`.
 */
export interface ViewConfig {
  ball: {
    /** Height of the ball as it leaves the passer's hand, in yards. */
    releaseYds: number;
    /** Height where it's caught, in yards. */
    catchYds: number;
    /** Height while carried, in yards. */
    carryYds: number;
    /** Height of a dead ball on the ground, in yards. */
    groundYds: number;
    /** Gravity for the arc of a pass: peak = g·T²/8 above the line for a flight of T seconds, in yd/s². */
    gravityYdsPerS2: number;
  };
  /** The passer shows `throw` for this long after the ball leaves, in ms. */
  throwPoseMs: number;
  /** A receiver shows `catch` for this long after the catch, in ms. */
  catchPoseMs: number;
  /** Below this speed a player is standing, in yd/s. */
  standingSpeedYdsPerS: number;
}

export const DEFAULT_VIEW: ViewConfig = {
  ball: { releaseYds: 2, catchYds: 1.4, carryYds: 1.1, groundYds: 0.1, gravityYdsPerS2: 10.7 },
  throwPoseMs: 300,
  catchPoseMs: 300,
  standingSpeedYdsPerS: 0.3,
};
