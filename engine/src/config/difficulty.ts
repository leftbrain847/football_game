import type { DeepPartial } from '../math/merge';
import type { LayeredConfig } from './game';

export interface DifficultyLevel {
  id: string;
  label: string;
  /** Applied on top of the global + sport config when this level is selected. */
  overrides: DeepPartial<LayeredConfig>;
}

export interface DifficultyConfig {
  selectedId: string;
  /** Ordered easiest → hardest. */
  levels: DifficultyLevel[];
}

export const DEFAULT_DIFFICULTY: DifficultyConfig = {
  selectedId: 'pro',
  levels: [
    {
      id: 'rookie',
      label: 'Rookie',
      overrides: { formation: { defenseCount: 3 }, defense: { reactionDelayMs: 700, speedMultiplier: 0.85 } },
    },
    { id: 'pro', label: 'Pro', overrides: {} },
    {
      id: 'elite',
      label: 'Elite',
      overrides: { formation: { defenseCount: 5 }, defense: { reactionDelayMs: 200, speedMultiplier: 1 } },
    },
  ],
};
