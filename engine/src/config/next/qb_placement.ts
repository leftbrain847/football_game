/** Ball placement (`next.qb.placement`, sim/next/qb_placement.ts): where on his man a pass goes, and how high. */
export interface BallPlacementConfig {
  /** With `next.qb` on: false leaves every ball aimed where it was. */
  enabled: boolean;
  /** A ball aimed this near where a receiver will be is meant for him, in yards; past it, it is a throw to open field. */
  manYds: number;
  /** Aimed this near him it is simply "to him", in yards: the passer places it himself, off the coverage. */
  onManYds: number;
  /** The furthest he moves the ball off his man by himself, in yards (his man blanketed). */
  autoYds: number;
  /** A defender who can get this near the catch covers him, in yards: the nearer, the more it matters. */
  coverYds: number;
  /** How far ahead the defender's run is carried when the passer reads which side he is on, in seconds. */
  readS: number;
  /** How square to his run (cosine) the ball must be to be called a lead or a back shoulder ball; between, it is to his side. */
  namedFrom: number;
  /** Below this speed he is sitting down, in yd/s: no lead, no back shoulder. */
  sittingYdsPerS: number;
  /** High over a man underneath, low under a man over the top. */
  height: {
    /** How square to the throw (cosine) the defender must be to call for either. */
    from: number;
    /** How covered he must be (0 to 1, by `coverYds`). */
    covered: number;
    /** Added to the receiver's catch score: a high or low ball is harder to hold. */
    receiver: { high: number; low: number };
    /** Added to the score of a defender the height keeps it from, in full `reachYds` or more past the ball on his side. */
    defender: { high: number; low: number };
    reachYds: number;
    /** A high ball also goes to the taller man: a defender's score per inch he has on the receiver, held to `maxInches`. */
    perInch: number;
    maxInches: number;
    /** Where it is caught, in yards off the ground (drawing only). */
    drawnYds: { high: number; low: number };
  };
  /**
   * The receiver's body between a defender and the ball: added to that defender's score, in full with the ball `fullYds`
   * off the receiver on the far side (measured where it really comes down), none beside or in front of him.
   */
  shield: { score: number; fullYds: number };
  /**
   * Thrown to a side of him on purpose, the receiver works to the ball this long before it comes down, in ms, by his own
   * speed and turn. A ball thrown at him leaves him on his route, as ever.
   */
  adjustMs: number;
  /** The speed he keeps through the catch, as a share: by where the ball was, times how high. */
  keepsSpeed: { lead: number; side: number; backShoulder: number; sitting: number; high: number; low: number };
}

export const DEFAULT_BALL_PLACEMENT: BallPlacementConfig = {
  enabled: true,
  manYds: 3,
  onManYds: 0.4,
  autoYds: 0.5,
  coverYds: 4,
  readS: 1,
  namedFrom: 0.5,
  sittingYdsPerS: 2,
  height: {
    from: 0.5,
    covered: 0.35,
    receiver: { high: -0.12, low: -0.15 },
    defender: { high: -0.35, low: -0.4 },
    reachYds: 1.5,
    perInch: 0.03,
    maxInches: 12,
    drawnYds: { high: 2.4, low: 0.5 },
  },
  shield: { score: -0.5, fullYds: 1.6 },
  adjustMs: 450,
  keepsSpeed: { lead: 1, side: 0.9, backShoulder: 0.5, sitting: 1, high: 0.75, low: 0.35 },
};
