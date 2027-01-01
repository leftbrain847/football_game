/** What makes practice unlike games? The same matchups practiced other ways. node why_half.mjs <league dir> <plays> <calls> <snaps> */
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { DEFAULT_LEAGUE_SIM_CONFIG, type LeagueWorld } from '../../src/league';
import { DEFAULT_MATRIX_CONFIG as M } from '../../src/league/learning/matrix/config';
import { matrixPrep, matrixRep } from '../../src/league/learning/matrix/practice';
import { callOfKey } from '../../src/league/learning/matrix/table';
import { repEpa } from '../../src/league/adapt/practice_rep';
import { resolveConfig, deepMerge } from '../../engine/src';
const [, , dir, P, C, N] = process.argv as string[], w = (JSON.parse(gunzipSync(readFileSync(`${dir}/world.json.gz`)).toString()) as { world: LeagueWorld }).world, a = w.adapt!;
const live = JSON.parse(readFileSync(dir!.replace('aged-', 'cells-') + '.json', 'utf8')) as Record<string, [number, number]>, pl = new Map<string, number>(), cl = new Map<string, number>();
for (const [k, [n]] of Object.entries(live)) { const [c, p] = k.split('|') as [string, string]; pl.set(p, (pl.get(p) ?? 0) + n); cl.set(c, (cl.get(c) ?? 0) + n); }
const top = (m: Map<string, number>, n: number): string[] => [...m].sort((x, y) => y[1] - x[1]).map((x) => x[0]).slice(0, n), plays = top(pl, 40).filter((p) => a.lore[p]).slice(0, Number(P)), calls = top(cl, Number(C));
const prep = matrixPrep(w.franchise, w.rules, DEFAULT_LEAGUE_SIM_CONFIG.game, { ...M, lineups: 12 }), ways: Record<string, { mastery: number; familiarity: number; first?: boolean }> = { base: { mastery: 0.6, familiarity: 0.5 }, mastery: { mastery: 0.95, familiarity: 0.5 }, known: { mastery: 0.6, familiarity: 0.75 }, both: { mastery: 0.95, familiarity: 0.75 }, 'both, 1st and 10': { mastery: 0.95, familiarity: 0.75, first: true } };
const out: Record<string, Record<string, [number, number]>> = {};
for (const [name, x] of Object.entries(ways)) { const o = (out[name] = {} as Record<string, [number, number]>); for (const p of plays) for (const c of calls) { let s = 0; for (let i = 0; i < Number(N); i++) { const k = x.first ? i * 12 : i, rep = matrixRep(prep, a.lore[p]!.program, callOfKey(c), 991, 'why', k, x)!; s += repEpa(rep, a.ep); } o[`${c}|${p}`] = [Number(N), s]; } }
writeFileSync(`${dir}/why.json`, JSON.stringify(out));
