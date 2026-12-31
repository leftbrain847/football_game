/**
 * The matchup matrix's settings (docs/decisions/new_learning.md; the plan's phase 4): how many practice snaps a summer
 * spends finding out which plays beat which defenses, how the results are pooled, and when something stands out enough
 * to act on. Only the new learning system reads any of this.
 */

/** What the pooled estimate is a sum of: each says which snaps share it. In the order they are fitted. */
export const FACTORS = ['kind', 'personnel', 'play', 'package', 'coverage', 'rushers', 'call', 'kind_package', 'personnel_package', 'kind_coverage', 'kind_rushers', 'play_call'] as const;
export type Factor = (typeof FACTORS)[number];

export interface MatrixConfig {
  enabled: boolean;
  /** First look: snaps each play gets, spread over the calls it could meet. Cut evenly when `maxSnaps` is short. */
  looks: number;
  /** Most snaps the first look may take, however many plays there are. What a phone's summer can afford. */
  maxSnaps: number;
  /** Share of the first look's calls drawn evenly from every call; the rest as often as staffs make them. */
  evenCalls: number;
  /** Held fixed for every play, so a matchup is about the play and not about who has run it longest (0 to 1). */
  mastery: number;
  /** How well every defense knows every play. 0.5 is the engine's own reactions, untouched. */
  familiarity: number;
  /** How many pairs of teams take the snaps in turn: the same pairs for every play. */
  lineups: number;
  /** Doubt about each part of the estimate, in snaps: a part seen this many times is believed halfway. */
  doubt: Record<Factor, number>;
  /** Rounds of fitting (each part against what the others leave). */
  sweeps: number;
  find: FindConfig;
}

export interface FindConfig {
  /** A pattern needs this many first-look snaps, from this many different plays, to be looked at. */
  minTries: number;
  minPlays: number;
  /** Flagged when the first look has it this far from the other plays (EPA a snap) and this many standard errors. */
  flagGap: number;
  flagErrors: number;
  /** Most patterns tried again. */
  most: number;
  /** Two patterns sharing more than this of their snaps are one: the clearer is kept. */
  overlap: number;
  /** Fresh snaps for a flagged pattern, and as many for the other plays against the same calls. */
  confirm: number;
  /** Real when the fresh snaps alone still have it this far apart, and this many standard errors. */
  confirmGap: number;
  confirmErrors: number;
  /** Calls tried as the answer to a confirmed pattern, and the fresh snaps each gets. 0: none are looked for. */
  answers: number;
  answerSnaps: number;
}

/**
 * `doubt`: one snap swings about 0.97 EPA and real matchups spread about 0.26 (measured, docs/away/learning_plan.md), so
 * a single matchup is believed halfway after about 14 snaps on its own. Parts shared by many matchups vary less.
 */
export const DEFAULT_MATRIX_CONFIG: MatrixConfig = {
  enabled: true,
  looks: 40, maxSnaps: 6000, evenCalls: 0.5,
  mastery: 0.6, familiarity: 0.5, lineups: 4,
  doubt: { kind: 40, personnel: 40, play: 40, package: 60, coverage: 60, rushers: 60, call: 90, kind_package: 90, personnel_package: 90, kind_coverage: 90, kind_rushers: 90, play_call: 60 },
  sweeps: 12,
  find: { minTries: 80, minPlays: 2, flagGap: 0.1, flagErrors: 2.5, most: 6, overlap: 0.5, confirm: 200, confirmGap: 0.05, confirmErrors: 1.64, answers: 3, answerSnaps: 100 },
};
