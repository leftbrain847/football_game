import type { Ratings } from './ratings';
import type { Body } from './body';
import type { DefenseRole } from './disk';

/**
 * Drill rows (`sim/drill.ts`): a fixed pool of tacklers waiting downfield in rows. A waiting man stands where he was put
 * until the carrier comes into his wake range, then plays as any defender after the catch: he pursues, tackles by the
 * usual odds and can be beaten by the carrier's moves. Once he's far behind the carrier (or one chaser too many) he goes
 * back to waiting and is lined up again in a row ahead, so a carry can go on as long as the field does, with the same
 * men (same ids) on the field the whole time. Brought back, reworked, from RedZone's gauntlet rows, which the fork
 * removed. Off by default: no game or league play reads it.
 */
export interface DrillRole {
  role: DefenseRole;
  /** Share of the pool. */
  weight: number;
  /** He wakes when the carrier is this close (yards). */
  wakeRadiusYds: number;
  /** His ratings (missing: neutral 50). */
  ratings: Partial<Ratings>;
  /** His body (missing: the role's neutral body). */
  body?: Body;
}

export interface DrillConfig {
  enabled: boolean;
  /** Tacklers in the pool (ids `w0`…); their roles are drawn by `roles` weights once, at play creation. */
  pool: number;
  /** The first row stands this far past the line of scrimmage, yards. */
  firstRowYds: number;
  /** Rows this far apart at the start, shrinking by `rowGapPer100Yds` each 100 yards past the first row to `rowGapMinYds`. */
  rowGapYds: number;
  rowGapPer100Yds: number;
  rowGapMinYds: number;
  /** Tacklers a row: `base`, plus `per100Yds` each 100 yards gained, at most `max` (a fraction is a seeded chance of one more). */
  perRow: { base: number; per100Yds: number; max: number };
  /** Rows are lined up while the next row's depth is less than this far ahead of the carrier, yards. */
  spawnAheadYds: number;
  /** A row lined up during the carry stands at least this far ahead of him, yards. */
  minAheadYds: number;
  /** A tackler this far behind the carrier goes back to waiting, yards. */
  dropBehindYds: number;
  /** A tackler beaten by a move, who missed his tackle, or whom the carrier got past, is done: he stops where he is and stands, and never comes again (false: he waits in his stance, and may). */
  beatenGiveUp: boolean;
  /** The defenders of the formation (the man over the ball) follow every rule here too: they give up and join the rows. */
  wholeDefense: boolean;
  /** A man who gave up is lined up again ahead only once he is this far behind the carrier (0: at once), yards. */
  recycleBehindYds: number;
  /** At most this many tacklers chase from behind him; the furthest back past it go back to waiting. */
  maxChasers: number;
  /** No tackler stands closer than this to a sideline, yards. */
  sidelineMarginYds: number;
  /** Two in a row stand at least this far apart (best of a few seeded tries), yards. */
  minGapYds: number;
  /** A man's depth varies from his row's by up to this much either way, yards. */
  jitterYds: number;
  /** Every this many rows, one man stands on the carrier's line (within `aimSpreadYds`). 0 = never. */
  aimEvery: number;
  aimSpreadYds: number;
  /** He also wakes when the carrier is within this many yards of his depth and this many across. */
  wakeDepthYds: number;
  wakeWidthYds: number;
  roles: DrillRole[];
}

export const DEFAULT_DRILL: DrillConfig = {
  enabled: false,
  pool: 16,
  firstRowYds: 8,
  rowGapYds: 10,
  rowGapPer100Yds: 1,
  rowGapMinYds: 6,
  perRow: { base: 1.4, per100Yds: 0.5, max: 4 },
  spawnAheadYds: 50,
  minAheadYds: 30,
  dropBehindYds: 12,
  beatenGiveUp: false,
  wholeDefense: false,
  recycleBehindYds: 0,
  maxChasers: 2,
  sidelineMarginYds: 3,
  minGapYds: 5,
  jitterYds: 1.5,
  aimEvery: 3,
  aimSpreadYds: 1.5,
  wakeDepthYds: 6,
  wakeWidthYds: 9,
  roles: [
    { role: 'LB', weight: 5, wakeRadiusYds: 11, ratings: {} },
    { role: 'CB', weight: 3, wakeRadiusYds: 13, ratings: { speed: 60, agility: 60 } },
    { role: 'DL', weight: 2, wakeRadiusYds: 8, ratings: { strength: 70, speed: 40 } },
    { role: 'S', weight: 2, wakeRadiusYds: 18, ratings: { speed: 65, awareness: 65 } },
  ],
};
