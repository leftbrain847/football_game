/** A rule that pays for a new play gets it found: see ./new_plays_found.ts. */
import { describe, it } from 'vitest';
import { FOUND, findsThem, standardCallsNone } from './new_plays_found';

describe('a rule that pays for a new play gets it found', () => {
  it(`league ${FOUND.leagues[1]} calls receiver carries once a rule pays for them`, { timeout: 1_800_000 }, () => findsThem(FOUND.leagues[1]!));
  it('a standard league calls none', { timeout: 1_800_000 }, () => standardCallsNone());
});
