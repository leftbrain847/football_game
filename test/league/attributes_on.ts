/**
 * Switches every-attribute evaluation on for a test file (import it first). The two switches
 * (`UsageConfig.heights.enabled`, `UsageConfig.ratings.measures.enabled`) ship off until their re-pin
 * PR turns them on; these tests check the feature itself.
 */
import { DEFAULT_USAGE_CONFIG } from '../../src/league/usage/config';

DEFAULT_USAGE_CONFIG.heights.enabled = true;
DEFAULT_USAGE_CONFIG.ratings.measures.enabled = true;
