import { expect, it } from 'vitest';
import { simMatch } from '../tune/stats';

/**
 * Speed budget: 200 seasons overnight need whole games in well under a second each on one core (measured
 * 2026-12-03: about 0.5 s for full 15-minute quarters, 148 plays). The bound here is loose (shared CI runners vary);
 * `npm run tune` prints the real figure (`engine/tune/speed.tune.ts`).
 */
it('a full-length AI game sims within the budget', { timeout: 60_000 }, () => {
  const t0 = performance.now();
  const m = simMatch({ seed: 1, overrides: { clock: { quarterSeconds: 900 } } });
  const ms = performance.now() - t0;
  expect(m.plays).toBeGreaterThan(100);
  expect(ms).toBeLessThan(4000);
});
