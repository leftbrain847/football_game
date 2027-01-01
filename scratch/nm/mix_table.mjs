/** Old against new in the same league: node scratch/nm/mix_table.mjs <folder of mix_*.jsonl or run folders>. Points and wins of new's teams in games against classic's. */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
const dir = process.argv[2], kind = process.argv[3] ?? 'mix', rows = [];
for (const d of readdirSync(dir)) { const f = d.endsWith('.jsonl') ? `${dir}/${d}` : `${dir}/${d}/seasons.jsonl`; if (!new RegExp(`^${kind}_[ab]-`).test(d) || !existsSync(f)) continue; rows.push(readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))); }
const mean = (x) => x.reduce((a, b) => a + b, 0) / x.length, se = (x) => (x.length < 2 ? NaN : Math.sqrt(x.reduce((a, b) => a + (b - mean(x)) ** 2, 0) / (x.length - 1) / x.length)), f = (v, d = 2) => (Number.isFinite(v) ? v.toFixed(d) : '-');
const sum = (L, k, t = 'cross') => L.reduce((a, r) => a + (t === 'cross' ? r.cross : r.all[t])[k], 0), full = Math.max(...rows.map((L) => L.length));
const M = [];
for (const L of rows.sort((a, b) => a[0].seed - b[0].seed || (a[0].arm < b[0].arm ? -1 : 1))) {
  const g = sum(L, 'g'), m = (sum(L, 'pf') - sum(L, 'pa')) / g; M.push({ L, m, w: sum(L, 'w') / g, g });
  console.log(`${L[0].arm} ${L[0].seed}: ${L.length} seasons, ${g} games, new ${f(sum(L, 'pf') / g, 1)} classic ${f(sum(L, 'pa') / g, 1)}, margin ${f(m)}, won ${f(100 * sum(L, 'w') / g, 0)}% | by season ${L.map((r) => f((r.cross.pf - r.cross.pa) / r.cross.g, 1)).join(' ')} | league points ${L.map((r) => f(r.ppg, 0)).join(' ')}`);
}
// A league and its swap together: better rosters cancel.
const pairs = [...new Set(M.map((x) => x.L[0].seed))].map((s) => M.filter((x) => x.L[0].seed === s && x.L.length === full)).filter((p) => p.length === 2).map((p) => ({ s: p[0].L[0].seed, m: mean(p.map((x) => x.m)), w: mean(p.map((x) => x.w)) }));
const done = M.filter((x) => x.L.length === full);
console.log(`leagues ${done.length}: margin ${f(mean(done.map((x) => x.m)))} ± ${f(se(done.map((x) => x.m)))} by league; pairs ${pairs.length}: ${f(pairs.length ? mean(pairs.map((p) => p.m)) : NaN)} ± ${f(se(pairs.map((p) => p.m)))} (${pairs.map((p) => `${p.s} ${f(p.m, 1)}`).join(', ')}), won ${f(100 * mean(done.map((x) => x.w)), 1)}% of ${done.reduce((a, x) => a + x.g, 0)} games`);
