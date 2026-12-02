import { describe, expect, it } from 'vitest';
import * as det from '../src/math/det';

type Glob = (pattern: string, opts: { query: string; import: string; eager: true }) => Record<string, string>;
const sources = (import.meta as unknown as { glob: Glob }).glob('../src/**/*.ts', { query: '?raw', import: 'default', eager: true });

describe('deterministic math', () => {
  const samples = Array.from({ length: 4001 }, (_, i) => -40 + i * 0.02);

  it('matches Math closely over the ranges the sim uses', () => {
    for (const x of samples) {
      expect(Math.abs(det.sin(x) - Math.sin(x))).toBeLessThan(1e-12);
      expect(Math.abs(det.cos(x) - Math.cos(x))).toBeLessThan(1e-12);
      expect(Math.abs(det.atan2(x, 3.7) - Math.atan2(x, 3.7))).toBeLessThan(1e-12);
      expect(Math.abs(det.atan2(-2.1, x) - Math.atan2(-2.1, x))).toBeLessThan(1e-12);
      const e = Math.exp(x / 4);
      expect(Math.abs(det.exp(x / 4) - e) / e).toBeLessThan(1e-12);
      expect(det.hypot(x, 1.5)).toBeCloseTo(Math.hypot(x, 1.5), 12);
    }
    expect(det.atan2(0, 0)).toBe(0);
    expect(det.atan2(1, 0)).toBeCloseTo(Math.PI / 2, 15);
    expect(det.atan2(0, -1)).toBeCloseTo(Math.PI, 15);
    expect(det.exp(-1000)).toBe(0);
    for (const x of [1e-6, 0.3, 1, 2.5, 77, 1e9]) expect(Math.abs(det.log(x) - Math.log(x))).toBeLessThan(1e-12);
    expect(det.pow(0.7, 2)).toBe(0.7 * 0.7);
    expect(det.pow(2, 5)).toBe(32);
    expect(Math.abs(det.pow(0.7, 1.5) - 0.7 ** 1.5)).toBeLessThan(1e-14);
  });

  it('the engine never calls the engine-dependent Math functions', () => {
    const banned = /\*\*\s*[\w(]|Math\.(sin|cos|tan|asin|acos|atan|atan2|exp|expm1|log|log2|log10|log1p|pow|hypot|cbrt|sinh|cosh|tanh|random)\b|Date\.now|performance\.now/;
    const offenders = Object.entries(sources).filter(([path, src]) => !path.endsWith('/math/det.ts') && banned.test(src.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')));
    expect(offenders.map(([p]) => p)).toEqual([]);
    expect(Object.keys(sources).length).toBeGreaterThan(20);
  });
});
