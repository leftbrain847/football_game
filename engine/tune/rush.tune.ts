import { it } from 'vitest';
import { DEFAULT_GAME_CONFIG, deepMerge, defenseLayer, resolveConfig, runPlay } from '../src';
// How long the pocket holds: a QB who never throws, against each rush.
it('rush clock', () => {
  const over = JSON.parse(process.env.OVER ?? '{}');
  const base = deepMerge(DEFAULT_GAME_CONFIG, over, { qb: { policy: 'pocketExpiry' }, sim: { pocketTimerMs: 10000, maxPlayDurationMs: 10000 } });
  for (const blitzers of [0, 1]) {
    const cfg = resolveConfig(base, defenseLayer({ packageId: 'nickel', coverage: 'zone', blitzers }));
    const times: number[] = [];
    let sheds = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const { state } = runPlay({ config: cfg, setup: { seed, down: 1, distance: 10, yardsToGoal: 75 }, inputs: [{ tick: 0, input: { type: 'callPlay', playId: 'fourVerticals' } }, { tick: 1, input: { type: 'snap' } }], log: false });
      times.push(state.result!.reason === 'sack' ? state.result!.timeMs : 99999);
    }
    times.sort((a, b) => a - b);
    const q = (p: number) => times[Math.floor(p * (times.length - 1))];
    const by = (ms: number) => ((100 * times.filter((t) => t <= ms).length) / times.length).toFixed(0);
    console.log(`blitzers ${blitzers}: sacked by 2.5s ${by(2500)}% 3s ${by(3000)}% 4s ${by(4000)}% 5s ${by(5000)}%  p25 ${q(0.25)} p50 ${q(0.5)}`, sheds);
  }
});
