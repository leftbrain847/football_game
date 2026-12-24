/**
 * Penalty flags (lane WX): called from what happened on the field (positions, contact, time), never by a roll. The
 * numbers here say how clear a foul must be and what it costs. At most one flag a play.
 */
export const FLAG_FOULS = ['holding', 'blockInBack', 'passInterference', 'offside', 'falseStart', 'illegalMotion'] as const;
export type FlagFoul = (typeof FLAG_FOULS)[number];

/** Which team fouled. */
export type FlagSide = 'offense' | 'defense';

/** What a flag did to the series (`SeriesState.last.flag`): who fouled and whether the other team took the penalty. */
export interface FlagCall {
  foul: FlagFoul;
  side: FlagSide;
  playerId: string;
  /** True: the penalty was walked off and the play never counted. False: declined, the play stands. */
  accepted: boolean;
}

export interface NextFlagsConfig {
  /** Flags' own switch, inside the slot's. */
  on: boolean;
  /**
   * The offended team's answer: `auto` picks the better of the two for it. Read only when the play is applied to the
   * series, never by `step`, so an answer given after the whistle can be one more layer on the same logged snap.
   */
  answer: 'auto' | 'accept' | 'decline';
  /** A flag is a dead ball before the snap (the play never counted): the penalty can't be declined. */
  deadBall: readonly FlagFoul[];
  /** Yards per foul. Never more than half the distance to the goal line it walks toward. */
  yards: Record<FlagFoul, number>;
  holding: {
    /**
     * Grabbed from behind: a new block on a man already past him, his man between him and the ball (cosine of his line
     * to his man against his man's line to the ball), with the ball this close (yd).
     */
    grabCos: number;
    grabBallYds: number;
    /** The same on a man who had already got off a block this play: he won, so it takes less. */
    shedCos: number;
    shedBallYds: number;
    /** Either way, his man must be on his way to the ball: this fast toward it (yd/s). A man a runner simply passes isn't held. */
    chaseYdsPerS: number;
  };
  blockInBack: {
    /** A downfield block that starts behind a man running away from the blocker (cosine) at this speed (yd/s) or more... */
    cos: number;
    minYdsPerS: number;
    /** ...with the ball carrier this close to him. */
    ballYds: number;
  };
  interference: {
    /** Contact at least this long before the ball arrives (ms). */
    earlyMs: number;
    /** Bodies touching, with this much slack (yd). */
    touchYds: number;
    /** How hard he comes into the receiver (closing speed, yd/s). */
    closeYdsPerS: number;
    /** How much of that is the defender's own run at him (yd/s), whoever he is: a receiver who runs into a man standing still draws no flag. */
    ownYdsPerS: number;
    /** Playing the ball: his run points at the spot the ball comes down (cosine at least this)... */
    ballCos: number;
    /** ...and he isn't going through the receiver to get there (cosine of the push against the receiver's way to the ball; above this he is). */
    throughCos: number;
    /** The person's defender: the closing speed that counts, less if he went up for the ball too soon (then nothing excuses the contact). */
    person: { closeYdsPerS: number; earlyJumpCloseYdsPerS: number };
    /** In the end zone the ball goes to this yard line. */
    goalYards: number;
  };
  /** A defender this far over the line at the snap (yd, his center). */
  offside: { overYds: number };
  /** Moving toward the line at the snap this fast (yd/s): the man in motion (illegal motion), or anyone else (false start). */
  motion: { forwardYdsPerS: number };
}

export const DEFAULT_NEXT_FLAGS: NextFlagsConfig = {
  on: true,
  answer: 'auto',
  deadBall: ['falseStart'],
  yards: { holding: 10, blockInBack: 10, passInterference: 15, offside: 5, falseStart: 5, illegalMotion: 5 },
  holding: { grabCos: 0.8, grabBallYds: 5, shedCos: 0.2, shedBallYds: 6, chaseYdsPerS: 2 },
  blockInBack: { cos: 0.8, minYdsPerS: 5, ballYds: 2 },
  interference: {
    earlyMs: 250,
    touchYds: 0.1,
    closeYdsPerS: 1.5,
    ownYdsPerS: 2,
    ballCos: 0.65,
    throughCos: -0.3,
    person: { closeYdsPerS: 1.5, earlyJumpCloseYdsPerS: 0.5 },
    goalYards: 2,
  },
  offside: { overYds: 0 },
  motion: { forwardYdsPerS: 1 },
};
