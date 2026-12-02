/**
 * Trade settings: how AI teams value players and picks, and the rules that keep trades fair-feeling. Every number the
 * trade code reads lives here with its documented default; nothing in src/franchise/trade hard-codes one.
 *
 * Value units: a league-average starter in his prime, at a position of weight 1, starting for the team, is worth
 * `player.starterValue` (100). A star is a few hundred; a camp body is worth less than the roster spot he takes.
 */
import type { Phase } from '../config';
import type { Position } from '../positions';

/** What a team is playing for this year. Changes how it weighs now against later. */
export type TeamMode = 'contender' | 'middle' | 'rebuilding';
export const TEAM_MODES: readonly TeamMode[] = ['contender', 'middle', 'rebuilding'];

export interface ModeWeights {
  /** Share of the gap to his (perceived) potential a team counts for a player still growing (0 = only today). */
  potentialWeight: number;
  /** Seasons ahead the team cares about: a player with fewer good years left loses value pro rata. */
  horizonYears: number;
  /** Multiplier on a player who would start for them (contenders pay for starters now). */
  starterPremium: number;
  /** Multiplier on every draft pick (rebuilders love picks). */
  pickMultiplier: number;
  /** Discount per year a pick is in the future (0.8 = next year's pick is worth 80 % of the same pick now). */
  futureDiscount: number;
}

export interface PlayerValueConfig {
  /** Value of a league-average starter in his prime at a weight-1 position who starts for the team. */
  starterValue: number;
  /** Overall points above (below) the position's average starter that double (halve) a player's value. */
  doublingPoints: number;
  /** How much each position matters (QB most, specialists least). Multiplies the player's value. */
  positionWeight: Record<Position, number>;
  /** Starters a team fields at each position (its scarcity: the first N at a position start). */
  starters: Record<Position, number>;
  /** Backups a team wants at each position after the starters (they keep `backupFactor` of their value). */
  backups: Record<Position, number>;
  /** Share of his value a backup keeps (he plays when a starter is hurt). */
  backupFactor: number;
  /** Share of his value a player buried on the depth chart keeps. */
  depthFactor: number;
  /**
   * Overall points below the next role up over which a player's value blends toward that role (a backup 1 point
   * behind the last starter is worth nearly a starter's price; one `roleBlendPoints` behind, a backup's).
   */
  roleBlendPoints: number;
  /** Extra multiplier when the team has fewer than `starters + backups` at his position without him (a need). */
  needBonus: number;
  /** Years past the end of his prime (decline age) a player still has useful seasons. */
  declineTailYears: number;
}

export interface ScoutNoiseConfig {
  /**
   * Standard deviation (overall points) of a team's read of a player's CURRENT level. Small: he plays on Sundays.
   * Each team's scouts get a quality 0..1 from the seed; sd runs from `max` (worst staff) to `min` (best staff).
   */
  current: { min: number; max: number };
  /** Same, for his POTENTIAL: big, because a ceiling is a guess. This is what makes undervalued players exist. */
  potential: { min: number; max: number };
  /** Noise multiplier for a team's read of its own players (they see them every day). */
  ownPlayerFactor: number;
  /**
   * Buyer's caution: share of the gap between a player's perceived potential and his current level that a team
   * believes when the player is NOT theirs (1 = believe their scouts fully). Stops "their scouts love my scrub" from
   * being farmed: a team buys proven ability, not hope it can't check.
   */
  outsidePotentialTrust: number;
  /**
   * Teams hear what the league thinks: their read of a player who isn't theirs is pulled this share of the way toward
   * the league consensus (the truth, on average). Without it, shopping a scrub to all 31 teams finds the one whose
   * scouts misread him most.
   */
  outsideConsensus: number;
}

export interface SchemeSpec {
  label: string;
  /** Multiplier on players at these positions for a team running this scheme. Missing = 1. */
  positionMultiplier: Partial<Record<Position, number>>;
}

export interface PickValueConfig {
  /** Value of the first overall pick in this year's draft. */
  firstPick: number;
  /** Value falls by this factor per pick (exponential: pick n is worth firstPick × decay^(n − 1)). */
  decayPerPick: number;
  /** Floor added to every pick: even a 7th-rounder is a lottery ticket. */
  floor: number;
  /** Rounds in the draft. */
  rounds: number;
  /** Future drafts a pick may be traded from (0 = only the next draft). */
  futureYears: number;
  /** Share of a future pick's slot projected from the owner's strength (the rest assumes the middle of the round). */
  futureProjectionWeight: number;
}

