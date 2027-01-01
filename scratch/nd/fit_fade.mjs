// How last season's calls should count as this season's arrive: what guesses a team's next game best. node fit_fade.mjs <weeks.jsonl>...
import { readFileSync } from 'node:fs';
const ways = { 'classic (last whole)': (l, L, N) => 1, 'this season only': (l, L, N) => (N ? 0.001 : 1) };
for (const K of [25, 50, 75, 100, 150, 200, 300, 400, 600]) { ways[`worth ${K}`] = (l, L) => K / L; ways[`halved at ${K}`] = (l, L, N) => K / (K + N); ways[`worth ${K}, less as it comes`] = (l, L, N) => (K / L) * K / (K + N); }
const out = {}; let games = 0;
for (const f of process.argv.slice(2)) for (const line of readFileSync(f, 'utf8').split('\n').filter(Boolean)) {
  const { last, weeks } = JSON.parse(line); const so = {};
  weeks.forEach((wk, k) => { for (const [t, m] of Object.entries(wk)) {
    if (!Object.keys(m).length) continue;
    const s = (so[t] ??= {}), l = last[t] ?? {}, L = Object.values(l).reduce((a, b) => a + b, 0), N = Object.values(s).reduce((a, b) => a + b, 0), n = Object.values(m).reduce((a, b) => a + b, 0);
    if (L && N) { games++; const ids = new Set([...Object.keys(l), ...Object.keys(s), ...Object.keys(m)]);
      for (const [name, w] of Object.entries(ways)) { const x = w(l, L, N), T = L * x + N; let ll = 0, br = 0; for (const p of ids) { const q = ((l[p] ?? 0) * x + (s[p] ?? 0)) / T, r = (m[p] ?? 0) / n; br += (q - r) ** 2; if (r) ll -= r * Math.log(0.98 * q + 0.02 / 60); } const o = (out[name] ??= { ll: 0, br: 0 }); o.ll += ll; o.br += br; } }
    for (const [p, c] of Object.entries(m)) s[p] = (s[p] ?? 0) + c;
  } });
}
console.log('team games', games); for (const [k, o] of Object.entries(out).sort((a, b) => a[1].br - b[1].br)) console.log(k.padEnd(32), 'miss', (o.br / games).toFixed(5), 'surprise', (o.ll / games).toFixed(4));
