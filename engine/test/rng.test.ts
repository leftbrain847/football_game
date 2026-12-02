import { describe, expect, it } from 'vitest';
import { nextFloat, seedRng } from '../src';

function draws(seed: number, n: number): number[] {
  let state = seedRng(seed);
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const d = nextFloat(state);
    out.push(d.value);
    state = d.state;
  }
  return out;
}

describe('rng', () => {
  it('is deterministic per seed', () => {
    expect(draws(7, 50)).toEqual(draws(7, 50));
    expect(draws(7, 50)).not.toEqual(draws(8, 50));
  });

  it('stays in [0, 1)', () => {
    for (const v of draws(123, 5000)) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});
