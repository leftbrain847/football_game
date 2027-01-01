/** Does the summer's estimate tell calls apart? Real summers of snaps, fitted many ways, held against the truth (truth.jsonl). node tell.mjs <repeats> <league dir>... */
import { readFileSync, existsSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { DEFAULT_GAME_CONFIG, deepMerge } from '../../engine/src';
import { hashNormal } from '../../src/franchise/trade';
import { DEFAULT_LEAGUE_SIM_CONFIG, type LeagueWorld } from '../../src/league';
import { DEFAULT_ADAPTIVE_CONFIG as A, chooseWeights, shrink, type Belief } from '../../src/league/adapt/choose';
import { callKey, callOptions, chooserOf, counterMemo, filmByCall, type TeamStaff } from '../../src/league/adapt/staff';
import { programLegal } from '../../src/league/adapt/legality/view';
import { worthTable } from '../../src/league/learning/matrix';
import { allCalls, callShares } from '../../src/league/learning/matrix/calls';
import { DEFAULT_MATRIX_CONFIG as M, type Factor, type MatrixConfig } from '../../src/league/learning/matrix/config';
import { fitPool } from '../../src/league/learning/matrix/pool';
import { matrixPrep, matrixSnap } from '../../src/league/learning/matrix/practice';
import { firstLook, type Snap } from '../../src/league/learning/matrix/run';
import { callOfKey, cellsOf, type Cell, type Look, type MatrixCall } from '../../src/league/learning/matrix/table';
import { callStart, matchupWorth } from '../../src/league/learning/matchup';
import { learningNow, type LearningNow } from '../../src/league/learning/state';
import type { PlayProgram } from '../../src/league/adapt/program';

const REPS = Number(process.argv[2]), out: Record<string, Record<string, number[]>> = {};
const put = (k: string, dir: string, v: number): void => { ((out[k] ??= {})[dir] ??= []).push(v); };
const D = M.doubt, d = (x: Partial<Record<Factor, number>>): MatrixConfig['doubt'] => ({ ...D, ...x });
const FITS: Record<string, MatrixConfig['doubt']> = {
  'as is': D,
  'all halved': Object.fromEntries(Object.entries(D).map(([k, v]) => [k, v / 2])) as MatrixConfig['doubt'],
  'all a quarter': Object.fromEntries(Object.entries(D).map(([k, v]) => [k, v / 4])) as MatrixConfig['doubt'],
  'call 120': d({ call: 120 }), 'call 60': d({ call: 60 }), 'cov 60 rush 60 call 100': d({ coverage: 60, rushers: 60, call: 100 }),
  'play x cov 100': d({ play_coverage: 100 }), 'play x cov 50': d({ play_coverage: 50 }), 'play_call 60': d({ play_call: 60 }),
  'calls + own 100': d({ coverage: 60, rushers: 60, call: 100, play_coverage: 100, play_rushers: 100, play_call: 100 }),
  'calls + own 60': d({ coverage: 60, rushers: 60, call: 60, play_coverage: 60, play_rushers: 60, play_call: 60 }),
  'calls + own 30': d({ coverage: 60, rushers: 60, call: 60, play_coverage: 30, play_rushers: 30, play_call: 30 }),
};
for (const dir of process.argv.slice(3)) {
  const w = (JSON.parse(gunzipSync(readFileSync(`${dir}/world.json.gz`)).toString()) as { world: LeagueWorld }).world, a = w.adapt!, game = DEFAULT_LEAGUE_SIM_CONFIG.game, base = deepMerge(deepMerge(DEFAULT_GAME_CONFIG, game.engine), w.rules);
  const truth = new Map<string, number>(), ids: string[] = []; for (const l of readFileSync(`${dir}/truth.jsonl`, 'utf8').split('\n').filter(Boolean)) { const [id, c, n, s] = JSON.parse(l) as [string, string, number, number]; truth.set(`${c}|${id}`, s / n); if (!ids.includes(id)) ids.push(id); }
  const T = (c: string, p: string): number => truth.get(`${c}|${p}`)!, run = new Map<string, number>(); for (const m of Object.values(a.mix)) for (const [p, n] of Object.entries(m)) run.set(p, (run.get(p) ?? 0) + n);
  const byId = new Map<string, PlayProgram>(); for (const st of Object.values(a.staffs)) for (const e of st.book) if (programLegal(e.program, base)) byId.set(e.program.id, e.program);
  for (const id of ids) if (!byId.has(id)) byId.set(id, a.lore[id]!.program);
  const plays = [...byId.values()], calls = allCalls(2), keys = calls.map(callKey), use: Record<string, number[]> = {}; for (const [k, v] of Object.entries(Object.values(a.staffs)[0]!.defense)) { const b = k.indexOf('|'); if (b > 0) (use[k.slice(0, b)] ??= [0])[0]! += v[0]; }
  const made = callShares(calls, use, 0), prep = matrixPrep(w.franchise, w.rules, game, M), held = { ...w, franchise: { ...w.franchise, extra: { ...w.franchise.extra, sandbox: { learning: { system: 'new' } } } } }, now0 = learningNow(held as never, a)! as LearningNow;
  ids.sort((x, y) => (run.get(y) ?? 0) - (run.get(x) ?? 0)); const top = ids.slice(0, 10), rank = plays.slice().sort((x, y) => (run.get(y.id) ?? 0) - (run.get(x.id) ?? 0)).slice(0, 10);
  
  for (const t of Object.keys(a.staffs)) { const st = a.staffs[t]!, opts = callOptions(st, { distance: 10 }, base), by = filmByCall(st.defense);
    for (const o of Object.keys(a.staffs)) if (o !== t) { const mix = Object.entries(a.mix[o] ?? {}).filter(([p]) => ids.includes(p)), tt = mix.reduce((x, [, f]) => x + f, 0), e = opts.map((x) => mix.reduce((y, [p, f]) => y + (f / tt) * T(callKey(x), p), 0));
      const go = (name: string, cfg: typeof A, v: number[] = e): void => { const ww = chooseWeights(opts.map((x) => x.w), v.map((x) => -x), chooserOf(st.style), cfg); put(name, dir, e.reduce((x, y, k) => x + y * ww[k]!, 0)); };
      go('coordinator, no film', A, e.map(() => 0)); go('everything known, chooser as is', A); go('everything known, perEpa 25', { ...A, perEpa: 25 }); go('everything known, perEpa 50 maxShift 8', { ...A, perEpa: 50, maxShift: 8 }); go('everything known, explore 0.02', { ...A, explore: 0.02 }); go('everything known, 25 and 0.02', { ...A, perEpa: 25, explore: 0.02 });
      put('best single call every snap', dir, Math.min(...e)); put('play known before the snap, best call', dir, mix.reduce((y, [p, f]) => y + (f / tt) * Math.min(...opts.map((x) => T(callKey(x), p))), 0)); } }

}
const mean = (v: number[]): number => v.reduce((x, y) => x + y, 0) / v.length;
for (const [k, g] of Object.entries(out)) { const v = Object.values(g).map(mean); console.log(k.padEnd(46), mean(v).toFixed(3), ' ', v.map((x) => x.toFixed(3)).join(' ')); }
