import { describe, expect, it } from 'vitest';
import type { Archetype, SeasonSummary } from '../../src/league/history';
import { bodyEnds, bodyHistory, bodyPositions } from '../../src/league/insight';
import { feet, scaleOf } from '../../src/client/insight/bodies';

const body = (weightLb: number, n = 12): Archetype => ({ n, heightIn: 70, weightLb, overall: 70, age: 25, speed: 80, strength: 60 });
const year = (y: number, archetypes: SeasonSummary['archetypes']): Pick<SeasonSummary, 'year' | 'archetypes'> => ({ year: y, archetypes });

describe('what a starter looks like, season by season', () => {
  const history = [year(2031, { RB: body(230) }), year(2030, { RB: body(210), QB: body(220) }), year(2032, { RB: body(250), QB: body(224) }), year(2033, { RB: body(260), QB: body(226) })];

  it('reads the history in season order, with a gap where a position had no starter', () => {
    expect(bodyPositions(history)).toEqual(['QB', 'RB']);
    const qb = bodyHistory(history, 'QB');
    expect(qb.seasons).toEqual([2030, 2031, 2032, 2033]);
    expect(qb.by.weightLb).toEqual([220, null, 224, 226]);
    expect(qb.starters).toEqual([12, null, 12, 12]);
  });

  it('compares the first seasons with the last, the same number at each end, never overlapping', () => {
    const [qb, rb] = bodyEnds(history);
    expect(rb).toMatchObject({ pos: 'RB', span: 2 });
    expect([rb!.then.weightLb, rb!.now.weightLb]).toEqual([220, 255]);
    // A missing season is left out of its end's average, not counted as zero.
    expect([qb!.then.weightLb, qb!.now.weightLb]).toEqual([220, 225]);
    expect(bodyEnds(history.slice(0, 1))).toEqual([]);
  });

  it('a chart covers at least its span, evenly round the values, and all of a wider spread', () => {
    expect(scaleOf([70, 71], 3)).toEqual({ min: 69, max: 72 });
    expect(scaleOf([190, 260], 20)).toEqual({ min: 190, max: 260 });
    expect(scaleOf([80.2, 95.4], 12)).toEqual({ min: 80, max: 95.5 });
    expect(scaleOf([], 3)).toEqual({});
  });

  it('heights read in feet and inches, to the half inch', () => {
    expect([feet(74.6), feet(72), feet(71.9), feet(70.2)]).toEqual(['6′2½″', '6′0″', '6′0″', '5′10″']);
  });
});
