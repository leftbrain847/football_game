/** A picked number of practice snaps reaches the teams' practice (PRACTICE_SNAPS, practiceSize; docs/decisions/house_rules_chain.md). */
import { expect, it } from 'vitest';
import { NEXT_ALL_ON } from '../../engine/src';
import { newWorld, withSeasonStart } from '../../src/league';
import { applySandbox, type SandboxSettings } from '../../src/league/sandbox';
import { SMALL, smallFranchise } from './fixtures';
import { quickLearn } from './quick_learn';

it('teams practice exactly as many snaps as were picked, twice over, even for a rule that seldom pays', { timeout: 120_000 }, () => {
  const { traits: _t, ...cfg } = quickLearn({ ...SMALL, game: { ...SMALL.game, engine: { clock: { quarterSeconds: 120 }, ...NEXT_ALL_ON } } } as typeof SMALL);
  const s: SandboxSettings = { practiceSnaps: 100, houseRules: [{ when: [{ id: 'lateralCaught' }], then: { id: 'offensePoints', n: 3 } }] };
  const w = applySandbox(newWorld(smallFranchise(11), { adaptive: true }), s);
  expect(withSeasonStart(w, cfg).traits?.snaps).toBe(200);
});
