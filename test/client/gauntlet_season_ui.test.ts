import { describe, expect, it } from 'vitest';
import { articleFor, SEASON_STAGE_UI } from '../../src/client/gauntlet/season';

describe('season stage words', () => {
  it('says "an 8-team league", not "a 8-team"', () => {
    expect(SEASON_STAGE_UI.rule).toMatch(/\ban 8-team league\b/);
  });
  it('picks a or an by how the number is said', () => {
    for (const n of [8, 11, 18, 80, 800, 11000]) expect(articleFor(n)).toBe('an');
    for (const n of [1, 6, 10, 12, 16, 32, 100, 110, 180]) expect(articleFor(n)).toBe('a');
  });
});

describe('XP sheet labels', () => {
  it('every rating XP can raise has a short name (no raw keys like "passBlock" on the sheet)', async () => {
    const { GAUNTLET_UI } = await import('../../src/client/gauntlet/screen');
    const { DEFAULT_GAUNTLET } = await import('../../src/league/gauntlet');
    const { RATING_GROUPS } = await import('../../src/league/sandbox');
    for (const g of DEFAULT_GAUNTLET.xp.groups) for (const k of RATING_GROUPS[g]) expect(GAUNTLET_UI.short[k], k).toMatch(/^[A-Z]{3}$/);
  });
});
