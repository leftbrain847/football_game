/**
 * Every setting of the warehouse's index, rollups and influences, with its default. Pure data.
 */
import { DEFAULT_PLAYS } from '../../../engine/src/config/plays';
import { DEFAULT_VERDICT_CONFIG, type VerdictConfig } from '../longrun/verdict';

export interface IndexConfig {
  /** Distance buckets: bucket = how many edges are ≤ yards to go (1–3, 4–6, 7–10, 11+ with the defaults). */
  distanceEdges: number[];
  /** Field zones by yards to the goal: zone = how many edges are ≤ it (inside 10, 10–19, 20–49, 50–79, 80+). */
  zoneEdges: number[];
  /** The carrier's body bin: weight rounded down to this many pounds (the league tape's `weightBinLb`). */
  weightBinLb: number;
  /** A successful snap: this share of the distance on downs 1, 2, 3, 4 (the league's `game.success`), or a first down or score. */
  success: number[];
  /** The engine's own plays: which are runs (family `engine:<id>`). */
  enginePlays: { id: string; type: string }[];
  /** An explosive play (the `result` column): a run or a pass that gains at least this many whole yards. */
  explosiveYards: { run: number; pass: number };
}

export const DEFAULT_INDEX_CONFIG: IndexConfig = {
  distanceEdges: [4, 7, 11],
  zoneEdges: [10, 20, 50, 80],
  weightBinLb: 10,
  success: [0.4, 0.6, 1, 1],
  enginePlays: [...DEFAULT_PLAYS.entries.map((p) => ({ id: p.id, type: p.type })), { id: 'kneel', type: 'run' }, { id: 'spike', type: 'pass' }],
  explosiveYards: { run: 10, pass: 20 },
};

export interface RollupConfig {
  /** Programs left out of the copy graph (every team has them): engine plays and the standard book. */
  copySkip: string[];
  /** A family has declined once its share falls to this fraction of its peak (after the peak). */
  declineRatio: number;
}

export const DEFAULT_ROLLUP_CONFIG: RollupConfig = { copySkip: ['e:', 'p:base.'], declineRatio: 0.5 };

export interface InfluenceConfig {
  /** Concept families: dominant as the long-run verdict judges it (share ≥ 20%, clearly better). */
  verdict: VerdictConfig;
  /** A defensive call has taken over at this share of the league's snaps. */
  callShare: number;
  /** Carrier body: a shift in the median carrier's weight of this many pounds over `bodyWindow` seasons. */
  bodyShiftLb: number;
  bodyWindow: number;
  /** The body cube's bin width (the index's `weightBinLb`): the median is read within its bin, not snapped to one. */
  weightBinLb: number;
  /** Run/pass mix: a change in the run share of this much over `mixWindow` seasons. */
  mixShift: number;
  mixWindow: number;
  /** A first appearance counts only for a family that reaches this share in some season (else it's a one-off). */
  appearMinShare: number;
  /** Carrier moves: a move's win rate or its share of all moves shifting this much over `moveWindow` seasons. */
  moveShift: number;
  moveWindow: number;
  /** A season's win rate for a move counts only with this many attempts (else it's noise). */
  moveMinAttempts: number;
}

export const DEFAULT_INFLUENCE_CONFIG: InfluenceConfig = {
  verdict: DEFAULT_VERDICT_CONFIG,
  callShare: 0.25,
  bodyShiftLb: 10,
  bodyWindow: 5,
  weightBinLb: DEFAULT_INDEX_CONFIG.weightBinLb,
  mixShift: 0.1,
  mixWindow: 5,
  appearMinShare: 0.05,
  moveShift: 0.1,
  moveWindow: 5,
  moveMinAttempts: 30,
};
