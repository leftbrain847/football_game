/** Career and memory settings. Every knob documented; change them here, not inline. */
import type { StatKey } from './stats';

export interface CareerConfig {
  /** A touchdown this long or longer is remembered even when it isn't his first (20 yards). */
  longScoreYds: number;
  /** A game is remembered when it beats his career best in one of these and reaches the floor. */
  bigGame: Partial<Record<StatKey, number>>;
  /** Moments kept per player; past this the oldest are dropped, so a long career can't grow a save without end (120). */
  maxMoments: number;
  /** Players one franchise can follow (24). */
  maxFollowed: number;
  /** Save budget for career data, bytes of JSON per game played from the hub (the size test holds it) (3000). */
  bytesPerGame: number;
}

export const DEFAULT_CAREER_CONFIG: CareerConfig = {
  longScoreYds: 20,
  bigGame: { py: 250, ry: 100, cy: 100, tk: 10, sk: 2, ik: 2, bt: 4 },
  maxMoments: 120,
  maxFollowed: 24,
  bytesPerGame: 3000,
};

/** A milestone kind (src/franchise/career/milestones.ts), in the order they outrank each other for the one caption a snap. */
export const MILESTONE_KINDS = ['firstTd', 'firstTdPass', 'long', 'firstBig', 'bigGame', 'mark', 'today'] as const;
export type MilestoneKind = (typeof MILESTONE_KINDS)[number];
/** A count in one game: a stat, or `td` for touchdowns scored (run or catch). */
export type TodayKey = StatKey | 'td';

/**
 * Milestones during a game you play or watch: facts counted from his career lines and this game's box, never
 * invented. Every number documented; change them here.
 */
export interface MilestoneConfig {
  /** Kinds shown for any player on the field (not only followed ones): first touchdown, career long, 100-yard games. */
  big: Readonly<Record<MilestoneKind, boolean>>;
  /** Single-game yards that make a big game: 300 passing, 100 rushing, 100 receiving. */
  game: Partial<Record<StatKey, number>>;
  /** Career marks, every `n` of a stat: 1,000 rushing or receiving yards, 5,000 passing yards, 10 touchdowns, 10 sacks, 100 tackles, 10 interceptions. */
  marks: Partial<Record<StatKey, number>>;
  /** What counts in one game: sacks, interceptions, touchdowns (run or catch, `td`), touchdown passes. */
  today: readonly TodayKey[];
  /** ...from this many on: the second sack, interception, touchdown or touchdown pass today (2). */
  todayFrom: number;
  /** A career long counts from this many yards (20)... */
  longMinYds: number;
  /** ...and only after this many career carries (for a run) or catches (for a catch) before it (10), so a rookie's second carry isn't one. */
  longMinTouches: number;
  /** How long the game screen shows a milestone's caption, ms (4500). */
  captionMs: number;
}

export const DEFAULT_MILESTONE_CONFIG: MilestoneConfig = {
  big: { firstTd: true, firstTdPass: true, long: true, firstBig: true, bigGame: true, mark: false, today: false },
  game: { py: 300, ry: 100, cy: 100 },
  marks: { ry: 1000, cy: 1000, py: 5000, rt: 10, ct: 10, pt: 25, sk: 10, tk: 100, ik: 10 },
  today: ['sk', 'ik', 'td', 'pt'],
  todayFrom: 2,
  longMinYds: 20,
  longMinTouches: 10,
  captionMs: 4500,
};
