/**
 * Switches every-attribute evaluation on for a test file (import it first): the height bins and the body measures in
 * the regression (`UsageConfig.heights.enabled`, `UsageConfig.ratings.measures.enabled`). They ship off until their
 * re-pin PR turns them on (docs/decisions/goldens.md); these tests check the feature itself. `SHIPPED` is the config
 * as it ships, for the tests that hold the defaults.
 */
import { DEFAULT_USAGE_CONFIG, type UsageConfig } from '../../src/league/usage/config';

export const SHIPPED: UsageConfig = structuredClone(DEFAULT_USAGE_CONFIG);

DEFAULT_USAGE_CONFIG.heights.enabled = true;
DEFAULT_USAGE_CONFIG.ratings.measures.enabled = true;

/** Everything the re-pin turns on, as one config: the two above, the regression's standard-error bar and the weight bins kept by players. */
export const ALL_ON: UsageConfig = {
  ...DEFAULT_USAGE_CONFIG,
  heights: { ...DEFAULT_USAGE_CONFIG.heights, enabled: true },
  ratings: { ...DEFAULT_USAGE_CONFIG.ratings, minZ: 2, measures: { ...DEFAULT_USAGE_CONFIG.ratings.measures, enabled: true } },
  bodies: { ...DEFAULT_USAGE_CONFIG.bodies, byPlayers: { ...DEFAULT_USAGE_CONFIG.bodies.byPlayers, enabled: true } },
};
