import { expect, it } from 'vitest';
import { runPlay } from '../../../engine/src';
import { nextPlay } from '../../../src/game';
import { difficultyLayer, type DifficultyId } from '../../../src/game/difficulty';
import { NEXT_RF } from '../../../src/game/next/rf';
import { DEFAULT_RUN_REALISM_SETTINGS, runRealismLayer } from '../../../src/game/run_realism';
import { base, situation } from '../difficulty_harness';
import { runLadder } from '../run_ladder_harness';

// Next run defense (`next.rf`): a person's runs still get harder level by level, and never hopeless. (While it was built,
// linebackers checked their gaps too seldom and All-Pro ran easier than Pro.)
it('with run fits on, running gets harder level by level', { timeout: 120_000 }, () => {
  const ypc = (run: DifficultyId): number => runLadder({ run, pass: run }, 350, 1, true, undefined, true, [runRealismLayer(DEFAULT_RUN_REALISM_SETTINGS), NEXT_RF.layer]).ypc;
  const [rookie, pro, allPro, hall] = (['rookie', 'pro', 'allPro', 'hallOfFame'] as const).map(ypc) as [number, number, number, number];
  expect(rookie).toBeGreaterThan(pro + 1);
  expect(pro).toBeGreaterThan(allPro);
  expect(allPro).toBeGreaterThan(hall + 0.4);
  expect(hall).toBeGreaterThan(2);
});

// Review caught both: linebackers waited as deep on the 1, and with 2 to gain, as on first and 10. The AI's backs scored
// from the 1 63% of the time instead of 43%, and made third and 2 60% instead of 45%.
it.each([['from the 1', 1, 1], ['on third and 2', 2, 50]] as const)('with run fits on, the AI does not get it more easily %s', { timeout: 120_000 }, (_name, distance, yardsToGoal) => {
  const SNAPS = 420, plays = base.plays.entries.filter((p) => p.type === 'run');
  const made = (on: boolean): number => {
    let n = 0;
    for (let i = 0; i < SNAPS; i++) {
      const g0 = situation(i, 5, 1), g = { ...g0, series: { ...g0.series, drive: { ...g0.series.drive, down: 3 as const, distance, yardsToGoal } } };
      const snap = nextPlay(g, base, null, null, [difficultyLayer(base, { run: 'pro', pass: 'pro' }, 'run', 'defense'), runRealismLayer(DEFAULT_RUN_REALISM_SETTINGS), ...(on ? [NEXT_RF.layer] : [])]);
      const s = runPlay({ config: snap.config, setup: snap.setup, inputs: [{ tick: 0, input: { type: 'callPlay', playId: plays[i % plays.length]!.id } }, { tick: 1, input: { type: 'snap' } }], log: false }).state;
      if (s.result!.yards >= distance) n++;
    }
    return n / SNAPS;
  };
  expect(made(true)).toBeLessThan(made(false) + 0.06);
});
