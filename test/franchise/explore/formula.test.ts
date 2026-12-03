import { describe, expect, it } from 'vitest';
import { baselineRatings } from '../../../src/franchise';
import { buildTable, evaluateFormula, nameTable, parseFormula } from '../../../src/franchise/explore';
import { player, smallSource } from './fixture';

const t = buildTable(smallSource([
  player('a', { weightLb: 200, ratings: { ...baselineRatings('RB'), strength: 50, speed: 90 } }),
  player('b', { weightLb: 250, ratings: { ...baselineRatings('RB'), strength: 80, speed: 80 } }),
  player('c', { weightLb: 300, ratings: { ...baselineRatings('RB'), strength: 100, speed: 60 } }),
]));
const run = (src: string): number[] => {
  const r = evaluateFormula(t, src);
  if (!r.ok) throw new Error(r.error.message);
  return Array.from(r.values);
};
const err = (src: string): { message: string; at: number } => {
  const r = parseFormula(src, t.columns);
  if (r.ok) throw new Error(`expected an error for ${src}`);
  return r.error;
};

describe('formula language', () => {
  it('evaluates the example from the brief: strength * weight / 100 + speed', () => {
    expect(run('strength * weight / 100 + speed')).toEqual([190, 280, 360]);
  });

  it('follows precedence and parentheses, unary minus and modulo', () => {
    expect(run('2 + 3 * 4')).toEqual([14, 14, 14]);
    expect(run('(2 + 3) * 4')).toEqual([20, 20, 20]);
    expect(run('-speed + 100')).toEqual([10, 20, 40]);
    expect(run('--2')).toEqual([2, 2, 2]);
    expect(run('7 % 4 - 1.5')).toEqual([1.5, 1.5, 1.5]);
    expect(run('10 - 4 - 3')).toEqual([3, 3, 3]);
    expect(run('.5 * 4')).toEqual([2, 2, 2]);
  });

  it('names are case-insensitive and short headers work (SPD = speed, Wt = weight)', () => {
    expect(run('SPD')).toEqual(run('speed'));
    expect(run('wt')).toEqual([200, 250, 300]);
    expect(nameTable(t.columns).get('str')?.id).toBe('strength');
  });

  it('comparisons give 1 or 0 and drive if()', () => {
    expect(run('speed >= 80')).toEqual([1, 1, 0]);
    expect(run('if(weight > 240, strength, 0)')).toEqual([0, 80, 100]);
    expect(run('speed == 80')).toEqual([0, 1, 0]);
    expect(run('speed != 80')).toEqual([1, 0, 1]);
  });

  it('has min, max, abs, sqrt, round, floor, ceil, clamp and pct', () => {
    expect(run('min(speed, strength)')).toEqual([50, 80, 60]);
    expect(run('max(speed, strength, 85)')).toEqual([90, 85, 100]);
    expect(run('abs(60 - speed)')).toEqual([30, 20, 0]);
    expect(run('sqrt(weight * 0 + 81)')).toEqual([9, 9, 9]);
    expect(run('round(2.5) + floor(1.9) + ceil(1.1)')).toEqual([6, 6, 6]);
    expect(run('clamp(speed, 70, 85)')).toEqual([85, 80, 70]);
    expect(run('pct(weight)')).toEqual([0, 50, 100]);
  });

  it('a missing value (divide by zero, square root of a negative) is missing, not infinity', () => {
    expect(run('speed / 0').every(Number.isNaN)).toBe(true);
    expect(run('sqrt(-1)').every(Number.isNaN)).toBe(true);
    expect(run('min(speed / 0, 1)').every(Number.isNaN)).toBe(true);
  });

  it('reports errors with where they are', () => {
    expect(err('speed +')).toMatchObject({ message: 'The formula ends too soon' });
    expect(err('')).toMatchObject({ message: 'Empty formula' });
    expect(err('sped * 2')).toEqual({ message: 'No column called "sped"', at: 0 });
    expect(err('speed $ 2').at).toBe(6);
    expect(err('(speed + 1').message).toBe('Missing ")"');
    expect(err('speed speed').message).toContain("Didn't expect");
    expect(err('foo(1)').message).toBe('No function called "foo"');
    expect(err('clamp(1, 2)').message).toContain('takes 3');
    expect(err('pos * 2').message).toContain('is text');
    expect(err('pct(3)').message).toContain('column name');
  });

  it('refuses formulas that are too long or too deep, and never runs code', () => {
    expect(err('1+'.repeat(200) + '1').message).toMatch(/under|parts/);
    expect(err('('.repeat(40) + '1' + ')'.repeat(40)).message).toMatch(/deep/);
    expect(err('constructor').message).toContain('No column');
    expect(err('alert(1)').message).toContain('No function');
    expect(err('alert("x")').message).toContain("isn't part of a formula");
    expect(err('speed; 1').at).toBe(5);
  });

  it('lists the columns a formula uses', () => {
    const r = parseFormula('strength * WT + speed', t.columns);
    expect(r.ok && r.columns.sort()).toEqual(['speed', 'strength', 'weight']);
  });
});
