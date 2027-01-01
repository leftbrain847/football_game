/** The tables from the leagues' season lines: node scratch/nm/table.mjs <runs or results folder>. Only finished ten-season leagues count in the climb. */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
const dir = process.argv[2], N = Number(process.argv[3] ?? 10), arms = {};
for (const d of readdirSync(dir)) {
  const f = d.endsWith('.jsonl') ? `${dir}/${d}` : `${dir}/${d}/seasons.jsonl`;
  if (!existsSync(f) || /^(why|answers)-/.test(d)) continue;
  const L = readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  for (const r of L) r.newShare = ((r.byOrigin.invented?.[0] ?? 0) + (r.byOrigin.copied?.[0] ?? 0)) / Object.values(r.byOrigin).reduce((a, b) => a + b[0], 0);
  if (L.length) (arms[L[0].arm] ??= {})[L[0].seed] = L;
}
const cmpDir = process.argv[4]; if (cmpDir) for (const d of readdirSync(cmpDir)) { const f = `${cmpDir}/${d}/seasons.jsonl`; if (!existsSync(f)) continue; const L = readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); if (L.length) (arms[L[0].arm] ??= {})[L[0].seed] = L; }
const mean = (x) => x.reduce((a, b) => a + b, 0) / x.length, sd = (x) => (x.length < 2 ? NaN : Math.sqrt(x.reduce((a, b) => a + (b - mean(x)) ** 2, 0) / (x.length - 1)));
const early = (L, k) => mean(L.slice(0, 2).map((r) => r[k])), late = (L, k) => mean(L.slice(N - 3, N).map((r) => r[k])), climb = (L, k) => late(L, k) - early(L, k), f = (v, d = 1) => (Number.isFinite(v) ? v.toFixed(d) : '-');
const full = (a) => Object.entries(arms[a] ?? {}).filter(([, L]) => L.length >= N), order = ['control', ...Object.keys(arms).filter((a) => a !== 'control').sort()];
console.log(`| | Leagues | Points a game, seasons 1-2 | Seasons 8-10 | Climb (each league) | Climb less than control's, same seeds | ± | Points a drive, early / late | Yards a snap | Plays drawn up since, share late | Top play late |\n|${' --- |'.repeat(11)}`);
for (const a of order) {
  const F = full(a); if (!F.length) continue; const m = (g) => mean(F.map(([, L]) => g(L)));
  const gap = F.filter(([s]) => arms.control?.[s]?.length >= N).map(([s, L]) => climb(arms.control[s], 'ppg') - climb(L, 'ppg'));
  console.log(`| ${a} | ${F.length} | ${f(m((L) => early(L, 'ppg')))} | ${f(m((L) => late(L, 'ppg')))} | ${f(m((L) => climb(L, 'ppg')))} (${F.map(([, L]) => f(climb(L, 'ppg'), 0)).join(', ')}) | ${a === 'control' || !gap.length ? '-' : f(mean(gap))} | ${a === 'control' ? '-' : f(sd(gap) / Math.sqrt(gap.length))} | ${f(m((L) => early(L, 'ppd')), 2)} / ${f(m((L) => late(L, 'ppd')), 2)} | ${f(m((L) => early(L, 'yps')), 2)} / ${f(m((L) => late(L, 'yps')), 2)} | ${f(100 * m((L) => late(L, 'newShare')), 0)}% | ${f(100 * m((L) => late(L, 'topShare')), 0)}% |`);
}
console.log('\nPoints a game by season');
for (const a of order) for (const [s, L] of Object.entries(arms[a] ?? {})) console.log(`${a} ${s}: ${L.map((r) => f(r.ppg, 0)).join(' ')} | big ${f(100 * early(L, 'big'))}->${L.length >= N ? f(100 * late(L, 'big')) : '-'}% | run ${f(100 * L[0].run, 0)}->${f(100 * L.at(-1).run, 0)}% | known ${f(L[0].known, 2)}->${f(L.at(-1).known, 2)} | mastery ${f(L[0].mastery, 2)}->${f(L.at(-1).mastery, 2)} | snaps ${f(L[0].snaps, 0)}->${f(L.at(-1).snaps, 0)} | last top ${L.at(-1).top[0].id} ${L.at(-1).top[0].yds} yds`);
