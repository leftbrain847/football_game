/**
 * Franchise positions and the numbers that anchor them. A franchise position is finer than an engine role (OT, OG
 * and C all play the engine's `OL`); `engineRole` says which one it plays, and `null` (kicker, punter) means it is
 * read only by special teams.
 *
 * `baseline` is the rating of a league-average starter at the position, on the franchise's absolute 0–100 scale
 * (a corner's 91 speed is faster than a tackle's 52). The engine's ratings are relative to its role defaults
 * (50 = plays like the role default), so `toEngineRatings` (ratings.ts) maps a player through his position's
 * baseline: a league-average starter is exactly the engine's neutral. The generator (fr-gen) uses the same
 * baselines as its means, so the two can't drift apart.
 */
import type { DiskRole, Ratings, RatingKey } from '../../engine/src';

export const POSITIONS = ['QB', 'RB', 'WR', 'TE', 'OT', 'OG', 'C', 'DE', 'DT', 'LB', 'CB', 'S', 'K', 'P'] as const;
export type Position = (typeof POSITIONS)[number];
export type Side = 'offense' | 'defense' | 'special';

/** A normal-ish spread: mean and standard deviation. */
export interface Spread { mean: number; sd: number }

export interface PositionSpec {
  label: string;
  side: Side;
  /** The engine role this position plays (`null`: special teams only). */
  engineRole: Exclude<DiskRole, 'DEF'> | null;
  /** Body of a typical player, in inches and pounds. */
  heightIn: Spread;
  weightLb: Spread;
  /** Jersey numbers this position may wear, as inclusive ranges. */
  numbers: readonly (readonly [number, number])[];
  /** A league-average starter's ratings (missing keys take `RATING_FLOOR`). */
  baseline: Partial<Ratings>;
  /** Weights of the position's overall (display only; the engine never reads it). */
  overall: Partial<Record<RatingKey, number>>;
}

/** Baseline of any rating a position doesn't list: skills the position never uses. */
export const RATING_FLOOR = 30;

