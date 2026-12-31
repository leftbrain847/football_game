/** The Deals ending sheet changes the franchise as it stands, never the copy it drew (src/client/franchise/deals.ts). */
import { describe, expect, it } from 'vitest';
import type { FranchiseState } from '../../../src/franchise';
import { editNow } from '../../../src/client/franchise/deals';

const at = (week: number): FranchiseState => ({ extra: { week } }) as unknown as FranchiseState;
const mark = (s: FranchiseState): FranchiseState => ({ ...s, extra: { ...s.extra, promised: true } });

describe('a change made on the sheet', () => {
  it('goes onto the franchise the sheet is showing', () => {
    let state = at(3);
    expect(editNow({ state: () => state, keep: (n) => { state = n; return true; } }, state, mark)).toBe(true);
    expect(state.extra).toEqual({ week: 3, promised: true });
  });
  it('is not made when a sim has moved the season on since: the weeks played stay played', () => {
    const drawn = at(3);
    let state = at(9);
    expect(editNow({ state: () => state, keep: (n) => { state = n; return true; } }, drawn, mark)).toBe(false);
    expect(state.extra).toEqual({ week: 9 });
  });
  it('says so when the franchise can’t be saved now (the league is simming)', () => {
    const state = at(3);
    expect(editNow({ state: () => state, keep: () => false }, state, mark)).toBe(false);
  });
});
