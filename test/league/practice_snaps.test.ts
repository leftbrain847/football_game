/** The practice snaps picked on the house rules screen reach the league's own practice (src/league/sandbox/practice.ts). */
import { expect, it } from 'vitest';
import { NEXT_ALL_ON, type CustomRule } from '../../engine/src';
import { newWorld } from '../../src/league';
import { applySandbox, sandboxOf } from '../../src/league/sandbox';
import { practicing } from '../../src/league/world';
import { SMALL, smallFranchise } from './fixtures';

const CFG = { ...SMALL, game: { ...SMALL.game, engine: { clock: { quarterSeconds: 120 }, ...NEXT_ALL_ON } } } as typeof SMALL;

it('a league set to 100 practice snaps takes 100 in each of its two runs', { timeout: 120_000 }, () => {
  const truck: CustomRule = { when: [{ id: 'moveBeat', n: 4 }], then: { id: 'offensePoints', n: 3 } };
  const w = applySandbox(newWorld(smallFranchise(21), { adaptive: true }), { houseRules: [truck], practiceSnaps: 100 });
  expect(sandboxOf(w.franchise).practiceSnaps).toBe(100);
  const run = practicing(w, CFG);
  for (;;) { const r = run.next(); if (r.done) { expect(r.value.traits?.snaps).toBe(200); break; } }
});
