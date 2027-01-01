/** Does the best package depend on the backs and ends, with as many receivers? Each aged league's plays by the men they send out, every package, the usual calls. node packs.mjs <league dir> <snaps a play and package> */
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { defenseLayer, resolveConfig } from '../../engine/src';
import { lineupFor, withPersonnel } from '../../src/franchise';
import { deriveSeed } from '../../src/franchise/seeds';
import { DEFAULT_LEAGUE_SIM_CONFIG, type LeagueWorld } from '../../src/league';
import { repEpa } from '../../src/league/adapt/practice_rep';
import { callInputs, carrierIdOf, compileProgram, motionsOf } from '../../src/league/adapt/program';
import { callKey, packageOptions } from '../../src/league/adapt/staff';
import { allCalls } from '../../src/league/learning/matrix/calls';
import { DEFAULT_MATRIX_CONFIG } from '../../src/league/learning/matrix/config';
import { matrixPrep, matrixSetup } from '../../src/league/learning/matrix/practice';
import { groupOf } from '../../src/league/learning/state';
const dir = process.argv[2]!, N = Number(process.argv[3]);
const w = (JSON.parse(gunzipSync(readFileSync(`${dir}/world.json.gz`)).toString()) as { world: LeagueWorld }).world, a = w.adapt!;
const use: Record<string, number> = {}; for (const [k, v] of Object.entries(Object.values(a.staffs)[0]!.defense)) if (k.includes('|')) { const c = k.split('|')[0]!; use[c] = (use[c] ?? 0) + v[0]; }
const calls = allCalls(2), shares = calls.map((c) => use[callKey(c)] ?? 0), total = shares.reduce((x, y) => x + y, 0);
const run = new Map<string, number>(); for (const m of Object.values(a.mix)) for (const [p, n] of Object.entries(m)) run.set(p, (run.get(p) ?? 0) + n);
const prep = matrixPrep(w.franchise, w.rules, DEFAULT_LEAGUE_SIM_CONFIG.game, { ...DEFAULT_MATRIX_CONFIG, lineups: 12 }), pkgs = packageOptions(prep.base.defenseCaller);
const by: Record<string, { run: number; p: Record<string, [number, number, number]> }> = {};
for (const [id, n] of [...run].sort((x, y) => y[1] - x[1]).slice(0, 45)) { const p = a.lore[id]?.program; if (!p) continue; const g = (by[`${p.kind} ${groupOf(p.formation.receivers)}`] ??= { run: 0, p: {} }); g.run += n;
  for (const pkg of pkgs) { const t = (g.p[pkg] ??= [0, 0, 0]); for (let i = 0; i < N; i++) { const s = deriveSeed(77, 'packs', i); let r = ((i * 0.6180339887) % 1) * total, k = 0; while (k < shares.length - 1 && (r -= shares[k]!) > 0) k++;
    const pair = prep.pairs[i % prep.pairs.length]!, setup = matrixSetup(i, s, prep.spotX), config = resolveConfig(prep.base, compileProgram(p, 0.6, s ^ 0x2545f491), defenseLayer({ ...calls[k]!, packageId: pkg }));
    const q = withPersonnel(config, setup, lineupFor(pair[0], 'offense', setup, pkg), lineupFor(pair[1], 'defense', setup, pkg)), v = repEpa({ drive: prep.rc, config, setup: q.setup, inputs: callInputs(p.id, carrierIdOf(p), motionsOf(p)) }, a.ep); t[0]++; t[1] += v; t[2] += v * v; } } }
for (const [g, x] of Object.entries(by).sort((p, q) => q[1].run - p[1].run)) console.log(dir.slice(-2), g.padEnd(12), String(x.run).padStart(5), Object.entries(x.p).map(([k, [n, s, q]]) => `${k} ${(s / n).toFixed(3)}±${Math.sqrt((q / n - (s / n) ** 2) / n).toFixed(3)}`).join('  '));
