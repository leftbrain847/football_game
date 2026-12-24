import { describe, expect, it } from 'vitest';
import { customPlayer, DEFAULT_TEST_SETUP as C, parseTestSetup, type TestSetup } from '../../../src/game';
import { BZ_QUICK, bzTestSetup, heldSetup, keepStored } from '../../../src/game/next/bz_setup';

const wide = bzTestSetup(C, true);
const tiny = customPlayer('O1', { heightIn: 12, weightLb: 100 }, 60, {}, wide), giant = customPlayer('D1', { heightIn: 156, weightLb: 1500 }, 60, {}, wide);
const plain = customPlayer('O2', { heightIn: 73, weightLb: 220 }, 50);
const team = { name: 'T', from: '', abbr: 'T', slots: { QB: [giant, plain] } };
const stored: TestSetup = { slots: { O1: tiny, D1: giant, O2: plain }, teams: { defense: team } };
const read = (s: TestSetup, c = wide): TestSetup => parseTestSetup(JSON.parse(JSON.stringify(s)), c);

describe('test setup with every body size', () => {
  it('off, the config is today\'s own; on, it allows every size and offers the quick picks', () => {
    expect(bzTestSetup(C, false)).toBe(C);
    expect(C.quick).toBeUndefined();
    expect(wide.limits.heightIn).toEqual({ min: 12, max: 156 });
    expect(wide.limits.weightLb).toEqual({ min: 100, max: 1500 });
    expect(wide.limits.rating).toEqual(C.limits.rating);
    for (const q of BZ_QUICK) expect(customPlayer('O1', q, 50, {}, wide)).toMatchObject({ heightIn: q.heightIn, weightLb: q.weightLb });
    expect(read({ slots: { O1: { ...tiny, heightIn: 1, weightLb: 9999 } } }).slots.O1).toMatchObject({ heightIn: 12, weightLb: 1500 });
  });

  it('off, a stored setup plays exactly as today\'s parser reads it', () => {
    expect(heldSetup(read(stored), C)).toEqual(read(stored, C));
    expect(heldSetup(read({ slots: {} }), C)).toEqual({ slots: {} });
    expect(heldSetup(read(stored), wide)).toEqual(stored);
  });

  it('off, editing one man leaves the others\' stored sizes alone', () => {
    const shown = heldSetup(stored, C), mine = customPlayer('O3', { heightIn: 70, weightLb: 200 }, 50);
    expect(shown.slots.O1).toMatchObject({ heightIn: 60, weightLb: 140 });
    const one = { ...shown, slots: { ...shown.slots, O3: mine } }, kept = keepStored(stored, shown, one);
    expect(kept).toEqual({ ...stored, slots: { ...stored.slots, O3: mine } });
    // A second edit in the same sheet: O1 cleared, D1 replaced, the team dropped.
    const { O1: _gone, ...rest } = one.slots;
    expect(keepStored(kept, one, { slots: { ...rest, D1: plain } })).toEqual({ slots: { D1: plain, O2: plain, O3: mine } });
  });
});
