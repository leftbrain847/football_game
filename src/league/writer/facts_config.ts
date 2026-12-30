/**
 * What the writer's facts weigh (facts.ts). A fact's weight, 0 to 1, is its sort's `base`, raised for a player by how
 * much a reader of this team would care about him (`interest`). The centre is the men the team kept or signed and how
 * that turned out, then the team; men it let go are a rare aside. Change numbers here, not in the finders.
 */
import type { StatKey } from '../../franchise/career/stats';
import type { DepthSlot } from '../../franchise/depth';
import type { Position } from '../../franchise/positions';

export interface FactsConfig {
  /** Each sort's weight for the player a reader cares about most (a team fact: its weight before `big` is added). */
  base: Readonly<Record<string, number>>;
  /** What makes a reader care about a man: shares added up, held to 1. */
  interest: {
    /** Everyone on the team starts here. */
    floor: number;
    /** He starts. */
    starter: number;
    /** He signed again when he could have left, or came as a free agent or in a trade, this season or in the last `fresh`. */
    kept: number;
    signed: number;
    fresh: number;
    /** Every season he has been here, up to `tenureMax` of them. */
    tenure: number;
    tenureMax: number;
    /** Drafted here in round 1, 2, 3 and still new (`fresh`). */
    pick: readonly number[];
    /** A starter taken in round `lateRound` or later, or by nobody. */
    late: number;
    lateRound: number;
    /** The person follows him. */
    followed: number;
    /** The writer has a story open on him. */
    watched: number;
    /** By position: more for the men fans watch, less for the kickers. */
    position: Partial<Record<Position, number>>;
  };
  /** A share of a fact's weight kept whatever the interest: 0.5 = a man nobody watches still gets half. */
  leastShare: number;
  /** The share of its weight a move keeps when the man is a backup, or on the practice squad (or, at the season's end, never started). */
  backup: number;
  practice: number;
  /** A man with this many seasons here retires with the full weight, starter or not. */
  longHere: number;
  /** A win or loss by this many points, or fewer, was close; by `rout` or more, one-sided. Either adds `gameExtra`. */
  close: number;
  rout: number;
  gameExtra: number;
  /** A run of wins or losses is a fact from this many on. */
  streakFrom: number;
  /** First place is only worth a word from this week on. */
  placeFrom: number;
  /** Days worth a fact: from these marks, the round numbers a fan knows. How much one weighs is `news`. */
  bigGame: Partial<Record<StatKey, { min: number }>>;
  /**
   * How much news a day is: its place among the league's games that week (`ranks`: up to place `to`, that `share`; the
   * lead is worth half, all of it at half again the next best), or how far past his own usual it is (all of it at `rare`
   * times), whichever is more. When it is both, it nears 1 whoever he is. `games`: games before he has a usual; until
   * then `unknown`. A day that is neither keeps `ordinary` of its weight.
   */
  news: { ranks: readonly { to: number; share: number }[]; rare: number; games: number; unknown: number };
  /** The share of its weight kept by an ordinary one: an ordinary day, a season no stat tells, a short absence, a job at a `minor` spot. */
  ordinary: number;
  /** Games that went badly: at least this many of the stat (interceptions thrown). */
  poorGame: Partial<Record<StatKey, number>>;
  /**
   * Getting the ball: the `stat` counted by position, over the last `games` weeks (at least `least` games played) against
   * the games before. A fact when one rate is `times` the other and the higher is at least `floor` a game. `yards`: the yards that go with it.
   */
  usage: { games: number; least: number; times: number; stat: Partial<Record<Position, StatKey>>; floor: Partial<Record<StatKey, number>>; yards: Partial<Record<StatKey, StatKey>> };
  /** Career marks (every 1,000 yards, 10 touchdowns …) that count in full: these, and every fifth. The rest keep `ordinary`. */
  markRounds: readonly number[];
  /** A man passing all of last season's main stat is a fact up to this share of the regular season, when last season came to `passedLeast`. */
  passedBy: number;
  passedLeast: Partial<Record<StatKey, number>>;
  /** A season in two halves: each at least `least` games, their win shares at least `gap` apart. */
  split: { least: number; gap: number };
  /** Out this many weeks or more is a fact for a man who doesn't start (a starter's always is). */
  injuryWeeks: number;
  /** Weeks at which the men signed or kept that spring are looked at again, as shares of the season. */
  checkIns: readonly number[];
  /** A change in overall, in points over an offseason, worth a word. */
  growth: number;
  /** The seasons with the team that are counted out loud. */
  tenureMarks: readonly number[];
  /** A man's rank in the league in his main stat is given at the season's end down to this place. */
  seasonRank: number;
  /** A man who left and finished this high somewhere else adds `regret` to that fact's weight. */
  regretRank: number;
  regret: number;
  /** Chart slots that count as starting: the base eleven each way, the slot man, the nickel, the kickers. Not the second tight end, second back or returners. */
  starts: readonly DepthSlot[];
  /** Of those, the spots a reader hardly notices changing hands. */
  minor: readonly DepthSlot[];
  /** The stats a season or a game at each position is told by, the first the main one. */
  statsOf: Readonly<Record<Position, readonly StatKey[]>>;
}

