import { describe, expect, it } from 'vitest';
import { bodyInput, STANDING_UI, standingLive, toneFor } from '../../src/client/explore/standing';

describe('card standing figure plan', () => {
  it('reads a player into bodyOf with the kit position names', () => {
    expect(bodyInput({ position: 'OT', heightIn: 78, weightLb: 315 })).toEqual({ heightIn: 78, weightLb: 315, position: 'T' });
    expect(bodyInput({ position: 'OG', heightIn: 76, weightLb: 310 }).position).toBe('G');
    expect(bodyInput({ position: 'WR', heightIn: 72, weightLb: 200 })).toEqual({ heightIn: 72, weightLb: 200, position: 'WR' });
  });
  it('picks the kit skin tone by lightness, medium when the skin is missing or malformed', () => {
    expect(toneFor('#f1c9a5')).toBe('light');
    expect(toneFor('#a0714f')).toBe('medium');
    expect(toneFor('#3b2417')).toBe('dark');
    expect(toneFor(undefined)).toBe('medium');
    expect(toneFor('brown')).toBe('medium');
  });
  it("starts with no live figure and a sized slot (the WebGL build and the card's stale-build token are checked by hand in a browser, see the PR)", () => {
    expect(standingLive()).toBe(0);
    expect(STANDING_UI.size[0]).toBeGreaterThan(0);
  });
});
