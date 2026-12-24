/** The alley (lane RF2, `next.rf.alley`): on a run outside, the safety coming up fills between the corner who turns it in and the men chasing it; and on any run, men close in front of the carrier finish. Off by default; read only while `next.rf` is on. */
export interface NextAlleyConfig {
  enabled: boolean;
  /** His read time × this when he sees linemen pulling to his side, or the ball going there at `acrossYps` or more. */
  readFactor: number;
  /** … less `perAwareness` × awareness Δ of it: a sharp safety triggers sooner, a dull one is late. */
  perAwareness: number;
  /** The run is outside once the ball, or where it will be in `seeS` seconds, is this far from the snap, in yards. */
  outsideYds: number;
  seeS: number;
  /** Linemen pulling, or the ball moving, across the field at least this fast show him an outside run, in yards a second. */
  acrossYps: number;
  /** He aims this far inside the ball, so a cut back runs into him and the corner has the outside. */
  insideYds: number;
  /** Until the ball crosses the line he comes no closer to it than this, in yards (less near the goal). */
  fillYds: number;
  /** The finish: a linebacker, safety or corner in front of the carrier and this near him plays the ball he sees, with no reaction delay, and runs through it, in yards. */
  closeYds: number;
}

export const DEFAULT_NEXT_ALLEY: NextAlleyConfig = {
  enabled: false,
  readFactor: 0.5,
  perAwareness: 0.4,
  outsideYds: 2,
  seeS: 0.8,
  acrossYps: 1.5,
  insideYds: 1,
  fillYds: 2,
  closeYds: 5,
};
