/** The sliders' tables: node scratch/ns/table.mjs <runs folder> [last season]. Each setting against coaches 1, players 1 from the same seeds. */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
const dir = process.argv[2], upTo = Number(process.argv[3] ?? 0), by = {}, builds = new Set();
for (const d of readdirSync(dir)) {
  const f = d.endsWith('.jsonl') ? `${dir}/${d}` : `${dir}/${d}/seasons.jsonl`;
  if (!existsSync(f)) continue;
  const L = readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  if (L.length && L[0].build !== undefined) builds.add(L[0].build);
  if (L.length && !d.startsWith('six_points')) (by[L[0].arm] ??= {})[L[0].seed] = L;
}
const mean = (x) => x.reduce((a, b) => a + b, 0) / x.length, sd = (x) => Math.sqrt(x.reduce((a, b) => a + (b - mean(x)) ** 2, 0) / (x.length - 1));
/** How fast a new play spreads: teams running it (5 snaps or more) in its first season on the field, and two seasons on, for plays that showed up early enough. */
function spread(L, teams) {
  const born = {}, now = [], later = [];
  L.forEach((r, i) => { for (const id of Object.keys(r.ran)) born[id] ??= i; });
  for (const [id, i] of Object.entries(born)) if (i + 2 < L.length) { now.push((L[i].ran[id] ?? 0) / teams); later.push((L[i + 2].ran[id] ?? 0) / teams); }
  return now.length ? [100 * mean(now), 100 * mean(later)] : [NaN, NaN];
}
const M = {
  'Points a game, first two': (L) => mean(L.slice(0, 2).map((r) => r.ppg)),
  'last three': (L) => mean(L.slice(-3).map((r) => r.ppg)),
  'Points a drive, last three': (L) => mean(L.slice(-3).map((r) => r.ppd)),
  "Teams' plays alike": (L) => 100 * mean(L.slice(-3).map((r) => r.alikeOff)),
  "Teams' calls alike": (L) => 100 * mean(L.slice(-3).map((r) => r.alikeDef)),
  'New plays, share of snaps': (L) => 100 * mean(L.slice(-3).map((r) => ((r.byOrigin.invented?.[0] ?? 0) + (r.byOrigin.copied?.[0] ?? 0)) / Object.values(r.byOrigin).reduce((a, b) => a + b[0], 0))),
  'Teams on a new play, year 1': (L) => spread(L, L[0].teams32 ? 32 : 12)[0],
  'year 3': (L) => spread(L, L[0].teams32 ? 32 : 12)[1],
  'Win share spread': (L) => 100 * mean(L.map((r) => r.sdWin)),
  'Margin spread': (L) => mean(L.map((r) => r.sdMargin)),
  'Hurdles a carry': (L) => 100 * mean(L.slice(-1).map((r) => r.hurdlesPerCarry)),
  'Summer, seconds': (L) => mean(L.map((r) => r.summerS)),
};
const f = (v) => (Number.isFinite(v) ? v.toFixed(Math.abs(v) < 10 ? 2 : 1) : '-');
if (builds.size > 1) throw new Error(`two builds in one table: ${[...builds].join(', ')}`);
console.log(`| Setting | Leagues x seasons | ${Object.keys(M).join(' | ')} |\n|${' --- |'.repeat(Object.keys(M).length + 2)}`);
for (const a of Object.keys(by).sort()) {
  const n = upTo || Math.max(...Object.values(by[a]).map((L) => L.length)), base = by[a.replace(/^(c[\d.]+_p[\d.]+|classic)/, 'c1_p1')] ?? {};
  const full = Object.entries(by[a]).filter(([, L]) => L.length >= n); if (!full.length) continue;
  const cells = Object.values(M).map((g) => {
    const at = mean(full.map(([, L]) => g(L.slice(0, n)))), gaps = full.filter(([s]) => base[s]?.length >= n && base[s] !== by[a][s]).map(([s, L]) => g(L.slice(0, n)) - g(base[s].slice(0, n)));
    return gaps.length ? `${f(at)} (${mean(gaps) >= 0 ? '+' : ''}${f(mean(gaps))}${gaps.length > 1 ? ` ± ${f(sd(gaps) / Math.sqrt(gaps.length))}` : ''})` : f(at);
  });
  console.log(`| ${a} | ${full.length} x ${n} | ${cells.join(' | ')} |`);
}
