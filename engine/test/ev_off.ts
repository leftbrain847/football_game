/**
 * Import first in a test file written against the engine before `moves.ai.ev.enabled` went on by default (2026-12-27,
 * docs/decisions/switch_on_3.md) and whose configs or fixtures are built as the file loads: the switch is off for the
 * whole file. `SHIPPED_EV` is how it ships, for a test that holds the default. See ./before_ev.ts for the narrower ways.
 */
import { DEFAULT_GAME_CONFIG } from '../src';

export const SHIPPED_EV: boolean = DEFAULT_GAME_CONFIG.moves.ai.ev.enabled;

DEFAULT_GAME_CONFIG.moves.ai.ev.enabled = false;