export const POSITION_SPECS: Record<Position, PositionSpec> = {
  QB: {
    label: 'Quarterback', side: 'offense', engineRole: 'QB',
    heightIn: { mean: 75, sd: 1.5 }, weightLb: { mean: 222, sd: 10 }, numbers: [[1, 19]],
    baseline: { speed: 62, acceleration: 64, agility: 62, strength: 55, awareness: 76, throwPower: 82, throwAccuracy: 78, ballSecurity: 66, elusiveness: 50, hands: 45 },
    overall: { throwAccuracy: 4, throwPower: 2, awareness: 3, ballSecurity: 1, speed: 0.5, elusiveness: 0.5 },
  },
  RB: {
    label: 'Running back', side: 'offense', engineRole: 'RB',
    heightIn: { mean: 70.5, sd: 1.5 }, weightLb: { mean: 214, sd: 10 }, numbers: [[20, 49], [1, 19]],
    baseline: { speed: 86, acceleration: 88, agility: 86, strength: 66, elusiveness: 80, ballSecurity: 76, hands: 64, routeRunning: 55, passBlock: 48, runBlock: 40, awareness: 64 },
    overall: { speed: 2, acceleration: 2, agility: 1.5, elusiveness: 2.5, ballSecurity: 1.5, strength: 1, hands: 1, passBlock: 0.5, awareness: 0.5 },
  },
  WR: {
    label: 'Wide receiver', side: 'offense', engineRole: 'WR',
    heightIn: { mean: 72.5, sd: 2 }, weightLb: { mean: 200, sd: 10 }, numbers: [[1, 19], [80, 89]],
    baseline: { speed: 89, acceleration: 88, agility: 86, strength: 52, hands: 80, routeRunning: 78, elusiveness: 70, ballSecurity: 66, awareness: 66, runBlock: 38 },
    overall: { speed: 2, acceleration: 1, agility: 1, hands: 2.5, routeRunning: 2.5, elusiveness: 1, awareness: 0.5 },
  },
  TE: {
    label: 'Tight end', side: 'offense', engineRole: 'TE',
    heightIn: { mean: 77, sd: 1 }, weightLb: { mean: 252, sd: 8 }, numbers: [[80, 89], [40, 49]],
    baseline: { speed: 75, acceleration: 74, agility: 70, strength: 72, hands: 72, routeRunning: 64, runBlock: 64, passBlock: 60, elusiveness: 52, ballSecurity: 68, awareness: 66 },
    overall: { hands: 2, routeRunning: 1.5, runBlock: 1.5, passBlock: 1, speed: 1, strength: 1, awareness: 0.5 },
  },
  OT: {
    label: 'Offensive tackle', side: 'offense', engineRole: 'OL',
    heightIn: { mean: 78, sd: 1 }, weightLb: { mean: 314, sd: 9 }, numbers: [[60, 79], [50, 59]],
    baseline: { speed: 52, acceleration: 58, agility: 54, strength: 84, passBlock: 80, runBlock: 76, awareness: 68 },
    overall: { passBlock: 3, runBlock: 2, strength: 1.5, agility: 1, awareness: 1 },
  },
  OG: {
    label: 'Offensive guard', side: 'offense', engineRole: 'OL',
    heightIn: { mean: 76.5, sd: 1 }, weightLb: { mean: 316, sd: 9 }, numbers: [[60, 79], [50, 59]],
    baseline: { speed: 48, acceleration: 56, agility: 50, strength: 86, passBlock: 76, runBlock: 80, awareness: 68 },
    overall: { runBlock: 3, passBlock: 2, strength: 2, awareness: 1 },
  },
  C: {
    label: 'Center', side: 'offense', engineRole: 'OL',
    heightIn: { mean: 75.5, sd: 1 }, weightLb: { mean: 305, sd: 8 }, numbers: [[50, 79]],
    baseline: { speed: 48, acceleration: 56, agility: 52, strength: 82, passBlock: 76, runBlock: 76, awareness: 76 },
    overall: { runBlock: 2.5, passBlock: 2.5, strength: 1.5, awareness: 2 },
  },
  DE: {
    label: 'Defensive end', side: 'defense', engineRole: 'DL',
    heightIn: { mean: 76.5, sd: 1.2 }, weightLb: { mean: 268, sd: 10 }, numbers: [[90, 99], [50, 79]],
    baseline: { speed: 74, acceleration: 78, agility: 70, strength: 78, passRush: 78, blockShedding: 72, tackling: 72, awareness: 64 },
    overall: { passRush: 3, blockShedding: 2, acceleration: 1, tackling: 1, strength: 1, awareness: 0.5 },
  },
  DT: {
    label: 'Defensive tackle', side: 'defense', engineRole: 'DL',
    heightIn: { mean: 75.5, sd: 1 }, weightLb: { mean: 308, sd: 12 }, numbers: [[90, 99], [50, 79]],
    baseline: { speed: 60, acceleration: 68, agility: 58, strength: 88, passRush: 68, blockShedding: 78, tackling: 72, awareness: 64 },
    overall: { blockShedding: 3, strength: 2, passRush: 2, tackling: 1, awareness: 0.5 },
  },
  LB: {
    label: 'Linebacker', side: 'defense', engineRole: 'LB',
    heightIn: { mean: 74, sd: 1.2 }, weightLb: { mean: 240, sd: 8 }, numbers: [[40, 59], [90, 99]],
    baseline: { speed: 78, acceleration: 80, agility: 74, strength: 72, tackling: 80, coverage: 58, blockShedding: 64, passRush: 56, awareness: 72, hands: 50 },
    overall: { tackling: 2.5, awareness: 2, blockShedding: 1.5, coverage: 1.5, speed: 1, passRush: 0.5 },
  },
  CB: {
    label: 'Cornerback', side: 'defense', engineRole: 'CB',
    heightIn: { mean: 71.5, sd: 1.5 }, weightLb: { mean: 193, sd: 7 }, numbers: [[20, 39], [1, 19]],
    baseline: { speed: 91, acceleration: 90, agility: 88, strength: 52, coverage: 80, tackling: 58, hands: 58, awareness: 70, elusiveness: 55 },
    overall: { coverage: 3, speed: 2, acceleration: 1, agility: 1, awareness: 1, tackling: 0.5, hands: 0.5 },
  },
  S: {
    label: 'Safety', side: 'defense', engineRole: 'S',
    heightIn: { mean: 72.5, sd: 1.3 }, weightLb: { mean: 205, sd: 7 }, numbers: [[20, 49], [1, 19]],
    baseline: { speed: 86, acceleration: 86, agility: 80, strength: 62, coverage: 74, tackling: 74, awareness: 74, hands: 56, blockShedding: 45 },
    overall: { coverage: 2, tackling: 2, awareness: 2, speed: 1.5, hands: 0.5 },
  },
  K: {
    label: 'Kicker', side: 'special', engineRole: null,
    heightIn: { mean: 72, sd: 2 }, weightLb: { mean: 195, sd: 10 }, numbers: [[1, 19]],
    baseline: { speed: 50, acceleration: 50, agility: 50, strength: 45, awareness: 50, kickPower: 80, kickAccuracy: 80 },
    overall: { kickPower: 1, kickAccuracy: 1.5 },
  },
  P: {
    label: 'Punter', side: 'special', engineRole: null,
    heightIn: { mean: 74, sd: 2 }, weightLb: { mean: 210, sd: 10 }, numbers: [[1, 19]],
    baseline: { speed: 50, acceleration: 50, agility: 50, strength: 48, awareness: 50, kickPower: 80, kickAccuracy: 76 },
    overall: { kickPower: 1.5, kickAccuracy: 1 },
  },
};

export const isPosition = (v: unknown): v is Position => typeof v === 'string' && (POSITIONS as readonly string[]).includes(v);
