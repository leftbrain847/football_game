import { describe, expect, it } from 'vitest';
import { DEFAULT_RUN_PLAYS } from '../../engine/src';
import { DEFAULT_DIFFICULTY, DIFFICULTY_AXES, guideOpacity, type DifficultyId } from '../../src/game/difficulty';
import { DEFAULT_RUN_GUIDE, runHoleDots } from '../../src/game/run_guide';

const LEVELS: DifficultyId[] = DEFAULT_DIFFICULTY.levels.map((l) => l.id);
const inside = DEFAULT_RUN_PLAYS.find((p) => p.id === 'insideZone')!;

describe('run guide: the run axis fades on the same table as the pass discs', () => {
  it('the run guide table is 1 at Rookie, 0 at Hall of Fame, and never brighter at a harder level', () => {
    for (const l of LEVELS) expect(guideOpacity('run', l)).toBe(DEFAULT_DIFFICULTY.guide.run[l]);
    expect(guideOpacity('run', 'rookie')).toBe(1);
    expect(guideOpacity('run', 'hallOfFame')).toBe(0);
    for (const a of DIFFICULTY_AXES) for (let i = 1; i < LEVELS.length; i++) expect(guideOpacity(a, LEVELS[i]!)).toBeLessThanOrEqual(guideOpacity(a, LEVELS[i - 1]!));
  });

  it('each level gives dots at that level\'s run opacity, and none where it is 0', () => {
    for (const l of LEVELS) {
      const dots = runHoleDots({ losY: 30, spotX: 20, dir: 1, hole: inside.hole }, guideOpacity('run', l));
      const o = DEFAULT_DIFFICULTY.guide.run[l];
      if (o > 0) {
        expect(dots).toHaveLength(DEFAULT_RUN_GUIDE.dots);
        for (const d of dots) expect(d.opacity).toBe(o);
      } else expect(dots).toEqual([]);
    }
  });
});

describe('run guide: a run play puts its hole dots at the gap', () => {
  it('dots sit at the gap x (spot plus the hole, along the call direction) and step downfield from the hole', () => {
    const dots = runHoleDots({ losY: 30, spotX: 20, dir: -1, hole: inside.hole }, guideOpacity('run', 'rookie'));
    expect(dots).toHaveLength(DEFAULT_RUN_GUIDE.dots);
    for (const d of dots) expect(d.at.x).toBeCloseTo(20 - inside.hole.x, 9);
    expect(dots[0]!.at.y).toBeCloseTo(30 + inside.hole.y, 9);
    expect(dots[1]!.at.y - dots[0]!.at.y).toBeCloseTo(DEFAULT_RUN_GUIDE.spacingYds, 9);
  });

  it('no hole dots at Hall of Fame, for any run play', () => {
    for (const p of DEFAULT_RUN_PLAYS) expect(runHoleDots({ losY: 30, spotX: 20, dir: 1, hole: p.hole }, guideOpacity('run', 'hallOfFame'))).toEqual([]);
  });
});
