import { describe, expect, it } from 'vitest';
import { DEFAULT_DIFFICULTY, DIFFICULTY_AXES, guideOpacity, type DifficultyId } from '../../src/game/difficulty';

const LEVELS: DifficultyId[] = DEFAULT_DIFFICULTY.levels.map((l) => l.id);

describe('guide opacity: the pass target discs fade with the passing game level', () => {
  it('the table has a value for every axis and level, each 0-1', () => {
    for (const a of DIFFICULTY_AXES) for (const l of LEVELS) {
      const v = DEFAULT_DIFFICULTY.guide[a][l];
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });

  it('full at Rookie, gone at Hall of Fame, and never brighter at a harder level', () => {
    for (const a of DIFFICULTY_AXES) {
      expect(guideOpacity(a, 'rookie')).toBe(1);
      expect(guideOpacity(a, 'hallOfFame')).toBe(0);
      for (let i = 1; i < LEVELS.length; i++) expect(guideOpacity(a, LEVELS[i]!)).toBeLessThanOrEqual(guideOpacity(a, LEVELS[i - 1]!));
    }
  });

  it('reads the config table it is given, and falls back to the default for an unknown level', () => {
    const d = { ...DEFAULT_DIFFICULTY, guide: { run: { ...DEFAULT_DIFFICULTY.guide.run, pro: 0.42 }, pass: DEFAULT_DIFFICULTY.guide.pass } };
    expect(guideOpacity('run', 'pro', d)).toBe(0.42);
    expect(guideOpacity('pass', 'pro', d)).toBe(DEFAULT_DIFFICULTY.guide.pass.pro);
    expect(guideOpacity('pass', 'nonsense' as DifficultyId)).toBe(0);
  });
});
