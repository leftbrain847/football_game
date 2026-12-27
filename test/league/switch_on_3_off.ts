/**
 * Import first in a test file written against the league and engine before the third switch-on (2026-12-27,
 * docs/decisions/switch_on_3.md) and whose worlds or fixtures are built as the file loads: both of that day's switches
 * are off for the whole file (the one expected-points table here; the engine's carriers by expected points and their
 * move and tackle physics through engine/test/ev_off.ts). See ./before_one_ep.ts for the narrower ways.
 */
import '../../engine/test/ev_off';
import { DEFAULT_ONE_EP } from '../../src/league/adapt/ep_table';

DEFAULT_ONE_EP.enabled = false;
