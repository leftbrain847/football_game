/** What each call really allows each of an aged league's most-run plays: snaps on today's rosters. node truth.mjs <league dir> <plays> <snaps> <part> <parts> */
import { readFileSync, appendFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { DEFAULT_LEAGUE_SIM_CONFIG, type LeagueWorld } from '../../src/league';
import { DEFAULT_MATRIX_CONFIG } from '../../src/league/learning/matrix/config';
import { allCalls } from '../../src/league/learning/matrix/calls';
import { matrixPrep, matrixSnap } from '../../src/league/learning/matrix/practice';
import { callKey } from '../../src/league/adapt/staff';
const dir = process.argv[2]!, P = Number(process.argv[3]), N = Number(process.argv[4]), part = Number(process.argv[5]), parts = Number(process.argv[6]);
const w = (JSON.parse(gunzipSync(readFileSync(`${dir}/world.json.gz`)).toString()) as { world: LeagueWorld }).world, a = w.adapt!;
const run = new Map<string, number>(); for (const m of Object.values(a.mix)) for (const [p, n] of Object.entries(m)) run.set(p, (run.get(p) ?? 0) + n);
const prog = new Map(Object.values(a.lore).map((l) => [l.program.id, l.program])); for (const s of Object.values(a.staffs)) for (const e of s.book) prog.set(e.program.id, e.program);
const ids = [...run].filter(([p]) => prog.has(p)).sort((x, y) => y[1] - x[1]).slice(0, P).map(([p]) => p);
const cfg = { ...DEFAULT_MATRIX_CONFIG, lineups: 12 }, prep = matrixPrep(w.franchise, w.rules, DEFAULT_LEAGUE_SIM_CONFIG.game, cfg);
ids.forEach((id, k) => { if (k % parts !== part) return;
  for (const c of allCalls(2)) { let s = 0, q = 0; for (let i = 0; i < N; i++) { const v = matrixSnap(prep, prog.get(id)!, c, 991, 'truth', i, a.ep, cfg); s += v; q += v * v; }
    appendFileSync(`${dir}/truth.jsonl`, JSON.stringify([id, callKey(c), N, +s.toFixed(3), +q.toFixed(3), run.get(id)]) + '\n'); } });
