import { it } from 'vitest';
import { report, simGame } from './stats';

// AI v AI on default (neutral) ratings. `PLAYS=2000 npm run tune`; `OVER='{"yac":{...}}'` layers a config override.
it('AI game box score', () => {
  const plays = Number(process.env.PLAYS ?? 1200);
  const overrides = JSON.parse(process.env.OVER ?? '{}');
  console.log(report('neutral', simGame({ plays, overrides, seedBase: Number(process.env.SEED ?? 0) })));
});
