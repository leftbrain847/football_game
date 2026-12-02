/**
 * League explorer settings: every tunable of the query engine, each with its documented default. The UI reads its own
 * layout settings from src/client/explore; nothing here touches the DOM.
 */
import type { RatingKey } from '../../../engine/src';

export interface FormulaLimits {
  /** Longest formula text, in characters. */
  maxLength: number;
  /** Most nodes (numbers, names, operators, calls) in one formula. */
  maxNodes: number;
  /** Deepest nesting of parentheses and calls. */
  maxDepth: number;
}

export interface SimilarityConfig {
  /** Columns compared by "players like X" when the caller names none: every rating plus the body. */
  columns: readonly string[];
  /** How many lookalikes come back by default. */
  k: number;
}

export interface ExploreConfig {
  formula: FormulaLimits;
  similarity: SimilarityConfig;
  /** Percentile buckets a cell's colour is picked from (0 = worst bucket … buckets − 1 = best). */
  colourBuckets: number;
  /** Players side by side in the compare view, at most. */
  compareMax: number;
  /** Saved views kept, at most (oldest dropped first). */
  savedViewsMax: number;
  /** Shortest and longest name a saved view or formula column may have. */
  nameMax: number;
  /** Draft round shown for undrafted players when sorting by round (one past the last real round). */
  undraftedRound: number;
}

const RATING_COLS: readonly RatingKey[] = [
  'speed', 'acceleration', 'agility', 'strength', 'passBlock', 'runBlock', 'passRush', 'blockShedding', 'tackling', 'hands',
  'routeRunning', 'coverage', 'awareness', 'throwPower', 'throwAccuracy', 'ballSecurity', 'elusiveness', 'kickPower', 'kickAccuracy',
];

export const DEFAULT_EXPLORE_CONFIG: ExploreConfig = {
  formula: { maxLength: 240, maxNodes: 120, maxDepth: 24 },
  similarity: { columns: [...RATING_COLS, 'height', 'weight'], k: 10 },
  colourBuckets: 9,
  compareMax: 4,
  savedViewsMax: 40,
  nameMax: 40,
  undraftedRound: 8,
};
