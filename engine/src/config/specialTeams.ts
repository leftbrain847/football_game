/**
 * The kicking game and the fourth-down call: kickoffs, punts, field goals,
 * extra points and two-point tries (`series/specialTeams.ts`). Kicks are
 * resolved from the down and distance and the kicker's ratings (seeded), not
 * played out on the field. Yards are measured as everywhere else: `yardsToGoal`
 * from the kicking team's side.
 */
export const TRY_MODES = ['kick', 'xfl'] as const;
export type TryMode = (typeof TRY_MODES)[number];

export interface SpecialTeamsConfig {
  kickoff: {
    /**
     * `some` (standard): where kicks are run back as snaps (`next.ki`), `next.ki.kickoffs.returnChance` of kickoffs are and
     * the rest are touchbacks; without that, all are touchbacks. `touchback`: every kickoff is one, run back as snaps or
     * not. `return`: the receiving team starts where a seeded return (or one played as a snap) leaves it, every time.
     */
    mode: 'some' | 'touchback' | 'return';
    /** A touchback: the receiving team starts this far from the goal it attacks, in yards. */
    touchbackYardsToGoal: number;
    /** A return: the receiving team starts on average this far from its own goal line, ± `spreadYds` (uniform), in yards… */
    returnStartYds: number;
    spreadYds: number;
    /** …and takes it all the way back this often. */
    returnTdChance: number;
  };
  punt: {
    /** Gross distance from the line of scrimmage for a neutral punter, ± `spreadYds` (uniform), in yards. */
    grossYds: number;
    spreadYds: number;
    /** Added to the gross distance at a 100 `kickPower` (taken off at 0), in yards. */
    perPowerYds: number;
    /** A punt that lands this close to the goal line (or closer) is fair caught or downed: no return, in yards. */
    noReturnInsideYds: number;
    /** Chance of a fair catch on any other punt. */
    fairCatchChance: number;
    /** A return goes this far on average, ± `returnSpreadYds` (uniform), in yards. */
    returnYds: number;
    returnSpreadYds: number;
    /** Chance the punt is blocked: the receiving team takes over at the line of scrimmage. */
    blockChance: number;
  };
  fieldGoal: {
    /** The kick is this far behind the line of scrimmage, in yards (kick distance = yards to goal + end zone + this). */
    snapYds: number;
    /**
     * Make chance by kick distance `d`: `1 / (1 + exp((d − midYds) / scaleYds))`,
     * `midYds` the 50% distance for a neutral kicker.
     */
    midYds: number;
    scaleYds: number;
    /** `midYds` moves this much at a 100 `kickPower` (and back at 0), in yards. */
    perPowerYds: number;
    /** `scaleYds` shrinks by this fraction at a 100 `kickAccuracy` (a surer kicker), grows at 0. */
    perAccuracy: number;
    /** Chance a kick is blocked (no good; the defense takes over at the line of scrimmage). */
    blockChance: number;
    /** A miss: the defense takes over at the spot of the kick, but never closer to its own goal than this far, in yards. */
    missFloorYds: number;
    points: number;
  };
  extraPoint: {
    /** Kick distance of an extra point, in yards. */
    distanceYds: number;
    points: number;
  };
  twoPoint: {
    /** A two-point try is a scrimmage play from this far out, in yards. */
    yardsToGoal: number;
    points: number;
    /**
     * The AI goes for two when, after the touchdown, it trails by one of
     * these margins (positive = behind), late in the game (see `lateSeconds`)
     * or whenever the clock isn't known.
     */
    trailingBy: number[];
    /** "Late": this many seconds or fewer left in the game, in s. */
    lateSeconds: number;
  };
  /**
   * The try after a touchdown. `kick`: the extra point, or two (`twoPoint`). `xfl`: no kick; the scoring team picks
   * one of `sport.conversion.tiered` (1 point from the 2, 2 from the 5, 3 from the 10) and runs one snap from there.
   */
  tries: {
    mode: TryMode;
    /** XFL: the option the AI takes unless the score says otherwise (an index into `sport.conversion.tiered`). */
    defaultOption: number;
  };
  /** The AI's fourth-down call: go for it, kick a field goal, or punt. */
  fourthDown: {
    /**
     * Go for it at this distance or less, by field position: the first entry
     * whose `upToYardsToGoal` covers the ball's yards to goal (in order).
     */
    goChart: { upToYardsToGoal: number; maxDistance: number }[];
    /** Kick a field goal when it's at least this likely to be good. */
    fieldGoalMinChance: number;
    /** Never punt from closer than this to the goal (no room to pin them): go for it instead, in yards to goal. */
    puntMinYardsToGoal: number;
    /** Trailing by more than `trailingBy` points with `secondsLeft` or fewer to play: go for it at up to `maxDistance`. */
    desperation: { trailingBy: number; secondsLeft: number; maxDistance: number };
    /** Trailing by more than this (more than one field goal can fix) late in the game: no field goals, go for it. */
    fieldGoalOnlyWithin: number;
    /**
     * Behind in overtime, never give the ball up without a chance to tie or win (`savesGame`): the game ends with that
     * possession, whatever the clock says. Off as shipped: turning it on changes pinned games and waits for J.
     */
    overtimeLastBall: boolean;
  };
}

export const DEFAULT_SPECIAL_TEAMS: SpecialTeamsConfig = {
  kickoff: { mode: 'some', touchbackYardsToGoal: 75, returnStartYds: 27, spreadYds: 10, returnTdChance: 0.004 },
  punt: { grossYds: 46, spreadYds: 9, perPowerYds: 6, noReturnInsideYds: 10, fairCatchChance: 0.4, returnYds: 9, returnSpreadYds: 9, blockChance: 0.005 },
  fieldGoal: { snapYds: 7, midYds: 58, scaleYds: 7.5, perPowerYds: 6, perAccuracy: 0.35, blockChance: 0.012, missFloorYds: 80, points: 3 },
  extraPoint: { distanceYds: 33, points: 1 },
  twoPoint: { yardsToGoal: 2, points: 2, trailingBy: [2, 5, 9, 10, 12, 16], lateSeconds: 900 },
  tries: { mode: 'kick', defaultOption: 0 },
  fourthDown: {
    goChart: [
      { upToYardsToGoal: 3, maxDistance: 3 },
      { upToYardsToGoal: 30, maxDistance: 1 },
      { upToYardsToGoal: 45, maxDistance: 3 },
      { upToYardsToGoal: 70, maxDistance: 1 },
      { upToYardsToGoal: 100, maxDistance: 0 },
    ],
    fieldGoalMinChance: 0.5,
    puntMinYardsToGoal: 35,
    desperation: { trailingBy: 0, secondsLeft: 240, maxDistance: 10 },
    fieldGoalOnlyWithin: 3,
    overtimeLastBall: false,
  },
};
