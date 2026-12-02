/**
 * The game screen's settings: the camera's shots, the pace of the flow between plays, the length of a game. Plain
 * data with documented defaults; the 3D layer and the rules read them, nothing is hard-coded in logic.
 */

/**
 * The camera is 3d_engine's broadcast rig (src/broadcast.js) framed by its football rule (kits/football/camera.js:
 * runs tight on the carrier, passes wide on the route tree until the throw, then the ball). These are the game's
 * own knobs on top.
 */
export interface CameraConfig {
  /** 'auto' is the rig's choice: behind the play on a portrait phone, the sideline on a landscape screen. */
  variant: 'auto' | 'sideline' | 'endzone' | 'behind';
  /** Ground kept in frame round the route tree, so the score bug and the controls don't cover it: yards behind the line and past the deepest route. */
  padBehindYds: number;
  padPastYds: number;
  /** Look this far ahead (seconds of the ball's flight) when following a pass. */
  ballLeadS: number;
}

export interface FlowConfig {
  /** Each team gets this many possessions; the game ends after the last. */
  drivesPerTeam: number;
  /** The result stays on screen this long before the play picker comes back, in ms. */
  resultHoldMs: number;
  /** The other team's plays run this many times faster than real time (you watch; Skip sims the rest). */
  theirSpeed: number;
  /** Between their plays, in ms (real time). */
  theirRestMs: number;
  /** Their drive gives up after this many plays (a safety net; the engine always ends a drive long before). */
  maxPlaysPerDrive: number;
  /** A big play gets the crowd on its feet: gains of at least this many yards. */
  bigPlayYds: number;
}

export interface ScreenConfig {
  /** Metres in a yard: the engine plays in yards, the 3D field is in metres. */
  yardM: number;
  camera: CameraConfig;
  flow: FlowConfig;
}

export const DEFAULT_SCREEN: ScreenConfig = {
  yardM: 0.9144,
  camera: { variant: 'auto', padBehindYds: 6, padPastYds: 4, ballLeadS: 0.35 },
  flow: { drivesPerTeam: 4, resultHoldMs: 1900, theirSpeed: 2.5, theirRestMs: 700, maxPlaysPerDrive: 40, bigPlayYds: 15 },
};
