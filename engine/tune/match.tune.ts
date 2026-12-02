import { it } from 'vitest';
import { simMatch } from './stats';

// Full AI v AI games on the clock: `GAMES=200 npm run tune`; `OVER='{"clock":{"quarterSeconds":900}}'` for full-length quarters.
it('AI games on the clock', () => {
  const games = Number(process.env.GAMES ?? 100);
  const overrides = JSON.parse(process.env.OVER ?? '{}');
  let pts = 0;
  let plays = 0;
  let ot = 0;
  let ties = 0;
  let tos = 0;
  let drives = 0;
  for (let g = 1; g <= games; g++) {
    const m = simMatch({ seed: Number(process.env.SEED ?? 0) + g, overrides });
    pts += m.score[0] + m.score[1];
    plays += m.plays;
    drives += m.drives;
    tos += m.timeoutsUsed;
    if (m.overtime) ot++;
    if (m.winner === null) ties++;
  }
  const f = (n: number) => (n / games).toFixed(1);
  console.log(`${games} games: ${f(pts / 2)} points a team, ${f(plays)} scrimmage plays, ${f(drives / 2)} drives a team, ${f(tos)} timeouts, overtime ${((100 * ot) / games).toFixed(0)}%, ties ${((100 * ties) / games).toFixed(0)}%`);
});
