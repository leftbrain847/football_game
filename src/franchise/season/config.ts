/**
 * Season settings: every tunable of the schedule, each with its documented default. The weeks come from the
 * franchise calendar (`DEFAULT_CALENDAR.regularSeasonWeeks`), so the calendar and the schedule can't disagree.
 */

export interface ScheduleConfig {
  /** Games each team plays in the regular season (clamped to what the weeks and league size allow). */
  gamesPerSeason: number;
  /** Times a team meets each division rival (2 = home and away). 0 treats rivals like anyone else. */
  divisionMeetings: number;
  /** Byes may fall only in these weeks (inclusive, 1-based; clamped to the season). */
  byeWindow: { first: number; last: number };
  /** Most teams off in any one week (raised if the byes can't fit otherwise). */
  maxByesPerWeek: number;
  /** Weeks at least between two meetings of the same teams (1 = back to back is allowed). Relaxed if it can't be met. */
  minRematchGap: number;
  /**
   * How opponents outside the division are picked (higher = likelier). `conference`: a team in the same conference.
   * `rotation`: a team in this season's featured divisions (one in the conference and one outside, rotating with the
   * year, so every team meets every division over a few seasons). `jitter`: a seeded random share. `need`: weight of
   * how many games a candidate still needs (higher = fewer dead ends, lower = preferences matter more).
   */
  weights: { conference: number; rotation: number; jitter: number; need: number };
  /** Tries before the generator gives up (each a fresh seeded draw). */
  attempts: number;
}

export const DEFAULT_SCHEDULE_CONFIG: ScheduleConfig = {
  gamesPerSeason: 17,
  divisionMeetings: 2,
  byeWindow: { first: 5, last: 14 },
  maxByesPerWeek: 6,
  minRematchGap: 3,
  weights: { conference: 2, rotation: 3, jitter: 1, need: 3 },
  attempts: 60,
};
