/** List cards: stepping through a list, the attribute columns, and how estimates read (ranges, single values, blanks). */
import { describe, expect, it } from 'vitest';
import { RATING_KEYS } from '../../../engine/src';
import {
  attributeColumns, buildTable, display, indexIn, keyStep, knownRatings, LIST_NAV, positionText, rangeText, RATING_ORDER, runView, stepIn, swipeStep,
} from '../../../src/franchise/explore';
import { baselineOf } from '../../../src/franchise';
import { player, smallSource } from './fixture';

describe('stepping through a list', () => {
  const list = Uint32Array.from([7, 3, 9, 1]);
  it('steps in the list order, and stops at the ends', () => {
    expect(stepIn(list, 3, 1)).toBe(9);
    expect(stepIn(list, 3, -1)).toBe(7);
    expect(stepIn(list, 7, -1)).toBeNull();
    expect(stepIn(list, 1, 1)).toBeNull();
  });
  it('wraps only when asked', () => {
    expect(stepIn(list, 1, 1, { wrap: true })).toBe(7);
    expect(stepIn(list, 7, -1, { wrap: true })).toBe(1);
    expect(stepIn([5], 5, 1, { wrap: true })).toBeNull();
  });
  it('a player filtered out of the list steps to its first or last', () => {
    expect(stepIn(list, 42, 1)).toBe(7);
    expect(stepIn(list, 42, -1)).toBe(1);
    expect(stepIn([], 42, 1)).toBeNull();
  });
  it('says where he is: "12 of 240"', () => {
    expect(positionText(11, 240)).toBe('12 of 240');
    expect(positionText(1203, 2180)).toBe('1,204 of 2,180');
    expect(positionText(-1, 10)).toBe('');
    expect(indexIn(list, 9)).toBe(2);
    expect(indexIn(list, 4)).toBe(-1);
  });
  it('reads a swipe: left is next, right is previous; taps, scrolls and slow drags are nothing', () => {
    expect(swipeStep(-80, 5, 200)).toBe(1);
    expect(swipeStep(80, -10, 200)).toBe(-1);
    expect(swipeStep(-20, 0, 100)).toBe(0);
    expect(swipeStep(-80, 70, 200)).toBe(0);
    expect(swipeStep(-80, 0, LIST_NAV.swipeMaxMs + 1)).toBe(0);
    expect(swipeStep(NaN, 0, 10)).toBe(0);
  });
  it('reads the arrow keys', () => {
    expect(keyStep('ArrowRight')).toBe(1);
    expect(keyStep('ArrowLeft')).toBe(-1);
    expect(keyStep('ArrowUp')).toBe(0);
  });
});

describe('attribute columns', () => {
  it('lists every rating once, in the scout order', () => {
    expect([...RATING_ORDER].sort()).toEqual([...RATING_KEYS].sort());
    const t = buildTable(smallSource([player('a'), player('b', { position: 'QB' })]));
    const cols = attributeColumns(t);
    for (const k of RATING_KEYS) expect(cols).toContain(k);
    expect(new Set(cols).size).toBe(cols.length);
    expect(cols.slice(0, 4)).toEqual(['pos', 'age', 'ovr', 'pot']);
    expect(cols).not.toContain('team');
    expect(attributeColumns(t, { team: true })).toContain('team');
    // Ids the table lacks are dropped (no contracts here; personality hidden).
    expect(attributeColumns(t, { tail: ['salary'] })).not.toContain('salary');
    expect(cols).not.toContain('workEthic');
  });
  it('runView shows them with the name first', () => {
    const t = buildTable(smallSource([player('a')]));
    const r = runView(t, { v: 1, name: 'x', columns: attributeColumns(t), filters: [], sort: null, formulas: [], scope: 'league' });
    expect(r.columns[0]!.id).toBe('name');
    expect(r.columns.length).toBe(attributeColumns(t).length + 1);
  });
});

describe('estimates as text', () => {
  it('a range, one value when the ends meet, blank when unknown', () => {
    expect(rangeText(62, 74)).toBe('62–74');
    expect(rangeText(74, 62)).toBe('62–74');
    expect(rangeText(70.2, 69.8)).toBe('70');
    expect(rangeText(NaN, NaN)).toBe('');
  });
  it('the table shows ranges, exact values and blanks, and fills unknowns with the typical player for fits', () => {
    const p = player('p', { position: 'OG' }), q = player('q', { position: 'OG' });
    const t = buildTable(smallSource([p, q], {
      knowledge: (x) => (x.id === 'p' ? { ratings: { speed: { lo: 60, hi: 72 }, strength: { lo: 80, hi: 80 }, throwPower: { lo: NaN, hi: NaN } } } : null),
    }));
    expect(display(t, 'speed', 0)).toBe('60–72');
    expect(display(t, 'strength', 0)).toBe('80');
    expect(display(t, 'throwPower', 0)).toBe('');
    expect(display(t, 'throwPower', 1)).toBe(String(q.ratings.throwPower));
    expect(Number.isNaN(t.num.get('throwPower')![0]!)).toBe(true);
    expect(knownRatings(t, 0).throwPower).toBe(baselineOf('OG', 'throwPower'));
    expect(knownRatings(t, 0).speed).toBe(66);
    expect(Number.isFinite(t.num.get('fitQB')![0]!)).toBe(true);
    expect(Number.isFinite(t.num.get('ovr')![0]!)).toBe(true);
  });
});
