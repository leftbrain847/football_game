/**
 * The game clock (`series/clock.ts`): quarters, the play clock, when the clock
 * stops, timeouts, the two-minute warning, halftime, the end of the game and
 * overtime. Times are game seconds. Quarters default short (5 minutes) for a
 * phone session; set `quarterSeconds: 900` for a full-length game.
 */
export interface ClockConfig {
  /** Length of a quarter, in s. */
  quarterSeconds: number;
  quarters: number;
  /** The play clock after a play the clock keeps running through, in s… */
  playClockSeconds: number;
  /** …and after a stoppage (timeout, score, change of possession, the two-minute warning, a new quarter), in s. */
  playClockAfterStopSeconds: number;
  /** Timeouts each team has per half. */
  timeoutsPerHalf: number;
  /** The clock stops when it passes this many seconds left in each half's last quarter (`null` = no warning), in s. */
  twoMinuteWarningSeconds: number | null;
  /** A run out of bounds stops the clock only this late in a half (seconds left in the half); earlier it restarts on the ready-for-play. */
  outOfBoundsStopsWithin: { firstHalf: number; secondHalf: number };
  /** A first down stops the clock (college) or not (pro). */
  firstDownStops: boolean;
  /**
   * After a score as a half or the game runs out (`noTimeToKick`) the kickoff is only a touchback. Off: it could be run
   * back, for a touchdown even, with 0:00 on the clock (seasons played before 2026-12-30 replay so).
   */
  noKickAfterTime: boolean;
  /**
   * A scrimmage play that doesn't end in an incompletion takes at least this many game seconds, snap to whistle. The
   * sim's play ends the instant the carrier is down and its runs are over in about 2 s, where a pro run takes 4–5 s
   * from the snap to the whistle (the play clock starts at the whistle). 0 = the sim's own time.
   */
  minPlaySeconds: number;
  /** Game seconds a kick takes off the clock (punts and field goals; extra points and two-point tries are untimed; a touchback kickoff takes none). */
  kickSeconds: { punt: number; fieldGoal: number; kickoffReturn: number };
  /**
   * How much of the play clock the AI offense uses before the snap, in s:
   * normally, hurrying (trailing late), and milking it (leading late).
   * "Late" = `lateSeconds` or fewer left in the game.
   */
  ai: { normalSeconds: number; hurrySeconds: number; milkSeconds: number; lateSeconds: number; timeoutsWithinSeconds: number };
  overtime: {
    /** `none`: a tie stands. `suddenDeath`: the first score wins. `bothPossess`: each team gets the ball once, then the first score wins. */
    rule: 'none' | 'suddenDeath' | 'bothPossess';
    /** Length of an overtime period, in s. */
    periodSeconds: number;
    /** Periods before a tie stands. */
    maxPeriods: number;
    /** Timeouts each team has in overtime. */
    timeouts: number;
    /**
     * A touchdown that leaves its team behind by no more than a try can add gets the try before overtime can end. Off:
     * the game ended before it (seasons played before 2026-12-30 replay so).
     */
    tryDecides: boolean;
  };
}

export const DEFAULT_CLOCK: ClockConfig = {
  quarterSeconds: 300,
  quarters: 4,
  playClockSeconds: 40,
  playClockAfterStopSeconds: 25,
  timeoutsPerHalf: 3,
  twoMinuteWarningSeconds: 120,
  outOfBoundsStopsWithin: { firstHalf: 120, secondHalf: 300 },
  firstDownStops: false,
  noKickAfterTime: true,
  minPlaySeconds: 4.5,
  kickSeconds: { punt: 8, fieldGoal: 4, kickoffReturn: 6 },
  // 38 of the 40-second play clock: a pro offense in no hurry snaps late, and the sim plays no penalties, replays or
  // injuries (realism harness: test/realism; 33 gave about 75 snaps a team in a full-length game, pros run about 63).
  ai: { normalSeconds: 38, hurrySeconds: 8, milkSeconds: 38, lateSeconds: 240, timeoutsWithinSeconds: 120 },
  overtime: { rule: 'bothPossess', periodSeconds: 300, maxPeriods: 1, timeouts: 2, tryDecides: true },
};
