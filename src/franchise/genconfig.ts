/**
 * Settings for the player and roster generators (generate.ts), each with its default documented. Rating means are
 * the position baselines (positions.ts); these say how far players spread around them.
 */
import type { DevCurveId, TraitId } from './config';
import type { DepthSlot } from './depth';
import type { Position } from './positions';
import type { RatingKey } from '../../engine/src';

/** Quality tiers. A team's starters are its stars and starters; role players and depth sit behind them. */
export const TIERS = ['star', 'starter', 'role', 'depth', 'practice'] as const;
export type Tier = (typeof TIERS)[number];

export interface TierSpec {
  /** Rating points added to every skill rating, against the position baseline (a league-average starter). */
  offset: number;
  /** Age: mean and spread (years). */
  age: { mean: number; sd: number };
  /** Chance he went undrafted, and the draft-round weights (rounds 1..n) when drafted. */
  undrafted: number;
  rounds: number[];
}

export interface PositionPlan {
  /** Active roster players at the position. */
  count: number;
  /** How many of them start (the slots a star can land in). */
  starters: number;
  /** How many of the rest are role players (the others are depth). */
  role: number;
  /** Practice squad players at the position. */
  practice: number;
}

export interface GenConfig {
  tiers: Record<Tier, TierSpec>;
  /** Per position: roster counts. Defaults sum to 53 active and 16 on the practice squad. */
  plan: Record<Position, PositionPlan>;
  /** Stars per team, inclusive range: each team gets the same talent budget, spent differently. */
  starsPerTeam: { min: number; max: number };
  /**
   * Units a team can lean towards. Each team draws one favoured and one thin unit: stars prefer the favoured
   * unit, and its starters get `unitTilt` points while the thin unit's lose them, so teams differ but even out.
   */
  units: Record<string, readonly Position[]>;
  unitTilt: number;
  /** A star lands in his team's favoured unit with this weight (1 elsewhere). */
  starFavourWeight: number;
  /** Spread of one player's overall talent (shared by all his skill ratings), in rating points. */
  talentSd: number;
  /** Spread of each rating around his level, in rating points. */
  ratingSd: number;
  /** Ratings the position doesn't use (baseline at the floor) spread this much instead. */
  offSkillSd: number;
  /** Highest rating a generated player starts with. */
  ratingCap: number;
  /** Per inch of height over the position mean: rating change (positive for reach, negative for quickness). */
  heightEffect: Partial<Record<RatingKey, number>>;
  /** Per 10 lb over the position mean: rating change. */
  weightEffect: Partial<Record<RatingKey, number>>;
  /** Development curves and their odds. */
  devCurves: Record<DevCurveId, number>;
  /** Potential: the room to grow is (years to peak) × growthPerYear × a factor drawn in this range. */
  potentialRoom: { min: number; max: number };
  /** Personality: mean and spread for every trait score. */
  personality: { mean: number; sd: number };
  /** Chance a player carries each trait, and the most he can have. Traits in one pair never go together. */
  traitChance: number;
  maxTraits: number;
  exclusiveTraits: readonly (readonly [TraitId, TraitId])[];
  /** Chance he's left-handed (or left-footed). */
  leftHanded: number;
  /** Tries for a full name nobody in the league has before accepting a repeat. */
  nameTries: number;
  /** Kick and punt returners are ranked by these rating weights. */
  returnerWeights: Partial<Record<RatingKey, number>>;
  /** Auto depth chart: points off a player's score per step down a slot's `eligible` list. */
  outOfPositionPenalty: number;
  /** Auto depth chart: players listed per slot. */
  depthPerSlot: number;
  /** Auto depth chart: slots are filled in this order, and a player starts in only one slot per side. */
  fillOrder: readonly DepthSlot[];
}

export const DEFAULT_GEN: GenConfig = {
  tiers: {
    star: { offset: 12, age: { mean: 27, sd: 2.5 }, undrafted: 0.04, rounds: [6, 3, 2, 1, 0.5, 0.4, 0.3] },
    starter: { offset: -2, age: { mean: 27, sd: 3 }, undrafted: 0.1, rounds: [3, 3, 3, 2, 1.5, 1, 1] },
    role: { offset: -8, age: { mean: 26, sd: 3 }, undrafted: 0.25, rounds: [1, 1.5, 2, 2, 2, 2, 2] },
    depth: { offset: -14, age: { mean: 24.5, sd: 2.5 }, undrafted: 0.45, rounds: [0.3, 0.6, 1, 1.5, 2, 2.5, 3] },
    practice: { offset: -18, age: { mean: 23, sd: 1.2 }, undrafted: 0.7, rounds: [0, 0, 0.2, 0.5, 1, 2, 3] },
  },
  plan: {
    QB: { count: 3, starters: 1, role: 1, practice: 1 },
    RB: { count: 4, starters: 1, role: 1, practice: 1 },
    WR: { count: 6, starters: 3, role: 1, practice: 2 },
    TE: { count: 3, starters: 1, role: 1, practice: 1 },
    OT: { count: 4, starters: 2, role: 1, practice: 2 },
    OG: { count: 4, starters: 2, role: 1, practice: 1 },
    C: { count: 2, starters: 1, role: 0, practice: 1 },
    DE: { count: 4, starters: 2, role: 1, practice: 2 },
    DT: { count: 4, starters: 2, role: 1, practice: 1 },
    LB: { count: 7, starters: 3, role: 2, practice: 2 },
    CB: { count: 6, starters: 3, role: 1, practice: 1 },
    S: { count: 4, starters: 2, role: 1, practice: 1 },
    K: { count: 1, starters: 1, role: 0, practice: 0 },
    P: { count: 1, starters: 1, role: 0, practice: 0 },
  },
  starsPerTeam: { min: 3, max: 5 },
  units: {
    passing: ['QB', 'WR', 'TE'],
    running: ['RB', 'OT', 'OG', 'C'],
    front: ['DE', 'DT', 'LB'],
    secondary: ['CB', 'S'],
  },
  unitTilt: 2,
  starFavourWeight: 3,
  talentSd: 3,
  ratingSd: 5,
  offSkillSd: 8,
  ratingCap: 99,
  heightEffect: { agility: -0.8, hands: 0.6, coverage: 0.5, passBlock: 0.4 },
  weightEffect: { strength: 2.5, speed: -2, acceleration: -1.5, runBlock: 1 },
  devCurves: { early: 2, standard: 5, late: 2, lasting: 1 },
  potentialRoom: { min: 0.2, max: 1.3 },
  personality: { mean: 55, sd: 16 },
  traitChance: 0.07,
  maxTraits: 2,
  exclusiveTraits: [['iron_man', 'brittle'], ['quiet_pro', 'showman'], ['big_stage', 'streaky']],
  leftHanded: 0.1,
  nameTries: 30,
  returnerWeights: { speed: 3, acceleration: 2, elusiveness: 2, ballSecurity: 1.5, hands: 1 },
  outOfPositionPenalty: 6,
  depthPerSlot: 4,
  fillOrder: ['QB', 'RB', 'X', 'Z', 'Y', 'LT', 'RT', 'LG', 'RG', 'C', 'H', 'RB2', 'Y2', 'LE', 'RE', 'LDT', 'RDT', 'MLB', 'WLB', 'SLB', 'CB1', 'CB2', 'FS', 'SS', 'NB', 'K', 'P', 'KR', 'PR'],
};
