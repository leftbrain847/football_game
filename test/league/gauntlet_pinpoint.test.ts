import { describe, expect, it } from 'vitest';
import { DEFAULT_GAUNTLET, GAUNTLET_SPECS, dailyGauntlet } from '../../src/league/gauntlet';
import { fitValue } from '../../src/league/gauntlet/draft';
import { clearRate } from './gauntlet_builds';

describe('Pinpoint passing (a sharp-armed quarterback is worth drafting)', () => {
  const pin = DEFAULT_GAUNTLET.bends.find((b) => b.id === 'pinpoint')!;

  it('a strong-armed QB clears it clearly more often than the backs, the big TE or average men', () => {
    const arm = clearRate('strongArm', ['pinpoint'], 300);
    const rivals = ['avg', 'heavyBack', 'lightBack', 'bigTe'].map((b) => clearRate(b, ['pinpoint'], 300));
    expect(arm).toBeGreaterThanOrEqual(Math.max(...rivals) + 3);
  }, 180_000);

  it('a snap-stage bend with a short badge, an icon from before 2019 and a group of its own kind of rule', () => {
    expect(pin.kinds).toEqual(['snap']);
    expect(pin.badge.split(' ').length).toBeLessThanOrEqual(3);
    expect(pin.icon).toBe('💪');
    expect(pin.group).toBe('play');
  });

  it('AI drafters value a sharp QB more on a day with it than on a standard day', () => {
    const g = dailyGauntlet('2027-01-01', GAUNTLET_SPECS.breaking);
    const on = (bends: typeof pin[]) => ({ stages: [{ index: 0, kind: 'snap' as const, bends, spot: { yardsToGoal: 65, distance: 10 } }] });
    const qb = g.pool.find((p) => p.pos === 'QB')!;
    const sharp = { ...qb, ratings: { ...qb.ratings, throwPower: qb.ratings.throwPower + 30, throwAccuracy: qb.ratings.throwAccuracy + 30 } };
    const edge = (day: ReturnType<typeof on>) => fitValue(day, sharp) - fitValue(day, qb);
    expect(edge(on([pin]))).toBeGreaterThan(edge(on([])));
  });
});
