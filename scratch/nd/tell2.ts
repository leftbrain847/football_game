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

const KEEP = ['as is', 'all a quarter', 'cov 60 rush 60 call 100', 'calls + own 100', 'calls + own 60'];
const REPS = Number(process.argv[2]), out: Record<string, Record<string, number[]>> = {};
const put = (k: string, dir: string, v: number): void => { ((out[k] ??= {})[dir] ??= []).push(v); };
const D = M.doubt, d = (x: Partial<Record<Factor, number>>): MatrixConfig['doubt'] => ({ ...D, ...x });
const FITS: Record<string, MatrixConfig['doubt']> = {
  'as is': D,
  /*a*/'all halved': Object.fromEntries(Object.entries(D).map(([k, v]) => [k, v / 2])) as MatrixConfig['doubt'],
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
  console.log(dir, 'plays', plays.length);
  for (let rep = 0; rep < REPS; rep++) {
    const snap = (s: Snap): number => matrixSnap(prep, s.play, s.call, 5000 + rep, s.stage, s.i, a.ep, M), play = (ss: Snap[]): Look[] => ss.map((s) => ({ play: s.play, call: s.call, epa: snap(s) }));
    const look = (snaps: number, x: Partial<MatrixConfig> = {}): Look[] => play(firstLook({ plays, year: 1, seed: 5000 + rep, use, ran: (p) => run.get(p) ?? 0, maxBlitzers: 2 }, { ...M, looks: 999, maxSnaps: snaps, lookShare: 1, ...x }));
    const key = `${dir}/bank-${rep}.json`, pack = (l: Look[]): [string, string, number][] => l.map((x) => [x.play.id, callKey(x.call), x.epa]), un = (l: [string, string, number][]): Look[] => l.map(([p, c, e]) => ({ play: byId.get(p)!, call: callOfKey(c), epa: e }));
    let bank: Record<string, [string, string, number][]>;
    if (existsSync(key)) bank = JSON.parse(readFileSync(key, 'utf8'));
    else {
      bank = { look: pack(look(1650)), even: pack(look(1650, { evenCalls: 1 })) };
      // The rest of the summer on the ten plays run most: every call alike; or the calls the look likes best, in rounds that drop the worse half.
      const turns = (cs: MatrixCall[], n: number, stage: string): Snap[] => Array.from({ length: n }, (_, i) => ({ play: rank[i % 10]!, call: cs[Math.floor(i / 10) % cs.length]!, stage, i }));
      bank['topEven'] = pack(play(turns(calls, 1350, 'top even')));
      let left = calls, seen = un(bank['look']!); const got: Look[] = [];
      for (const [r, n] of [[0, 450], [1, 450], [2, 450]] as const) {
        const pool = fitPool(cellsOf(seen), { doubt: FITS['calls + own 60']!, sweeps: M.sweeps }), t = worthTable(pool, plays, keys, (p) => run.get(p) ?? 0, made, { play: 1, matchup: 1, call: 1 });
        const worth = (c: MatrixCall): number => t.levels[keys.indexOf(callKey(c))]!;
        left = left.slice().sort((x, y) => worth(x) - worth(y)).slice(0, [16, 8, 4][r]!); const l = play(turns(left, n, `race ${r}`)); got.push(...l); seen = [...seen, ...l];
      }
      bank['race'] = pack(got); writeFileSync(key, JSON.stringify(bank));
    }
    const L = Object.fromEntries(Object.entries(bank).map(([k, v]) => [k, un(v)])) as Record<string, Look[]>, designs: Record<string, Look[]> = { 'look+race by 2': [...L['look']!, ...L['race']!],  'look 1650': L['look']!,  };
    for (const [dn, looks] of Object.entries(designs)) for (const [fn, doubt] of Object.entries(FITS).filter(([f]) => KEEP.includes(f))) score(`${dn} | ${fn}`, cellsOf(looks), doubt);
    score('none | ', [], D);
    function score(name: string, cells: Cell[], doubt: MatrixConfig['doubt']): void {
      const table = cells.length ? { rules: '', year: 1, calls: keys, ...worthTable(fitPool(cells, { doubt, sweeps: M.sweeps }), plays, keys, (p) => run.get(p) ?? 0, made, M.inGames), findings: [], made: { snaps: 0, weighed: 0, lineups: '', mastery: 0, familiarity: 0 } } : undefined;
      const now: LearningNow = { ...now0, config: { ...now0.config, matrix: { enabled: !!table }, everything: true }, ...(table ? { matrix: { v: 1 as const, table } } : {}) };
      if (table) { let m = 0, n = 0, sp = 0; for (const p of top) { const row = table.plays[p]!, v = keys.map((_, k) => row[k]! + table.levels[k]!), r = keys.map((c) => T(c, p)), mv = v.reduce((x, y) => x + y, 0) / 33, mr = r.reduce((x, y) => x + y, 0) / 33; v.forEach((x, k) => { m += (x - mv - r[k]! + mr) ** 2; sp += (x - mv) ** 2; n++; }); } put(`miss | ${name}`, dir, Math.sqrt(m / n)); put(`spread | ${name}`, dir, Math.sqrt(sp / n)); }
      const teams = Object.keys(a.staffs);
      for (const film of ['real', 'own', 'none']) for (const t of [teams[rep % 12]!, teams[(rep + 5) % 12]!, teams[(rep + 9) % 12]!]) {
        const st = a.staffs[t]!, defense: Record<string, Belief> = {};
        if (film === 'real') Object.assign(defense, st.defense);
        else if (film === 'own') for (const [k, v] of Object.entries(st.defense)) { const b = k.indexOf('|'); if (b < 0 || !truth.has(k)) continue; const n = Math.round(v[0] / 6 + 0.5 * hashNormal(rep, t, k, 'n')); if (n > 0) defense[k] = [n, n * T(k.slice(0, b), k.slice(b + 1)) + Math.sqrt(n) * 1.4 * hashNormal(rep, t, k, 'luck')]; }
        const me: TeamStaff = { ...st, defense, learning: now }, memo = counterMemo(), by = filmByCall(defense), all: Belief = [0, 0]; for (const v of by.values()) { all[0] += v[0]; all[1] += v[1]; }
        const pooled = shrink(all, 0, A.priorSnaps), opts = callOptions(st, { distance: 10 }, base), val = opts.map((o) => { const c = callKey(o), mean = shrink(by.get(c) ?? [0, 0], callStart(me, c, pooled), A.priorSnaps); return { c, mean, v: new Map(ids.map((p) => [p, matchupWorth(me, defense[`${c}|${p}`], c, p, mean, A.sitPriorSnaps, memo)])) }; });
        for (const [cn, cfg] of [['10', A], ['25', { ...A, perEpa: 25 }], ['50', { ...A, perEpa: 50, maxShift: 8 }]] as const) {
        let allow = 0; const opps = teams.filter((x) => x !== t); for (const o of opps) { const mix = Object.entries(a.mix[o] ?? {}).filter(([p]) => ids.includes(p)), tt = mix.reduce((x, [, f]) => x + f, 0);
          const ww = chooseWeights(opts.map((x) => x.w), val.map((x) => -mix.reduce((y, [p, f]) => y + (f / tt) * x.v.get(p)!, 0)), chooserOf(st.style), cfg); allow += val.reduce((x, c, i) => x + ww[i]! * mix.reduce((y, [p, f]) => y + (f / tt) * T(c.c, p), 0), 0) / opps.length; }
        put(`allow ${film} | ${cn} | ${name}`, dir, allow); }
      }
    }
  }
}
const mean = (v: number[]): number => v.reduce((x, y) => x + y, 0) / v.length;
for (const what of ['miss', 'spread', 'allow none', 'allow own', 'allow real']) { console.log(`\n${what}`); for (const [k, g] of Object.entries(out)) if (k.startsWith(`${what} |`)) { const v = Object.values(g).map(mean); console.log(k.slice(what.length + 3).padEnd(50), mean(v).toFixed(4), ' ', v.map((x) => x.toFixed(3)).join(' ')); } }