export interface AntiExploitConfig {
  /** Most assets on one side of a trade. More is refused outright ("too many moving parts"). */
  maxAssetsPerSide: number;
  /**
   * Diminishing returns on quantity: the receiving team counts its best incoming asset in full, the next at this
   * share, the next at this share squared, and so on. Ten nickels are not a dollar.
   */
  quantityDecay: number;
  /** Value it costs a team to make room for each incoming player (a roster decision, a lost look at someone else). */
  rosterSpotCost: number;
  /** Extra cost per player that pushes the active roster past its limit (they must cut a real player). */
  overLimitCost: number;
  /**
   * Stars aren't sold for piles: when a team gives up a player it values at `starValue` or more, the best single
   * thing coming back must be worth at least `starForQuantityRatio` of him.
   */
  starValue: number;
  starForQuantityRatio: number;
  /** The AI wants to win a trade by this share of what it gives up (0.05 = 5 % more value back than out). */
  acceptMargin: number;
  /** ...and by at least this many value points, so swapping nothing for nothing isn't a "win". */
  minGain: number;
  /** Below this share of the needed value, the AI doesn't counter, it just says no (a lowball). */
  insultRatio: number;
}

export interface TradeWindowConfig {
  /** Phases in which trades are allowed. */
  openPhases: readonly Phase[];
  /** Last regular-season week trades are allowed (the trade deadline). */
  deadlineWeek: number;
}

export interface TeamModeConfig {
  /** Share of the league, by strength, that plays as contenders (strongest first). */
  contenderShare: number;
  /** Share of the league, by strength, that rebuilds (weakest first). */
  rebuildingShare: number;
  weights: Record<TeamMode, ModeWeights>;
}

export interface TradeConfig {
  player: PlayerValueConfig;
  scout: ScoutNoiseConfig;
  /** Offensive schemes AI teams run (each team gets one from the seed until the depth-fit model sets it). */
  schemes: Record<string, SchemeSpec>;
  picks: PickValueConfig;
  antiExploit: AntiExploitConfig;
  window: TradeWindowConfig;
  modes: TeamModeConfig;
}

export const DEFAULT_TRADE_CONFIG: TradeConfig = {
  player: {
    starterValue: 100,
    doublingPoints: 7,
    positionWeight: { QB: 1.8, OT: 1.1, DE: 1.1, CB: 1, WR: 1, DT: 0.9, S: 0.85, LB: 0.85, OG: 0.8, C: 0.8, TE: 0.8, RB: 0.75, K: 0.3, P: 0.25 },
    starters: { QB: 1, RB: 1, WR: 3, TE: 1, OT: 2, OG: 2, C: 1, DE: 2, DT: 2, LB: 3, CB: 3, S: 2, K: 1, P: 1 },
    backups: { QB: 1, RB: 2, WR: 2, TE: 1, OT: 1, OG: 1, C: 1, DE: 2, DT: 1, LB: 2, CB: 2, S: 1, K: 0, P: 0 },
    backupFactor: 0.35,
    depthFactor: 0.1,
    roleBlendPoints: 5,
    needBonus: 1.2,
    declineTailYears: 3,
  },
  scout: {
    current: { min: 1, max: 3 },
    potential: { min: 3, max: 10 },
    ownPlayerFactor: 0.3,
    outsidePotentialTrust: 0.6,
    outsideConsensus: 0.4,
  },
  schemes: {
    balanced: { label: 'Balanced', positionMultiplier: {} },
    power: { label: 'Power run', positionMultiplier: { RB: 1.2, OG: 1.15, TE: 1.1, C: 1.05, WR: 0.9 } },
    spread: { label: 'Spread', positionMultiplier: { WR: 1.15, QB: 1.05, RB: 0.9, TE: 0.9 } },
  },
  picks: { firstPick: 320, decayPerPick: 0.965, floor: 2, rounds: 7, futureYears: 2, futureProjectionWeight: 0.5 },
  antiExploit: {
    maxAssetsPerSide: 5,
    quantityDecay: 0.55,
    rosterSpotCost: 6,
    overLimitCost: 15,
    starValue: 150,
    starForQuantityRatio: 0.55,
    acceptMargin: 0.05,
    minGain: 2,
    insultRatio: 0.35,
  },
  window: { openPhases: ['preseason', 'regular_season', 'offseason', 'draft', 'free_agency'], deadlineWeek: 9 },
  modes: {
    contenderShare: 0.3,
    rebuildingShare: 0.3,
    weights: {
      contender: { potentialWeight: 0.35, horizonYears: 2, starterPremium: 1.2, pickMultiplier: 0.85, futureDiscount: 0.75 },
      middle: { potentialWeight: 0.5, horizonYears: 3, starterPremium: 1, pickMultiplier: 1, futureDiscount: 0.8 },
      rebuilding: { potentialWeight: 0.7, horizonYears: 5, starterPremium: 0.9, pickMultiplier: 1.2, futureDiscount: 0.9 },
    },
  },
};
