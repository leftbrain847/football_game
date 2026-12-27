/**
 * The config the every-attribute tests were written and calibrated for (import it first): everything set in full by
 * ./attributes_off.ts (the weight bins by snaps, the regression's bar 0, the bins' bars 2), then the height bins and the
 * body measures in the regression on (`UsageConfig.heights.enabled`, `UsageConfig.ratings.measures.enabled`). What
 * ships is all four on at bar 2.5 (J, 2026-12-27); these tests check the feature itself, at the bar their numbers were
 * measured at. `SHIPPED` is the config as it ships, for the tests that hold the defaults.
 */
import { SHIPPED } from './attributes_off';
import { DEFAULT_USAGE_CONFIG, type UsageConfig } from '../../src/league/usage/config';

export { SHIPPED };

DEFAULT_USAGE_CONFIG.heights.enabled = true;
DEFAULT_USAGE_CONFIG.ratings.measures.enabled = true;

/** All four on, at bar 2 (the bar these tests' numbers were measured at): the two above, the regression's standard-error bar and the weight bins kept by players. */
export const ALL_ON: UsageConfig = {
  ...DEFAULT_USAGE_CONFIG,
  heights: { ...DEFAULT_USAGE_CONFIG.heights, enabled: true, minZ: 2 },
  ratings: { ...DEFAULT_USAGE_CONFIG.ratings, minZ: 2, measures: { ...DEFAULT_USAGE_CONFIG.ratings.measures, enabled: true } },
  bodies: { ...DEFAULT_USAGE_CONFIG.bodies, byPlayers: { ...DEFAULT_USAGE_CONFIG.bodies.byPlayers, enabled: true, minZ: 2 } },
};
