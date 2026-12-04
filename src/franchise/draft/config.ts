/**
 * Draft settings: every number the draft code reads, each with its documented default. Nothing in src/franchise/draft
 * hard-codes a count, a weight or a chance.
 */
import { DEFAULT_GEN, type Tier } from '../genconfig';
import { POSITIONS, type Position } from '../positions';

/** How a new franchise starts (the new-franchise screen's three choices). */
export const START_MODES = ['post_draft', 'pre_draft', 'full_draft'] as const;
export type StartMode = (typeof START_MODES)[number];

/** A draft's kind: a yearly rookie draft (full rosters, a class of prospects) or a full draft of every player. */
export type DraftKind = 'rookie' | 'full';

export interface DraftClassConfig {
  /** Prospects per pick in the draft (1.5 = half again as many prospects as picks; the rest go undrafted). */
  perPick: number;
  /** Prospects' age at the draft: mean and spread (years). */
  age: { mean: number; sd: number };
  /** Odds of each quality tier (the generator's tiers: star, starter, role, depth, practice). */
  tiers: Record<Tier, number>;
  /** Rating points added to every prospect on top of his tier (rookies start rawer than veterans). */
  rookieOffset: number;
}

export interface NeedConfig {
  /** Multiplier on a player at a position where the team has fewer than the roster minimum. */
  belowMin: number;
  /** Multiplier where the team has the minimum but fewer than its target count. */
  belowTarget: number;
  /** Multiplier per player already at or past the target (0.5: the first extra halves his value, the next quarters it). */
  surplusDecay: number;
  /** Players a team wants at each position (default: the generator's roster plan, 53 in all). Minimums are the roster config's. */
  targets: Record<Position, number>;
}

export interface CutConfig {
  /** When a team is over the limit after the draft: its keep score is overall + this share of the room to grow. */
  potentialWeight: number;
  /** A cut player with at most this many seasons goes to the practice squad if it has room; older ones are released. */
  practiceMaxExperience: number;
}

export interface DraftConfig {
  /** Rounds in a yearly rookie draft. */
  rookieRounds: number;
  /** Rounds in a full draft: enough to fill an active roster (53). Picks past the active limit fill the practice squad. */
  fullRounds: number;
  /** Snake order (every other round reversed) in each kind of draft. */
  snake: Record<DraftKind, boolean>;
  draftClass: DraftClassConfig;
  need: NeedConfig;
  /** Spread of each team's board noise (0.08: a team values a player about ±8 % off its model, fixed per player). */
  boardNoise: number;
  cut: CutConfig;
  /** Recent picks the draft room lists. */
  recentPicks: number;
  /** Most prospects on the user's watchlist (watch.ts). */
  watchMax: number;
}

export const DEFAULT_DRAFT_CONFIG: DraftConfig = {
  rookieRounds: 7,
  fullRounds: 53,
  snake: { rookie: false, full: true },
  draftClass: {
    perPick: 1.5,
    age: { mean: 21.8, sd: 0.8 },
    tiers: { star: 0.02, starter: 0.12, role: 0.26, depth: 0.3, practice: 0.3 },
    rookieOffset: -5,
  },
  need: { belowMin: 2.2, belowTarget: 1.3, surplusDecay: 0.5, targets: Object.fromEntries(POSITIONS.map((p) => [p, DEFAULT_GEN.plan[p].count])) as Record<Position, number> },
  boardNoise: 0.08,
  cut: { potentialWeight: 0.4, practiceMaxExperience: 2 },
  recentPicks: 6,
  watchMax: 60,
};
