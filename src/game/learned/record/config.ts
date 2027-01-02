/** The snap record's own settings (who counts as near, in time, in the way). None of them touch the play. */
export interface RecordConfig {
  /** A man's position is read this far ahead on the way he is moving, s. */
  leadS: number;
  /** Held in a block, a man is this much further away in time, s. */
  heldS: number;
  /** A tackler the carrier has already passed is this much further away in time, s. */
  behindS: number;
  /** The man he is on already counts as this much nearer, s: nobody flickers between two near-equal men. */
  stickS: number;
  /** A blocker this close to a defender's straight way to the ball is in his way, yards; while he is the one in the way, `keep` × as far. */
  inWay: { acrossYds: number; aheadYds: number; keep: number };
  /** A blocker this far off still has his assigned man in front of him, yards. */
  assignedYds: number;
  /** A pass in the air: a defender who gets there up to this late still has a play on it, s. */
  lateS: number;
  /** A route's goal: where he is at its end, or this long after the snap if that comes first, ms. */
  routeMs: number;
  /** An end or receiver within this of the line's own depth is on the line, yards. */
  onLineYds: number;
  /** Measured EPA: throws played out to each man, and the longest one may run, ticks. */
  throws: number;
  maxTicks: number;
}
export const RECORD: RecordConfig = {
  leadS: 0.2,
  heldS: 1,
  behindS: 0.8,
  stickS: 0.15,
  inWay: { acrossYds: 1.1, aheadYds: 3, keep: 1.4 },
  assignedYds: 6,
  lateS: 0.25,
  routeMs: 3000,
  onLineYds: 0.6,
  throws: 8,
  maxTicks: 400,
};
