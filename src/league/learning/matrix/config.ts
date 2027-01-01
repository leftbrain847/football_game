/**
 * The matchup matrix's settings (docs/decisions/new_learning.md; the plan's phase 4): how many practice snaps a summer
 * spends finding out which plays beat which defenses, how the results are pooled, and when something stands out enough
 * to act on. Only the new learning system reads any of this.
 */

/** What the pooled estimate is a sum of: each says which snaps share it. In the order they are fitted. */
export const FACTORS = ['kind', 'family', 'personnel', 'play', 'coverage', 'rushers', 'kind_coverage', 'kind_rushers', 'men_coverage', 'men_rushers', 'play_coverage', 'play_rushers', 'play_call'] as const;
export type Factor = (typeof FACTORS)[number];

export interface MatrixConfig {
  /** Most snaps a summer may play, first look and all: what a phone can afford (about a minute on one slow core). */
  maxSnaps: number;
  /** Most of them the first look may take; every play's is cut alike when they don't fit. The rest is for what stands out. */
  lookShare: number;
  /** First look: snaps a play brings to it, spread over the calls it could meet: its first summer, and each summer after. */
  looks: number;
  again: number;
  /** Share of the look's snaps that goes to plays by how often the league runs them; the rest goes to every play. */
  byUse: number;
  /** How much of what was seen before still counts, a summer later (rosters move on). A changed rulebook drops it all. */
  keep: number;
  /** Summers a pattern found real stands before it has to be found again. */
  stands: number;
  /** Share of the first look's calls drawn evenly from every call; the rest as often as staffs make them. */
  evenCalls: number;
  /** How well a play is run, and known by defenses, when the league can't say (0 to 1); otherwise each play's own (`Polish`). */
  mastery: number;
  /** 0.5 is the engine's own reactions, untouched. */
  familiarity: number;
  /** How many pairs of teams take the snaps in turn: the same pairs for every play. */
  lineups: number;
  /** Doubt about each part of the estimate, in snaps: a part seen this many times is believed halfway. */
  doubt: Record<Factor, number>;
  /** Rounds of fitting (each part against what the others leave). */
  sweeps: number;
  /**
   * How much of what practice shows comes true in games: of a play's worth over the league's (`play`), and of a call doing
   * better or worse against it than against others (`matchup`), and
   * of a call doing better or worse than others against the league's plays (`call`).
   */
  inGames: { play: number; matchup: number; call: number };
  /**
   * Snaps of film the tries' word on one matchup is worth to a defense; classic gives its average 20 (`sitPriorSnaps`).
   * Measured on 16 seasons of film against the season after: 40 to 80 told best what a call would allow a play.
   */
  filmWorth: number;
  /** Offenses start a play they have little film of from the tries too. Off until it is measured: only defenses read them. */
  offense: boolean;
  find: FindConfig;
}

export interface FindConfig {
  /** A pattern needs this many first-look snaps, from this many different plays, to be looked at. */
  minTries: number;
  minPlays: number;
  /**
   * Flagged when the first look has it this far from the other plays (EPA a snap) and this many standard errors. A pattern
   * that also names the call needs `callErrors`: there are about ten times as many of those for luck to work with.
   */
  flagGap: number;
  flagErrors: number;
  callErrors: number;
  /** Most patterns tried again in a summer. */
  most: number;
  /** A pattern with more than this of its snaps in a bigger one that already failed is passed over. */
  overlap: number;
  /**
   * Fresh snaps for a flagged pattern, and as many for the other plays against the same calls: `confirm` at first, and on
   * to `confirmMost` if it is still `goOnErrors` standard errors ahead. Judged once, on all of them.
   */
  confirm: number;
  confirmMost: number;
  goOnErrors: number;
  /** Real when the fresh snaps alone still have it this far apart, and this many standard errors. */
  confirmGap: number;
  confirmErrors: number;
  /** Calls tried as the answer to a confirmed pattern, and the fresh snaps each gets. 0: none are looked for. */
  answers: number;
  answerSnaps: number;
}

/**
 * `doubt` was set on held-out snaps: 25,200 of one six-season league and 21,000 of another, fitted on 20 to 100 snaps a play
 * and scored on the rest. Halving or doubling all of it did worse at 40; a random forest given the same facts did no better
 * (a hair better in one league, worse in the other), so there is none. One snap swings about 1.4 EPA here, touchdowns and
 * interceptions most of it, so 200 snaps place a pattern within 0.14 and 600 within 0.08.
 *
 * `inGames` was measured by holding each summer's table against the season after it, in leagues on classic where no staff
 * had read it (18 seasons, each tried twice): a play's own worth came true 0.34 to 0.48 as much as practice said, since
 * staffs run and defenses study what works; a call's edge against a play 1.14 to 1.37 times over, since the estimate is
 * careful; a call's worth overall 0.74 to 0.92.
 * Which package is out there made no difference that could be measured, so the call is its coverage and rushers alone.
 */
export const DEFAULT_MATRIX_CONFIG: MatrixConfig = {
  maxSnaps: 3000, lookShare: 0.55, looks: 40, again: 15, byUse: 0.7, keep: 0.8, stands: 3, evenCalls: 0.5,
  mastery: 0.6, familiarity: 0.5, lineups: 4,
  doubt: { kind: 120, family: 120, personnel: 120, play: 120, coverage: 240, rushers: 180, kind_coverage: 200, kind_rushers: 200, men_coverage: 200, men_rushers: 200, play_coverage: 150, play_rushers: 150, play_call: 200 },
  sweeps: 12, inGames: { play: 0.45, matchup: 0.9, call: 0.65 }, filmWorth: 60, offense: false,
  find: { minTries: 80, minPlays: 2, flagGap: 0.1, flagErrors: 1.8, callErrors: 3, most: 8, overlap: 0.5, confirm: 200, confirmMost: 600, goOnErrors: 1, confirmGap: 0.05, confirmErrors: 2, answers: 2, answerSnaps: 150 },
};
