/** Fixed-timestep simulation parameters. */
export interface SimConfig {
  /** Length of one engine tick in ms. */
  tickMs: number;
  /** When true, a disk keeps its pre-snap motion velocity as its route begins. */
  motionCarriesMomentum: boolean;
  /** Fraction of normal velocity kept when bouncing off a sideline or end line (0–1). */
  boundaryRestitution: number;
  /** Fraction of backward velocity kept when an offense disk hits the LOS from downfield (0 = dead stop). */
  losWallRestitution: number;
  /** Hard cap on a play's length, measured from the snap, in ms. */
  maxPlayDurationMs: number;
  /** Time from snap until the QB is forced to get rid of the ball, in ms: a backstop (the pass rush is the real clock). */
  pocketTimerMs: number;
  /** A waypoint counts as reached when the disk centre is within this many yards. */
  arriveRadiusYds: number;
  /** Lowest fraction of target speed a disk slows to when cutting 90° or more (0–1). */
  cutSpeedFloor: number;
  /** Pre-snap clearance between a disk's edge and the LOS, in yards (half the neutral zone). */
  losGapYds: number;
  /** Speeds below this (yd/s) count as at rest: the disk may face any direction instantly. */
  restSpeedEpsilon: number;
}

export const DEFAULT_SIM: SimConfig = {
  tickMs: 50,
  motionCarriesMomentum: true,
  boundaryRestitution: 0.6,
  losWallRestitution: 0,
  maxPlayDurationMs: 8000,
  pocketTimerMs: 5000,
  arriveRadiusYds: 0.5,
  cutSpeedFloor: 0.35,
  losGapYds: 0.25,
  restSpeedEpsilon: 0.05,
};
