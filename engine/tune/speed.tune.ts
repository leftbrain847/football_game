import { it } from 'vitest';
import { simMatch } from './stats';
// Engine speed: ms for one whole AI v AI game (full 15-minute quarters by default; QS=300 for the phone's 5-minute ones).
it('engine speed', () => {
  const n = Number(process.env.GAMES ?? 10);
  const quarterSeconds = Number(process.env.QS ?? 900);
  let plays = 0;
  const t0 = performance.now();
  for (let seed = 1; seed <= n; seed++) plays += simMatch({ seed, overrides: { clock: { quarterSeconds } } }).plays;
  const ms = performance.now() - t0;
  console.log(`${(ms / n).toFixed(0)} ms a game, ${(ms / plays).toFixed(2)} ms a play, ${(plays / n).toFixed(0)} plays a game (${quarterSeconds / 60}-minute quarters)`);
});
