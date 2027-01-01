/** How near each way of starting a thin matchup gets to the truth (truth.jsonl), and what the calls it leads to allow.
 * node judge.mjs <league dir>...   Film made from half the truth's own worth plus luck, at the league's real counts x share; scored on all. */
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { DEFAULT_GAME_CONFIG, deepMerge } from '../../engine/src';
import { DEFAULT_LEAGUE_SIM_CONFIG, type LeagueWorld } from '../../src/league';
import { hashNormal } from '../../src/franchise/trade';
import { DEFAULT_ADAPTIVE_CONFIG as A, chooseWeights, shrink, type Belief } from '../../src/league/adapt/choose';
import { callKey, callOptions, chooserOf, filmByCall } from '../../src/league/adapt/staff';
import { borrowMemo, borrowed as shipped } from '../../src/league/learning/borrow';
import { fullLearning } from '../../src/league/learning/config';
import { matrixSummer } from '../../src/league/learning/matrix';
import { emptyTape } from '../../src/league/match';
import { learningNow, type LearningNow } from '../../src/league/learning/state';

const byLeague: Record<string, Record<string, number>> = {};
// The first try, kept for the comparison: raw film by kind, toward the call's average.
type B2 = Map<string, Belief>;
const filmByKind = (now: LearningNow, defense: Record<string, Belief>): B2 => { const out: B2 = new Map(); for (const [k, v] of Object.entries(defense)) { const bar = k.indexOf('|'), f = bar < 0 ? undefined : now.plays[k.slice(bar + 1)]; if (!f) continue; const kind = `${k.slice(0, bar)}|${f.kind}`; for (const key of [kind, `${kind}|${f.group}`]) { const a = out.get(key); if (a) { a[0] += v[0]; a[1] += v[1]; } else out.set(key, [v[0], v[1]]); } } return out; };
const borrowed = (now: LearningNow, staff: { defense: Record<string, Belief> }, call: string, pid: string, mean: number, film: B2, cfg: { kindSnaps: number; menSnaps: number }): number | null => { const f = now.plays[pid]; if (!f) return null; const own = staff.defense[`${call}|${pid}`], kind = `${call}|${f.kind}`; const others = (k: string): Belief => { const b = film.get(k); return b ? [Math.max(0, b[0] - (own?.[0] ?? 0)), b[1] - (own?.[1] ?? 0)] : [0, 0]; }; return shrink(others(`${kind}|${f.group}`), shrink(others(kind), mean, cfg.kindSnaps), cfg.menSnaps); };
const tot: Record<string, { n: number; miss: number; miss2: number; allow: number; sq: number }> = {};
const add = (k: string, miss: number, allow: number, n = 1): void => { const t = (tot[k] ??= { n: 0, miss: 0, miss2: 0, allow: 0, sq: 0 }); t.n += n; t.miss += miss; t.allow += allow; t.sq += allow * allow; };
for (const dir of process.argv.slice(2)) {
  const w = (JSON.parse(gunzipSync(readFileSync(`${dir}/world.json.gz`)).toString()) as { world: LeagueWorld }).world, a = w.adapt!;
  const truth = new Map<string, Belief>(), ids = new Set<string>();
  for (const l of readFileSync(`${dir}/truth.jsonl`, 'utf8').split('\n').filter(Boolean)) { const [id, c, n, s] = JSON.parse(l) as [string, string, number, number]; truth.set(`${c}|${id}`, [n, s]); ids.add(id); }
  const T = (c: string, p: string): number => { const b = truth.get(`${c}|${p}`)!; return b[1] / b[0]; };
  const game = DEFAULT_LEAGUE_SIM_CONFIG.game, base = deepMerge(deepMerge(DEFAULT_GAME_CONFIG, game.engine), w.rules);
  const held = { ...w, franchise: { ...w.franchise, extra: { ...w.franchise.extra, sandbox: { learning: { system: 'new' } } } } };
  const now = learningNow(held as never, a)! as LearningNow;
  // The matrix's own summer, for the plays it would know.
  const use: Record<string, Belief> = {}; for (const [k, v] of Object.entries(Object.values(a.staffs)[0]!.defense)) { const c = k.split(/[|@]/)[0]!; if (k.includes('|')) (use[c] ??= [0, 0])[0] += v[0]; }
  const m = matrixSummer(a, { world: w, tape: { ...emptyTape(), defense: use } as never, year: 50, game, config: fullLearning({ system: 'new' }) });
  const rows = m.matrix!.table!;
  console.log(dir, 'plays', ids.size, 'groups', JSON.stringify([...ids].reduce((o, p) => { const f = now.plays[p]!, k = `${f.kind} ${f.group}`; o[k] = (o[k] ?? 0) + 1; return o; }, {} as Record<string, number>)));
  const teams = Object.keys(a.staffs), calls = [...new Set([...truth.keys()].map((k) => k.split('|')[0]!))];
  for (const share of [0, 1, 1 / 6]) for (let rep = 0; rep < (share === 0 ? 1 : 6); rep++) for (const t of teams.slice(0, share === 1 ? 12 : 12)) {
    const st = a.staffs[t]!, defense: Record<string, Belief> = {};
    if (share === 0) Object.assign(defense, st.defense);
    else for (const [k, v] of Object.entries(st.defense)) {
      const bar = k.indexOf('|'); if (bar < 0) continue;
      const n = Math.round(v[0] * share + 0.5 * hashNormal(rep, t, k, 'n')); if (n <= 0 || !truth.has(k)) continue;
      defense[k] = [n, n * T(k.slice(0, bar), k.slice(bar + 1)) + Math.sqrt(n) * 1.3 * hashNormal(rep, t, k, 'luck')];
    }
    const by = filmByCall(defense), all: Belief = [0, 0]; for (const v of by.values()) { all[0] += v[0]; all[1] += v[1]; }
    const pooled = shrink(all, 0, A.priorSnaps), film = filmByKind(now, defense), mean = (c: string): number => shrink(by.get(c), pooled, A.priorSnaps);
    const B = (ks: number, ms: number) => (c: string, p: string): number => borrowed(now, { defense }, c, p, mean(c), film, { kindSnaps: ks, menSnaps: ms }) ?? mean(c);
    // Play-adjusted: what a call did over each play's own average.
    const avg = new Map<string, Belief>(); for (const [k, v] of Object.entries(defense)) { const b = k.indexOf('|'); if (b < 0) continue; const p = k.slice(b + 1), x = avg.get(p); if (x) { x[0] += v[0]; x[1] += v[1]; } else avg.set(p, [...v]); }
    const resid: Record<string, Belief> = {}; for (const [k, v] of Object.entries(defense)) { const b = k.indexOf('|'); if (b < 0) continue; resid[k] = [v[0], v[1] - v[0] * shrink(avg.get(k.slice(b + 1)), pooled, 20)]; }
    const rby = filmByCall(resid), rfilm = filmByKind(now, resid), R = (ks: number, ms: number, main = 200) => (c: string, p: string): number => borrowed(now, { defense: resid }, c, p, shrink(rby.get(c), 0, main), rfilm, { kindSnaps: ks, menSnaps: ms }) ?? 0;
    const X = (c: string, p: string): number => mean(c) + (rows.plays[p]?.[rows.calls.indexOf(c)] ?? 0);
    // A play the matrix hasn't tried: what it says of the others like it.
    const like = (c: string, p: string): number => { const f = now.plays[p]!; let n = 0, s = 0; for (const q of ids) { const g = now.plays[q]!; if (q === p || g.kind !== f.kind || g.group !== f.group) continue; const v = rows.plays[q]?.[rows.calls.indexOf(c)]; if (v !== undefined) { n++; s += v; } } return mean(c) + (n ? s / n : 0); };
    const resStart = (f: (c: string, p: string) => number) => ({ start: f, film: resid });
    const ways: Record<string, { start: (c: string, p: string) => number; film: Record<string, Belief> }> = {
      classic: { start: (c) => mean(c), film: defense }, truth: { start: T, film: {} }, 'borrow 60/60': { start: B(60, 60), film: defense }, 'borrow 120/120': { start: B(120, 120), film: defense },
      matrix: { start: X, film: defense }, 'matrix of its like': { start: like, film: defense },
      // The matrix's word for the plays like it, then the film's.
    };
    const sm = borrowMemo(now, defense); ways['AS BUILT'] = { start: (c, p) => shipped(now, defense, c, p, sm), film: defense };
    for (const m0 of [20, 60, 120]) for (const k of [60, 120, 240, 1e9]) ways[`over ${m0} ${k}`] = resStart(R(k, k, m0));
    ways['over 60 120 then matrix'] = resStart((c, p) => R(1e9, 1e9, 60)(c, p) + (rows.plays[p]?.[rows.calls.indexOf(c)] ?? 0));
    ways['over 60 120 then like'] = resStart((c, p) => R(1e9, 1e9, 60)(c, p) + like(c, p) - mean(c));
    for (const [name, way] of Object.entries(ways)) for (const sk of [20]) {
      const val = (c: string, p: string): number => shrink(way.film[`${c}|${p}`], way.start(c, p), name === 'truth' ? 1e9 : sk);
      // Miss: over the calls, each play's own level taken out.
      let miss = 0, n = 0;
      for (const p of ids) { const v = calls.map((c) => val(c, p)), r = calls.map((c) => T(c, p)), mv = v.reduce((x, y) => x + y, 0) / v.length, mr = r.reduce((x, y) => x + y, 0) / r.length; for (let i = 0; i < v.length; i++) { miss += (v[i]! - mv - r[i]! + mr) ** 2; n++; } }
      // Allowed: the calls it leads to, against three opponents' mixes.
      let allow = 0; const opps = teams.filter((x) => x !== t).slice(0, 5), opts = callOptions(st, { distance: 10 }, base);
      for (const o of opps) { const mix = Object.entries(a.mix[o] ?? {}).filter(([p]) => ids.has(p)), tt = mix.reduce((x, [, f]) => x + f, 0), e = (g: (c: string, p: string) => number, c: string): number => mix.reduce((x, [p, f]) => x + (f / tt) * g(c, p), 0);
        const ww = chooseWeights(opts.map((x) => x.w), opts.map((x) => -e(val, callKey(x))), chooserOf(st.style), A); allow += opts.reduce((x, c, i) => x + ww[i]! * e(T, callKey(c)), 0) / opps.length; }
      { const g = (byLeague[`${share === 0 ? 'real' : share === 1 ? 'league' : 'own'} | ${name}`] ??= {}); g[dir] = (g[dir] ?? 0) + allow / (12 * (share === 0 ? 1 : 6)); }
      add(`${share === 0 ? 'real film' : share === 1 ? 'made, league' : 'made, own'} | ${name} | ${sk}`, miss / n, allow);
    }
  }
}
for (const [k, t] of Object.entries(tot)) console.log(k.padEnd(45), 'rms miss', Math.sqrt(t.miss / t.n).toFixed(4), 'allowed', (t.allow / t.n).toFixed(4));

for (const [k, g] of Object.entries(byLeague)) { const c = byLeague[`${k.split(' | ')[0]} | classic`]!; console.log('vs classic', k.padEnd(36), Object.keys(g).map((d) => (1000 * (g[d]! - c[d]!)).toFixed(1).padStart(6)).join(' ')); }
