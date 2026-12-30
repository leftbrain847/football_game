/** The alley (lane RF2, `next.rf.alley`): on a run outside, the safety coming up fills between the corner who turns it in and the men chasing it; and once the ball is outside, men close in front of the carrier finish. Off by default; read only while `next.rf` is on. */
export interface NextAlleyConfig {
  enabled: boolean;
  /** Only against a carrier a person steers (`yac.carrier.control` `player`): the computer's own backs already gain less than the pros with every feature on. */
  personOnly: boolean;
  /** The finish is for runs that got outside: the ball at least this far across from the snap, in yards. 0 = any run. */
  finishOutsideYds: number;
  /** His read time × this when he sees linemen pulling to his side, or the ball going there at `acrossYps` or more. */
  readFactor: number;
  /** … less `perAwareness` × awareness Δ of it: a sharp safety triggers sooner, a dull one is late. */
  perAwareness: number;
  /**
   * The corner on that side reads it as soon as the safety does (`readFactor`, `perAwareness`), so the man who turns it in is there
   * before the ball. Off, he waits out his read of any run, about 1.3 seconds from the snap, and a toss held flat for the
   * sideline is round him by then.
   */
  corners: boolean;
  /** He goes with the ball once it, or where it will be in `seeS` seconds, is this far to his side of the snap, in yards. Small on purpose: waiting for a run clearly outside (4 or 5) gave the sweep back, and inside runs that drift his way bring him too. */
  outsideYds: number;
  seeS: number;
  /** Linemen pulling, or the ball moving, across the field at least this fast show him an outside run, in yards a second. */
  acrossYps: number;
  /** This many linemen pulling the ball's way is an outside run. */
  pullers: number;
  /** He aims this far inside the ball, so a cut back runs into him and the corner has the outside. */
  insideYds: number;
  /**
   * He keeps that inside hip on the ball where it is, never on where it would cross his path. Off, a ball run flat for the
   * sideline has him running to the sideline himself, and the cut up the field goes in behind him.
   */
  hip: boolean;
  /** He comes no closer to the line than this, in yards (less near the goal). */
  fillYds: number;
  /** The finish: a linebacker, safety or corner in front of the carrier and this near him plays the ball he sees, with no reaction delay, and runs through it, in yards. */
  closeYds: number;
}

export const DEFAULT_NEXT_ALLEY: NextAlleyConfig = {
  enabled: false,
  personOnly: true,
  finishOutsideYds: 6,
  readFactor: 0.5,
  perAwareness: 0.4,
  corners: false,
  outsideYds: 2,
  seeS: 0.8,
  acrossYps: 1.5,
  pullers: 2,
  insideYds: 1,
  hip: false,
  fillYds: 2,
  closeYds: 5,
};
