import { describe, expect, it } from 'vitest';
import { prefsOf } from '../../src/league/adapt/prefs';
import type { TeamStaff } from '../../src/league/adapt/staff';
import { emptyTape } from '../../src/league/match';

const staff = (trust: number): TeamStaff => ({ teamId: 't', style: { runLean: 0, trust, curiosity: 0, copycat: 0 }, book: [], beliefs: {}, defense: {},
  bodies: { 'RB:240': [400, 120], 'RB:200': [400, -40], 'WR:190': [300, 30] } });

describe('body preferences', () => {
  it('a staff values the bodies its film says win, more the more it trusts the film, within the cap', () => {
    const p = prefsOf(staff(0.5), null);
    expect(p['RB:240']!).toBeGreaterThan(0);
    expect(p['RB:200']!).toBeLessThan(0);
    // One body at a position: nothing to compare it with.
    expect(p['WR:190']).toBeUndefined();
    expect(prefsOf(staff(0.8), null)['RB:240']!).toBeGreaterThan(p['RB:240']!);
    expect(prefsOf(staff(50), null)['RB:240']).toBe(0.25);
  });

  it("this season's carries count before they're studied", () => {
    const t = emptyTape();
    t.carriers['RB:200'] = [2000, 0, 0, 0, 0, 120000];
    expect(prefsOf(staff(1), t)['RB:200']!).toBeGreaterThan(0);
  });
});
