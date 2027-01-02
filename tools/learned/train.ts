/**
 * The long training for the learned Oklahoma drill: `npx esbuild tools/learned/train.ts --bundle --platform=node
 * --format=esm --outfile=dist/learned_train.mjs --alias:3d_engine=./vendor/3d_engine && node dist/learned_train.mjs`
 * (ITERS, REPS, SEED, OUT, FROM as env). Every man is drawn across every rating and body; both men learn at once, each
 * against the other now and as he was before (`pool`), so neither learns a trick that beats only one opponent.
 * Writes OUT (the file src/game/learned/trained.json is made from).
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createPlay, nextFloat, resolveConfig, step } from '../../engine/src';
import { SEEN, optionsOf, type Side } from '../../src/game/learned/brain';
import { Learner } from '../../src/game/learned/learn';
import { drawPair, laneBase, lineUpRep, MATCHUP, matchupLayer, matchupSetup, type Pair } from '../../src/game/learned/matchup';
import { copyNet, newNet, packNet, unpackNet, type Net } from '../../src/game/learned/net';
import { brainDriver, playRep, RepDriver, standing, type Chooser } from '../../src/game/learned/rep';
import { learnedConfig } from '../../src/game/learned/mode';

const env = (k: string, d: number): number => Number(process.env[k] ?? d);
const ITERS = env('ITERS', 500), REPS = env('REPS', 200), SEED = env('SEED', 1), HIDDEN = env('HIDDEN', 48), OUT = process.env['OUT'] ?? '/tmp/trained.json';
let r = SEED * 7919; const draw = (): number => { const x = nextFloat(r >>> 0); r = x.state; return x.value; };
const cfg = learnedConfig();
// Today's own carrier in the same lane: the engine decides for him.
const auto = resolveConfig(laneBase(), ...learnedConfig.layers(), matchupLayer(), { yac: { carrier: { control: 'auto' } } });

const from = process.env['FROM'] && existsSync(process.env['FROM']) ? JSON.parse(readFileSync(process.env['FROM'], 'utf8')) : null;
const start = (s: Side): Net => (from && unpackNet(from[s])) || newNet(SEEN, HIDDEN, optionsOf(s), draw);
const back = new Learner(start('back'), 'back'), tackler = new Learner(start('tackler'), 'tackler');
const pool: { back: Net; tackler: Net }[] = [];
const book: Chooser = () => 5, straight: Chooser = () => 2;

/** Today's carrier against a driver for the tackler. */
function autoRep(seed: number, pair: Pair, t: Chooser): number {
  let s = lineUpRep(auto, matchupSetup(auto, seed, pair));
  const d = new RepDriver(auto, { back: straight, tackler: t });
  s = step(s, [{ type: 'snap' }], auto);
  for (let i = 0; i < 400 && s.phase !== 'resolved'; i++) s = step(s, d.inputs(s).filter((x) => x.type !== 'steer' && x.type !== 'move'), auto);
  return standing(s);
}
function test(n: number): string {
  const sum = { lb_lt: 0, lb_book: 0, auto_lt: 0, auto_book: 0 }, did = { back: new Array(12).fill(0), tackler: new Array(7).fill(0) }, td = { lb_lt: 0 };
  for (let i = 0; i < n; i++) {
    const seed = 900_000_000 + i, p = drawPair(seed);
    const B = brainDriver(back.net, cfg, seed), T = brainDriver(tackler.net, cfg, seed);
    const x = playRep(cfg, seed, p, { back: B, tackler: T });
    sum.lb_lt += x.yards; if (x.state.result?.reason === 'touchdown') td.lb_lt++;
    for (const s of ['back', 'tackler'] as const) { const t = x.driver.traces[s]; for (let k = 0; k < t.n; k++) did[s][t.did[k]!]++; }
    sum.lb_book += playRep(cfg, seed, p, { back: B, tackler: book }).yards;
    sum.auto_lt += autoRep(seed, p, brainDriver(tackler.net, auto, seed));
    sum.auto_book += autoRep(seed, p, book);
  }
  const f = (v: number) => (v / n).toFixed(2), sh = (a: number[]) => { const t = a.reduce((x, y) => x + y, 0); return a.map((v) => Math.round((100 * v) / t)).join(' '); };
  return `learned v learned ${f(sum.lb_lt)} (td ${f(td.lb_lt)}) | learned back v today's ${f(sum.lb_book)} | today's back v learned ${f(sum.auto_lt)} | today's v today's ${f(sum.auto_book)} | back ${sh(did.back)} | tackler ${sh(did.tackler)}`;
}
const save = (it: number): void => writeFileSync(OUT, JSON.stringify({ version: 1, reps: it * REPS, back: packNet(back.net), tackler: packNet(tackler.net) }));
const t0 = Date.now();
console.log('start', test(300));
let seed = SEED * 10_000_000;
for (let it = 1; it <= ITERS; it++) {
  const f = it / ITERS, wander = Math.max(0.04, 0.35 * (1 - f * 1.4));
  back.adam.rate = tackler.adam.rate = 6e-4 * (f < 0.6 ? 1 : 1 - (f - 0.6) * 2.2);
  for (let i = 0; i < REPS; i++) {
    seed++;
    const p = drawPair(seed), u = draw(), old = pool.length && u < 0.4 ? pool[Math.floor(draw() * pool.length)]! : null, who = draw() < 0.5;
    const b = old && who ? old.back : back.net, t = old && !who ? old.tackler : tackler.net;
    // One rep in ten is against the game's own pursuit: an opponent who never changes.
    const plain = draw() < 0.1;
    const x = playRep(cfg, seed, p, { back: brainDriver(b, cfg, seed, undefined, wander, draw), tackler: plain ? book : brainDriver(t, cfg, seed, undefined, wander, draw) });
    back.add(x.driver.traces.back);
    tackler.add(x.driver.traces.tackler);
  }
  for (let k = 0; k < REPS * 1.2; k++) { back.step(draw); tackler.step(draw); }
  if (it % 20 === 0) { pool.push({ back: copyNet(back.net), tackler: copyNet(tackler.net) }); if (pool.length > 20) pool.splice(Math.floor(draw() * 10), 1); }
  if (it % Math.max(1, Math.floor(ITERS / 12)) === 0 || it === ITERS) { save(it); console.log(it, Math.round((Date.now() - t0) / 1000) + 's', test(it === ITERS ? 1500 : 400)); }
}
void MATCHUP; void createPlay;
