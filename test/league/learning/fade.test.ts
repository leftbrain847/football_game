/** Last year's calls give way to this year's (src/league/learning/fade.ts). */
import { describe, expect, it } from 'vitest';
import { mixInSeason } from '../../../src/league/adapt/learn';
import { fullLearning, type LeagueLearning } from '../../../src/league/learning/config';
import type { LearningNow } from '../../../src/league/learning/state';
import { emptyTape, type Tape, type TapeLine } from '../../../src/league/match';

const now = (l: LeagueLearning = {}): LearningNow => ({ config: fullLearning({ system: 'new', fade: { enabled: true }, ...l }), plays: {} });
const film = (n: number): Tape => ({ ...emptyTape(), teams: { them: { fresh: [n, 0, 0, 0, 0, 0] as TapeLine } } });
const last = { old: 700, older: 300 };
const share = (m: Record<string, number>, pid: string): number => (m[pid] ?? 0) / Object.values(m).reduce((a, b) => a + b, 0);

describe('what a defense expects in season', () => {
  it('100 snaps of a new play against 1,000 old ones is far past one in eleven', () => {
    expect(share(mixInSeason(last, film(100), 'them'), 'fresh')).toBeCloseTo(0.091, 3);
    expect(share(mixInSeason(last, film(100), 'them', undefined, 1, now()), 'fresh')).toBeGreaterThan(0.25);
  });
  it('moves with every snap he shows, and last year keeps its own shape', () => {
    const at = (n: number): Record<string, number> => mixInSeason(last, film(n), 'them', undefined, 1, now());
    expect(share(at(50), 'fresh')).toBeLessThan(share(at(100), 'fresh'));
    expect(share(at(100), 'fresh')).toBeLessThan(share(at(400), 'fresh'));
    expect(at(100)['old']! / at(100)['older']!).toBeCloseTo(7 / 3, 9);
  });
  it('before his first game, last year is all there is', () => {
    expect(mixInSeason(last, emptyTape(), 'them', undefined, 1, now())).toEqual(last);
  });
  it('a side that learns slowly fades it slowly, and one that doesn\'t learn not at all', () => {
    const at = (rate: number): number => share(mixInSeason(last, film(100), 'them', undefined, rate, now()), 'fresh');
    expect(at(0.5)).toBeLessThan(at(1));
    expect(mixInSeason(last, film(100), 'them', undefined, 0, now())).toEqual(last);
  });
  it('a team with little of last year on film loses none of it', () => {
    expect(mixInSeason({ old: 30 }, film(10), 'them', undefined, 1, now())).toEqual({ old: 30, fresh: 10 });
  });
  it('off, it is classic', () => {
    expect(mixInSeason(last, film(100), 'them', undefined, 1, now({ fade: { enabled: false } }))).toEqual(mixInSeason(last, film(100), 'them'));
  });
});
