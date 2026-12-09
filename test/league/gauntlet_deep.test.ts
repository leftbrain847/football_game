import { describe, expect, it } from 'vitest';
import { DEFAULT_GAUNTLET, GAUNTLET_SPECS, dailyGauntlet, stageGoal } from '../../src/league/gauntlet';
import { fitValue } from '../../src/league/gauntlet/draft';
import { BUILDS, clearRate } from './gauntlet_builds';

describe('Long bombs (deep receivers are worth drafting)', () => {
  const bombs = DEFAULT_GAUNTLET.bends.find((b) => b.id === 'bombs')!;

  it('a deep, fast pair of receivers clears it clearly more often than a sure-handed pair', () => {
    const deep = clearRate('deep', ['bombs'], 300), sure = clearRate('sureHands', ['bombs'], 300);
    expect(deep).toBeGreaterThanOrEqual(sure + 4);
  }, 120_000);

  it('a snap stage with it needs at least 20 yards (held to the goal line), a short badge and an icon', () => {
    expect(bombs.badge.split(' ').length).toBeLessThanOrEqual(3);
    expect(bombs.icon).toBe('🚀');
    let seen = 0;
    for (let d = 1; d <= 28 && seen < 3; d++) {
      const g = dailyGauntlet(`2027-02-${String(d).padStart(2, '0')}`, GAUNTLET_SPECS.breaking);
      for (const s of g.stages) if (s.bends.some((b) => b.id === 'bombs')) {
        seen++;
        expect(s.spot!.distance).toBeGreaterThanOrEqual(Math.min(20, s.spot!.yardsToGoal));
        expect(stageGoal(s)).toMatch(/Gain|Score/);
      }
    }
    expect(seen).toBeGreaterThan(0);
  });

  it('AI drafters value a fast receiver more on a day with it than on a standard day', () => {
    const g = dailyGauntlet('2027-01-01', GAUNTLET_SPECS.breaking);
    const on = (bends: typeof bombs[]) => ({ stages: [{ index: 0, kind: 'snap' as const, bends, spot: { yardsToGoal: 65, distance: 20 } }] });
    const wr = g.pool.find((p) => p.pos === 'WR')!;
    const fast = { ...wr, ratings: { ...wr.ratings, speed: wr.ratings.speed + 30, acceleration: wr.ratings.acceleration + 30 } };
    const edge = (day: ReturnType<typeof on>) => fitValue(day, fast) - fitValue(day, wr);
    expect(edge(on([bombs]))).toBeGreaterThan(edge(on([])));
  });

  it.runIf(!!process.env.MEASURE)('measures', () => {
    const n = Number(process.env.N ?? 300);
    const spot = process.env.SPOT ? { yardsToGoal: Number(process.env.SPOT.split(',')[0]), distance: Number(process.env.SPOT.split(',')[1]) } : undefined;
    for (const bend of process.env.MEASURE!.split(';')) {
      const ids = bend && bend !== 'standard' ? bend.split('+') : [];
      console.log('M', bend, Object.keys(BUILDS).map((b) => `${b} ${clearRate(b, ids, n, spot)}`).join('  '));
    }
  }, 3_600_000);
});
