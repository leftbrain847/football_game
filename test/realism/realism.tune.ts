import { it } from 'vitest';
import { batchGame, formatRates, ratesOf } from './harness';

// Full AI-v-AI games on the clock with franchise lineups, per team per game: `GAMES=200 npm run tune -- test/realism`
// (a second or two a game); `LEAGUE=2` for another generated league, `OVER='{"yac":{"tackle":{"chancePerTick":0.9}}}'` to try a config.
it('realism: full games with franchise lineups', () => {
  const games = Number(process.env.GAMES ?? 40);
  const league = Number(process.env.LEAGUE ?? 1);
  const overrides = JSON.parse(process.env.OVER ?? '{}');
  const all = Array.from({ length: games }, (_, i) => batchGame(league, i, overrides));
  console.log(formatRates(`league ${league}`, ratesOf(all)));
});
