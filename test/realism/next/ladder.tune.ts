import { it } from 'vitest';
import { DEFAULT_DIFFICULTY, type DifficultyId } from '../../../src/game/difficulty';
import { DEFAULT_RUN_REALISM_SETTINGS, runRealismLayer } from '../../../src/game/run_realism';
import { runLadder } from '../../game/run_ladder_harness';
import { featureLayers } from './measure';

// The run ladder (test/game/run_ladder.test.ts: neutral players, the thumb, 300 carries a level) with Next features on:
// `FEATURES=";rf;ready" npm run tune -- test/realism/next/ladder` (`OVER='{...}'` tries a config on all of them). That test holds All-Pro to 5-8 yd and Rookie 2+ over Pro.
it('ladder: yards a carry by level', { timeout: 7_200_000 }, () => {
  const levels = DEFAULT_DIFFICULTY.levels.map((l) => l.id) as DifficultyId[], n = Number(process.env['SNAPS'] ?? 300);
  const extra = JSON.parse(process.env['OVER'] ?? '{}');
  const out = [`features    ${levels.map((l) => l.padStart(11)).join('')}`];
  for (const set of (process.env['FEATURES'] ?? '').split(';')) {
    const ypc = levels.map((run) => runLadder({ run, pass: 'pro' }, n, 7, true, DEFAULT_DIFFICULTY, true, [runRealismLayer(DEFAULT_RUN_REALISM_SETTINGS), ...featureLayers(set), extra]).ypc);
    out.push(`${(set || 'none').padEnd(12)}${ypc.map((y) => y.toFixed(2).padStart(11)).join('')}`);
  }
  console.log(out.join('\n'));
});
