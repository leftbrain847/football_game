import { nextFloat } from '../../engine/src';
import { SEEN, optionsOf } from '../../src/game/learned/brain';
import { drawPair, matchupConfig } from '../../src/game/learned/matchup';
import { newNet } from '../../src/game/learned/net';
import { brainDriver, playRep } from '../../src/game/learned/rep';
import { nextLayers, DEFAULT_NEXT_SETTINGS } from '../../src/game/next';
let r = 5; const draw = () => { const x = nextFloat(r); r = x.state; return x.value; };
for (const next of [false, true]) {
  const c = matchupConfig(next ? nextLayers(DEFAULT_NEXT_SETTINGS) : []);
  const b = newNet(SEEN, 48, optionsOf('back'), draw), t = newNet(SEEN, 48, optionsOf('tackler'), draw);
  const t0 = performance.now(); let y = 0, looks = 0; const why: Record<string, number> = {};
  for (let i = 0; i < 300; i++) { const x = playRep(c, i, drawPair(i), { back: brainDriver(b, c, i, undefined, 1, draw), tackler: brainDriver(t, c, i, undefined, 0.5, draw) }); y += x.yards; looks += x.driver.traces.back.n; const k = x.state.result?.reason ?? '?'; why[k] = (why[k] ?? 0) + 1; }
  console.log(next, 'ms/rep', (performance.now() - t0) / 300, 'yds', y / 300, 'looks', looks / 300, why);
}
