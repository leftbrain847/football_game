import { describe, expect, it } from 'vitest';
import { REGIONS } from '../../../src/teams/names';
import { BIAS_IDS, DEFAULT_SCOUTING_CONFIG, POSITION_GROUPS, generateScouts, scoutName } from '../../../src/franchise/scouting';

describe('scouts', () => {
  const staff = generateScouts(5, 'staff', 40);

  it('are deterministic per seed and label, with unique ids', () => {
    expect(generateScouts(5, 'staff', 40)).toEqual(staff);
    expect(generateScouts(5, 'pool', 40)[0]).not.toEqual(staff[0]);
    expect(new Set(staff.map((s) => s.id)).size).toBe(staff.length);
  });

  it('list skills 1–5, strongest at home and in their specialties', () => {
    const S = DEFAULT_SCOUTING_CONFIG.scouts;
    for (const s of staff) {
      for (const r of REGIONS) expect(s.regionSkill[r]).toBeGreaterThanOrEqual(1), expect(s.regionSkill[r]).toBeLessThanOrEqual(5);
      expect(s.regionSkill[s.homeRegion]).toBeGreaterThanOrEqual(S.homeSkill[0]);
      expect(POSITION_GROUPS.filter((g) => s.groupSkill[g] >= S.strongGroupSkill[0]).length).toBeGreaterThanOrEqual(S.strongGroups);
      expect(scoutName(s)).toContain(' ');
    }
  });

  it('hide accuracy and up to two biases, and vary in both', () => {
    const S = DEFAULT_SCOUTING_CONFIG.scouts;
    for (const s of staff) {
      expect(s.hidden.accuracy).toBeGreaterThanOrEqual(S.accuracyMin);
      expect(s.hidden.accuracy).toBeLessThanOrEqual(S.accuracyMax);
      expect(s.hidden.biases.length).toBeLessThanOrEqual(2);
      for (const b of s.hidden.biases) expect(BIAS_IDS).toContain(b.kind);
    }
    expect(staff.some((s) => s.hidden.biases.length === 0)).toBe(true);
    expect(staff.some((s) => s.hidden.biases.length === 2)).toBe(true);
  });

  it('cost more when their résumé is better (not their hidden accuracy)', () => {
    const skill = (s: (typeof staff)[number]) => [...Object.values(s.regionSkill), ...Object.values(s.groupSkill)].reduce((a, b) => a + b, 0);
    const sorted = [...staff].sort((a, b) => skill(a) - skill(b));
    const mean = (l: typeof staff) => l.reduce((a, s) => a + s.salary, 0) / l.length;
    expect(mean(sorted.slice(-10))).toBeGreaterThan(mean(sorted.slice(0, 10)));
  });
});
