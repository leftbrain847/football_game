import { expect, it } from 'vitest';
import type { DifficultyId } from '../../../src/game/difficulty';
import { NEXT_RF } from '../../../src/game/next/rf';
import { DEFAULT_RUN_REALISM_SETTINGS, runRealismLayer } from '../../../src/game/run_realism';
import { runLadder } from '../run_ladder_harness';

// Next run defense (`next.rf`): a person's runs still get harder level by level, and never hopeless. (While it was built,
// linebackers checked their gaps too seldom and All-Pro ran easier than Pro.)
it('with run fits on, running gets harder level by level', { timeout: 120_000 }, () => {
  const ypc = (run: DifficultyId): number => runLadder({ run, pass: run }, 350, 1, true, undefined, true, [runRealismLayer(DEFAULT_RUN_REALISM_SETTINGS), NEXT_RF.layer]).ypc;
  const [rookie, allPro, hall] = (['rookie', 'allPro', 'hallOfFame'] as const).map(ypc) as [number, number, number];
  expect(rookie).toBeGreaterThan(allPro + 1);
  expect(allPro).toBeGreaterThan(hall + 0.4);
  expect(hall).toBeGreaterThan(2);
});
