/**
 * Are the percentages on the panel true? At each stage both men play 300 fresh reps with no trying-out; what each
 * thought his best option was worth at his first look is put beside how often he really got it.
 * SEED=1 REPS=5000 (bundle with esbuild, --alias:3d_engine=./vendor/3d_engine).
 */
import { SEEN } from '../../src/game/learned/brain';
import { forward, scratchOf, type Net } from '../../src/game/learned/net';
import { drawRep } from '../../src/game/learned/mode';
import { brainDriver, playRep, type Trace } from '../../src/game/learned/rep';
import { Coach, freshNets } from '../../src/game/learned/session';
import { goalSituation, madeIt } from '../../src/game/learned/situation';
const env = (k: string, d: string): string => process.env[k] ?? d;
const seed = Number(env('SEED', '1')), goal = goalSituation(4), C = new Coach(seed), N = 300, empty = freshNets(seed);
C.goal = goal;
const first = (net: Net, t: Trace): number => { const q = forward(net, t.seen, 0, scratchOf(net)); let m = -Infinity; for (let o = 0; o < net.outputs; o++) if (t.open[0]! & (1 << o)) m = Math.max(m, q[o]!); return m; };
const pct = (x: number): string => `${Math.round((100 * x) / N)}%`;
function play(back: Net, tackler: Net) {
  let made = 0, b = 0, t = 0;
  for (let i = 0; i < N; i++) {
    const s = 900_000_000 + i, rep = drawRep(s, goal), x = playRep(s, rep, (c) => ({ back: brainDriver(back, c, s), tackler: brainDriver(tackler, c, s) }), C.asks);
    made += madeIt(rep.sit, x.yards) ? 1 : 0; b += first(back, x.driver.traces.back); t += first(tackler, x.driver.traces.tackler);
  }
  return { made, b, t };
}
C.ask({ back: 'line', tackler: 'line' });
for (const at of [100, 1000, 5000, 20000]) {
  if (at > Number(env('REPS', '5000'))) break;
  C.left = at - C.reps; C.run(() => false);
  const x = play(C.nets.back, C.nets.tackler), y = play(C.nets.back, empty.tackler), z = play(empty.back, C.nets.tackler);
  console.log(`seed ${seed} at ${at}: reached it ${pct(x.made)} | back thinks ${pct(x.b)} | tackler thinks he stops ${pct(x.t)}, did ${pct(N - x.made)} | v an empty tackler reached it ${pct(y.made)} | (empty back ${pct(z.made)})`);
}
