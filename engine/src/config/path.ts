/** One waypoint, in yards relative to the disk's position when its path starts. */
export interface Waypoint {
  /** Lateral offset. For mirrored paths, positive = toward the disk's nearest sideline. */
  dx: number;
  /** Downfield offset (positive = toward the far end line). */
  dy: number;
  /** Fraction of the disk's max speed to use while heading to this waypoint (default 1). */
  speed?: number;
  /** Earliest path-elapsed time (ms) the disk may turn toward this waypoint; until then it keeps its heading. */
  breakAtMs?: number;
}

export const PATH_ENDS = ['stop', 'continue'] as const;
/** What a disk does after its last waypoint: settle, or keep running on its heading. */
export type PathEnd = (typeof PATH_ENDS)[number];

export const AFTER_CATCH = ['block', 'release'] as const;
/** What a receiver does once a teammate catches the ball: block for him, or keep running the route (a decoy). */
export type AfterCatch = (typeof AFTER_CATCH)[number];

/** A named route, motion or QB slide. */
export interface PathDef {
  id: string;
  label: string;
  /** When true, `dx` is mirrored so positive points to the disk's nearest sideline. */
  mirror: boolean;
  waypoints: Waypoint[];
  end: PathEnd;
  /** Routes only: the job after a teammate's catch (default `block`). */
  afterCatch?: AfterCatch;
}
