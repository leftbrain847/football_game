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

// Review caught it: linebackers waited as deep on the 1 as at midfield, and the AI's backs scored 63% of the time instead of 43%.
it('with run fits on, the AI does not score more easily from the 1', { timeout: 120_000 }, () => {
  const SNAPS = 420, plays = base.plays.entries.filter((p) => p.type === 'run');
  const touchdowns = (on: boolean): number => {
    let n = 0;
    for (let i = 0; i < SNAPS; i++) {
      const g0 = situation(i, 5, 1), g = { ...g0, series: { ...g0.series, drive: { ...g0.series.drive, distance: 1, yardsToGoal: 1 } } };
      const snap = nextPlay(g, base, null, null, [difficultyLayer(base, { run: 'pro', pass: 'pro' }, 'run', 'defense'), runRealismLayer(DEFAULT_RUN_REALISM_SETTINGS), ...(on ? [NEXT_RF.layer] : [])]);
      const s = runPlay({ config: snap.config, setup: snap.setup, inputs: [{ tick: 0, input: { type: 'callPlay', playId: plays[i % plays.length]!.id } }, { tick: 1, input: { type: 'snap' } }], log: false }).state;
      if (s.result!.yards >= 1) n++;
    }
    return n / SNAPS;
  };
  expect(touchdowns(true)).toBeLessThan(touchdowns(false) + 0.08);
});
