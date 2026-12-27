/**
 * The league as it was before every attribute was switched on (J, 2026-12-27), for a test file written against it
 * (import it first): the four usage switches off and each bar where it stood (the height bins and the weight bins by
 * players at 2 standard errors, the regression's at 0), set here in full so a test does not ride on what ships.
 * `SHIPPED` is the config as it ships, for the tests that hold the defaults.
 */
import { DEFAULT_USAGE_CONFIG, type UsageConfig } from '../../src/league/usage/config';

export const SHIPPED: UsageConfig = structuredClone(DEFAULT_USAGE_CONFIG);

DEFAULT_USAGE_CONFIG.heights.enabled = false;
DEFAULT_USAGE_CONFIG.heights.minZ = 2;
DEFAULT_USAGE_CONFIG.ratings.measures.enabled = false;
DEFAULT_USAGE_CONFIG.ratings.minZ = 0;
DEFAULT_USAGE_CONFIG.bodies.byPlayers.enabled = false;
DEFAULT_USAGE_CONFIG.bodies.byPlayers.minZ = 2;
// One worth (`oneWorth`, on by default since the second switch-on, 2026-12-27) is not in that league either: a man's
// worth is his overall and the league's read of his attributes, as these files assert it. Its own tests: draft_worth.test.ts.
DEFAULT_USAGE_CONFIG.oneWorth.enabled = false;