export const DEFAULT_FACTS_CONFIG: FactsConfig = {
  base: {
    // The team.
    game: 0.55, streak: 0.45, first_place: 0.4, playoffs: 0.7, season: 0.9, champion: 1, rematch: 0.55, split: 0.7,
    // How a man came, and whether he stayed.
    drafted: 0.6, signed: 0.7, kept: 0.85, traded_for: 0.8, contract_year: 0.45, tenure: 0.6,
    // How it is turning out.
    first_start: 0.9, won_job: 0.75, lost_job: 0.6, moved: 0.7, usage: 0.75, passed_last: 0.75, stand_in: 0.5, check_in: 0.45, big_game: 0.7, poor_game: 0.5,
    first_touchdown: 0.6, milestone: 0.8, old_team: 0.5, growth: 0.45, player_season: 0.7,
    injury: 0.7, return: 0.65,
    // How it ends.
    retired: 0.95, left: 0.35, elsewhere: 0.25,
  },
  interest: {
    floor: 0.1, starter: 0.3, kept: 0.25, signed: 0.2, fresh: 1, pick: [0.35, 0.2, 0.1], tenure: 0.04, tenureMax: 6, late: 0.15, lateRound: 5, followed: 0.35, watched: 0.2,
    position: { QB: 0.2, RB: 0.08, WR: 0.08, TE: 0.05, K: -0.1, P: -0.15 },
  },
  leastShare: 0.35,
  backup: 0.5, practice: 0.15, longHere: 5,
  close: 3, rout: 21, gameExtra: 0.1,
  streakFrom: 3,
  placeFrom: 5,
  bigGame: { py: { min: 300 }, pt: { min: 4 }, ry: { min: 100 }, cy: { min: 100 }, rt: { min: 3 }, ct: { min: 3 }, sk: { min: 3 }, ik: { min: 2 }, tk: { min: 15 } },
  news: { ranks: [{ to: 3, share: 0.4 }, { to: 10, share: 0.2 }], rare: 3, games: 3, unknown: 0.3 },
  ordinary: 0.5,
  poorGame: { pi: 3 },
  usage: { games: 4, least: 3, times: 2, stat: { RB: 'ra', WR: 'rc', TE: 'rc' }, floor: { ra: 10, rc: 5 }, yards: { ra: 'ry', rc: 'cy' } },
  markRounds: [1],
  passedBy: 0.75, passedLeast: { py: 1500, ry: 400, cy: 400, sk: 4, tk: 40, ik: 3 },
  split: { least: 3, gap: 0.6 },
  injuryWeeks: 4,
  checkIns: [0.5],
  growth: 4,
  tenureMarks: [5, 8, 10, 11, 12, 13, 14, 15],
  seasonRank: 32, regretRank: 10, regret: 0.35,
  starts: ['QB', 'RB', 'X', 'Z', 'H', 'Y', 'LT', 'LG', 'C', 'RG', 'RT', 'LE', 'LDT', 'RDT', 'RE', 'WLB', 'MLB', 'SLB', 'CB1', 'CB2', 'NB', 'FS', 'SS', 'K', 'P'],
  minor: ['H', 'NB', 'K', 'P'],
  statsOf: {
    QB: ['py', 'pt', 'pi', 'ry'], RB: ['ry', 'rt', 'cy', 'bt'], WR: ['cy', 'rc', 'ct'], TE: ['cy', 'rc', 'ct'],
    OT: [], OG: [], C: [], DE: ['sk', 'tk'], DT: ['sk', 'tk'], LB: ['tk', 'sk', 'ik'], CB: ['ik', 'tk'], S: ['tk', 'ik'], K: [], P: [],
  },
};
