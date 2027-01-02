import { resolveConfig, step, DEFAULT_GAME_CONFIG, type PlayState } from '../../engine/src';
import { coreLayer, lineUpCore, partsOf, CORE_PLAYS } from '../../src/game/learned/core_plays';
import { engineLayers } from '../../src/game/learned/layers';
import { Team, type Learned } from '../../src/game/learned/full/team';
import { IN_PLAY } from '../../src/game/learned/full/in_play';
import { freshNets } from '../../src/game/learned/session';
import { outcomeOf } from '../../src/game/learned/record';
import { nextFloat } from '../../engine/src';
let r = 5; const draw = () => { const x = nextFloat(r); r = x.state; return x.value; };
for (const pl of CORE_PLAYS) for (const part of partsOf(pl).slice(0, 1)) for (const d of ['zone','man'] as const) {
  const config = resolveConfig(DEFAULT_GAME_CONFIG, ...engineLayers(), coreLayer(pl.id, d, part));
  const sit = { down: 1, distance: 10, yardsToGoal: 65 };
  let tot = 0, ms = 0; const count: Record<string, number> = {}, how: Record<string, number> = {};
  for (let k = 0; k < 20; k++) {
    let s: PlayState = lineUpCore(config, { ...sit, seed: k + 1 }, pl.id);
    const nets = Object.fromEntries(Object.entries(IN_PLAY).map(([m, x]) => [m, x && freshNets(1, 48, x.drill)]));
    const L: Learned = { ask: 'q50', wander: 0.5, learns: true, mind: (m, side) => nets[m]?.[side] ?? null };
    const t = new Team(config, sit, Object.fromEntries(s.disks.filter(x => pl.type === 'pass' || x.role !== 'QB').map(x => [x.id, L])), k, draw);
    const t0 = performance.now();
    s = step(s, [...t.take(s), { type: 'snap' }], config);
    for (let i = 0; i < 400 && s.phase !== 'resolved'; i++) s = step(s, t.orders(s), config);
    for (const x of t.end(s)) { count[`${x.matchup}.${x.side}`] = (count[`${x.matchup}.${x.side}`] ?? 0) + x.trace.n; }
    ms += performance.now() - t0; const o = outcomeOf(s, sit); tot += o.epa; how[o.how] = (how[o.how] ?? 0) + 1;
  }
  console.log(pl.id, part, d, `${(ms/20).toFixed(1)} ms`, (tot/20).toFixed(2), JSON.stringify(how), JSON.stringify(count));
}
