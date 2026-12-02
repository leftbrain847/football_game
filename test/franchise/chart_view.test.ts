import { describe, expect, it } from 'vitest';
import { candidatesFor, compareAt, generateFranchise, placePlayer, previewMove, ratingDeltas, slotFit, teamChart } from '../../src/franchise';

const F = generateFranchise(5);
const T = F.league.teams[0]!.id;

describe('depth chart screen data', () => {
  it('candidates: everyone on the active roster by fit (out of position included), or one position', () => {
    const all = candidatesFor(F, T, 'off_base', 'RB');
    expect(all).toHaveLength(F.rosters[T]!.active.length);
    for (let i = 1; i < all.length; i++) expect(all[i - 1]!.fit).toBeGreaterThanOrEqual(all[i]!.fit);
    expect(all.some((r) => !r.natural && r.startsAt !== null)).toBe(true);
    const starter = teamChart(F, T).packages.off_base.RB![0];
    expect(all.find((r) => r.id === starter)!.depth).toBe(0);
    expect(candidatesFor(F, T, 'off_base', 'RB', 'position').every((r) => r.position === 'RB')).toBe(true);
    expect(all[0]!.why).toMatch(/^\d+ RB: /);
  });

  it('a preview is the move itself and its rating change', () => {
    const wr = candidatesFor(F, T, 'off_base', 'RB').find((r) => r.position === 'WR')!;
    const pv = previewMove(F, T, 'off_base', 'RB', wr.id);
    expect(pv.after).toEqual(placePlayer(F, T, 'off_base', 'RB', wr.id));
    expect(pv.all).toEqual(ratingDeltas(F, pv.after, T));
    expect(pv.pkg).toBe(pv.all.off_base ?? 0);
    if (pv.unit) expect(Math.abs(pv.unit.delta)).toBeGreaterThan(0);
  });

  it('compare lines two players up at a slot; measurables are facts, not wins', () => {
    const [a, b] = candidatesFor(F, T, 'off_base', 'RB');
    const c = compareAt(F, 'RB', a!.id, b!.id);
    expect(c.rows[0]).toEqual({ label: 'Overall here', a: slotFit(F, a!.id, 'RB').overall, b: slotFit(F, b!.id, 'RB').overall, higher: true });
    expect(c.rows.find((r) => r.label === 'trucking')).toBeDefined();
    expect(c.rows.filter((r) => !r.higher).map((r) => r.label)).toEqual(['height (in)', 'weight (lb)']);
  });
});
