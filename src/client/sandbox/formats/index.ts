/**
 * The House rules tab's three formats, on trial (J, 2026-12-29: "give me a toggle for all 3 so I can continue UAT with
 * each and decide on 1"). To drop one: delete its folder, its test (`test/client/house_rule_<name>.test.ts`) and its line
 * here, and take it out of `test/client/house_rule_formats.test.ts`. With one left, the switch is not drawn.
 */
import { chainFormat } from './chain';
import { ideaFormat } from './idea';
import { sentenceFormat } from './sentence';
import type { FormatSpec } from './types';

/** In the order the switch shows them; the first is the default. */
export const FORMATS: readonly FormatSpec[] = [sentenceFormat, chainFormat, ideaFormat];

export const FORMAT_WORDS = 'Trying out three ways to write house rules. Switch any time: your rules stay the same.';
