/**
 * The drill's own learning with no screen, for measuring: `SEED=1 GOAL=4 ASK=line REPS=5000 node dist/learned_train.mjs`
 * (bundle with esbuild, `--alias:3d_engine=./vendor/3d_engine`). Prints each saved stage on the same 300 fresh reps.
 */
import { BACK_OPTIONS, TACKLER_OPTIONS } from '../../src/game/learned/brain';
import { drawRep } from '../../src/game/learned/mode';
import { brainDriver, playRep, type Assignment } from '../../src/game/learned/rep';
import { Coach } from '../../src/game/learned/session';
import { goalSituation, madeIt } from '../../src/game/learned/situation';

const env = (k: string, d: string): string => process.env[k] ?? d;
const goal = env('GOAL', '4') === 'any' ? null : goalSituation(Number(env('GOAL', '4'))), ask = env('ASK', 'line') as Assignment;
const C = new Coach(Number(env('SEED', '1')));
C.goal = goal;
function card(): string {
  let made = 0, yards = 0, epa = 0;
  const a = new Map<string, number>(), b = new Map<string, number>(), N = 300;
  for (let i = 0; i < N; i++) {
    const s = 900_000_000 + i, rep = drawRep(s, goal), x = playRep(s, rep, (c) => ({ back: brainDriver(C.nets.back, c, s), tackler: brainDriver(C.nets.tackler, c, s) }), C.asks);
    made += madeIt(rep.sit, x.yards) ? 1 : 0; yards += x.yards; epa += x.epa;
    for (const k of x.driver.traces.back.did.subarray(0, x.driver.traces.back.n)) a.set(BACK_OPTIONS[k]!.id, (a.get(BACK_OPTIONS[k]!.id) ?? 0) + 1);
    for (const k of x.driver.traces.tackler.did.subarray(0, x.driver.traces.tackler.n)) b.set(TACKLER_OPTIONS[k]!.id, (b.get(TACKLER_OPTIONS[k]!.id) ?? 0) + 1);
  }
  const top = (m: Map<string, number>): string => { const t = [...m.values()].reduce((p, q) => p + q, 0); return [...m].sort((p, q) => q[1] - p[1]).slice(0, 5).map(([k, v]) => `${k} ${Math.round((100 * v) / t)}%`).join(' '); };
  return `made ${Math.round((100 * made) / N)}% ${(yards / N).toFixed(1)} yds ${(epa / N).toFixed(2)} epa | back ${top(a)} | tackler ${top(b)}`;
}
console.log(0, 'no assignment:', card());
C.ask({ back: ask, tackler: ask });
const t0 = Date.now(), all = Number(env('REPS', '5000'));
for (const at of [100, 300, 1000, 2000, 5000, 20_000, 80_000]) { if (at > all) break; C.left = at - C.reps; C.run(() => false); console.log(at, `${Math.round((Date.now() - t0) / 1000)}s`, card(), '| curve', C.curve.slice(-4).join(' ')); }
