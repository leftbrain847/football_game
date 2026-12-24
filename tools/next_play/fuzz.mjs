// fuzz.mjs [--n 200] [--base <main worktree>] [--only all|each|off] : the engine without a screen.
//  off:  every feature off, this tree plays the same snaps as `main`, tick for tick (needs --base).
//  each: each ready feature alone, then all of them together ("all"): no exception, no NaN, every play ends, the same
//        snap twice gives the same snap, and a table of what the plays came to beside everything off.
// Snaps and inputs are seeded: a line of the report names the seed to run again.
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import fs from 'node:fs';
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
const N = Number(arg('n', '200')), BASE = arg('base', ''), ONLY = arg('only', 'off,each').split(','), FROM = Number(arg('from', '1'));
const ROOT = new URL('../../', import.meta.url).pathname, TMP = arg('tmp', '/tmp/in_fuzz');
fs.mkdirSync(TMP, { recursive: true });
const load = async (root, src, name) => {
  await build({ stdin: { contents: src, resolveDir: root, loader: 'ts' }, bundle: true, platform: 'node', format: 'esm', outfile: `${TMP}/${name}.mjs`, logLevel: 'error', alias: { '3d_engine': `${ROOT}vendor/3d_engine` } });
  return import(`${pathToFileURL(`${TMP}/${name}.mjs`)}?${Date.now()}`);
};
const E = await load(ROOT, "export * from './engine/src'; export { NEXT_FEATURES } from './src/game/next';", 'here');

const seeded = (seed) => { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); };
const MOVES = ['juke', 'spin', 'truck', 'stiffArm', 'hurdle', 'protect'];
/** A snap's setup and its inputs; `person`: whose thumbs (none, offense, defense). */
function snapOf(X, cfg, seed) {
  const r = seeded(seed * 7919 + 13), plays = cfg.plays.entries, play = plays[Math.floor(r() * plays.length)];
  const person = ['none', 'offense', 'defense'][Math.floor(r() * 3)];
  const setup = { seed, down: 1 + Math.floor(r() * 4), distance: 1 + Math.floor(r() * 15), yardsToGoal: 3 + Math.floor(r() * 92) };
  const throwAt = 20 + Math.floor(r() * 70), roll = Array.from({ length: 900 }, () => r());
  const inputsAt = (state) => {
    const t = state.tick, k = t % roll.length, a = roll[k], b = roll[(k + 1) % roll.length], out = [];
    if (t === 0) return [{ type: 'callPlay', playId: play.id }];
    if (t === 1) return [{ type: 'snap' }];
    if (person === 'offense') {
      if (t === throwAt && !state.yac && state.ball.status === 'held') { const rec = state.disks.filter((d) => d.side === 'offense' && d.path); const m = rec[Math.floor(a * rec.length)]; if (m) out.push({ type: 'throw', receiverId: m.id, style: b < 0.5 ? 'bullet' : 'touch' }); }
      if (state.yac && t % 9 === 0) out.push({ type: 'steer', x: a * 2 - 1, y: b * 1.3 - 0.3 });
      if (state.yac && a < 0.06) out.push({ type: 'move', move: MOVES[Math.floor(b * MOVES.length)], dir: b < 0.5 ? -1 : 1 });
    } else if (person === 'defense') {
      if (t === 3) { const d = state.disks.filter((x) => x.side === 'defense'); out.push({ type: 'controlDefender', defenderId: d[Math.floor(a * d.length)].id }); }
      if (t % 9 === 0) out.push({ type: 'defSteer', x: a * 2 - 1, y: b * 2 - 1 });
      if (a < 0.05) out.push({ type: 'defAction' });
    }
    return out;
  };
  return { setup, inputsAt, play: play.id, person };
}
function run(X, cfg, seed) {
  const s = snapOf(X, cfg, seed), h = createHash('sha1'), ev = {};
  let state = X.createPlay(cfg, s.setup), bad = null;
  const limit = 3000;
  try {
    while (state.phase !== 'resolved' && state.tick < limit) {
      state = X.step(state, s.inputsAt(state), cfg);
      for (const e of state.events) ev[e.type] = (ev[e.type] ?? 0) + 1;
      const j = JSON.stringify([state.disks.map((d) => [d.pos, d.vel, d.facing]), state.ball, state.events, state.rng], (k, v) => { if (typeof v === 'number' && !Number.isFinite(v)) bad ??= `${k} is ${v} at tick ${state.tick}`; return v; });
      h.update(j);
      if (bad) break;
    }
    if (!bad && state.phase !== 'resolved') bad = `no whistle after ${limit} ticks`;
  } catch (e) { bad = `threw at tick ${state.tick}: ${String(e.stack).split('\n').slice(0, 3).join(' | ')}`; }
  return { ...s, seed, bad, hash: h.digest('hex'), result: state.result, ev, ticks: state.tick };
}
let failed = false;
if (ONLY.includes('off') && BASE) {
  const B = await load(BASE, "export * from './engine/src';", 'base');
  const ce = E.resolveConfig(E.DEFAULT_GAME_CONFIG), cb = B.resolveConfig(B.DEFAULT_GAME_CONFIG);
  const diff = [];
  for (let i = FROM; i < FROM + N; i++) { const a = run(E, ce, i), b = run(B, cb, i); if (a.hash !== b.hash) diff.push(`${i} (${a.play}, ${a.person})`); }
  console.log(diff.length ? `OFF IS NOT OFF: ${diff.length} of ${N} snaps differ from main, seeds ${diff.slice(0, 8).join(', ')}` : `off is off: ${N} snaps the same as main, tick for tick`);
  failed ||= diff.length > 0;
}
if (ONLY.includes('each') || ONLY.includes('all')) {
  const ready = E.NEXT_FEATURES.filter((f) => f.ready), sets = [['off', []], ...(ONLY.includes('each') ? ready.map((f) => [f.id, [f]]) : []), ['all', ready]];
  for (const [name, fs_] of sets) {
    const cfg = E.resolveConfig(E.DEFAULT_GAME_CONFIG, ...fs_.map((f) => f.layer));
    const rows = [], bad = [];
    for (let i = FROM; i < FROM + N; i++) { const a = run(E, cfg, i); if (!a.bad && i % 4 === 0 && run(E, cfg, i).hash !== a.hash) a.bad = 'the same snap came out two ways'; rows.push(a); if (a.bad) bad.push(a); }
    const run_ = rows.filter((x) => x.result?.kind === 'run'), y = (xs) => (xs.length ? (xs.reduce((n, x) => n + (x.result?.yards ?? 0), 0) / xs.length).toFixed(1) : '-');
    const kinds = {}; for (const x of rows) kinds[x.result?.kind ?? '?'] = (kinds[x.result?.kind ?? '?'] ?? 0) + 1;
    console.log(`${bad.length ? 'BAD' : 'ok '} ${name.padEnd(4)} ${N} snaps: runs ${y(run_)} yd, others ${y(rows.filter((x) => x.result?.kind !== 'run'))} yd; ${Object.entries(kinds).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', ')}`);
    for (const b of bad.slice(0, 6)) console.log(`     seed ${b.seed} (${b.play}, person: ${b.person}): ${b.bad}`);
    failed ||= bad.length > 0;
  }
}
process.exit(failed ? 1 : 0);
