/** One slider's settings side by side, each gap against the first from the same seeds: node one_table.mjs <runs> <seasons> <arm> <arm> ... Only seeds every setting has. */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
const [dir, N, ...arms] = process.argv.slice(2), n = Number(N), by = {}, builds = new Set();
for (const d of readdirSync(dir)) {
  const f = d.endsWith('.jsonl') ? `${dir}/${d}` : `${dir}/${d}/seasons.jsonl`; if (!existsSync(f)) continue;
  const L = readFileSync(f, 'utf8').trim().split('\n').map(JSON.parse); if (!L[0] || !arms.includes(L[0].arm) || L.length < n) continue;
  builds.add(L[0].build); (by[L[0].arm] ??= {})[L[0].seed] = L.slice(0, n);
}
if (builds.size !== 1) throw new Error(`builds: ${[...builds]}`);
const seeds = Object.keys(by[arms[0]]).filter((s) => arms.every((a) => by[a]?.[s])), mean = (x) => x.reduce((a, b) => a + b, 0) / x.length, sd = (x) => Math.sqrt(x.reduce((a, b) => a + (b - mean(x)) ** 2, 0) / (x.length - 1));
const late = (g) => (L) => mean(L.slice(-3).map(g)), early = (g) => (L) => mean(L.slice(0, 2).map(g)), tot = (r) => Object.values(r.byOrigin).reduce((x, y) => x + y[0], 0);
const newer = (r) => 100 * ((r.byOrigin.invented?.[0] ?? 0) + (r.byOrigin.copied?.[0] ?? 0)) / tot(r), per = (L) => { let k = 0, e = 0; for (const r of L.slice(-3)) for (const o of ['invented', 'copied']) { k += r.byOrigin[o]?.[0] ?? 0; e += r.byOrigin[o]?.[2] ?? 0; } return k ? e / k : NaN; };
const M = { 'Points a game, late': late((r) => r.ppg), 'Climb': (L) => late((r) => r.ppg)(L) - early((r) => r.ppg)(L), 'Points a drive, late': late((r) => r.ppd), "New plays' share, late %": late(newer), 'Different new plays in use, late': late((r) => Object.keys(r.ran).length), 'A new play, points a snap': per, 'Copied a summer': (L) => mean(L.map((r) => r.adapt.copied)), 'Plays alike %': late((r) => 100 * r.alikeOff), 'Calls alike %': late((r) => 100 * r.alikeDef), 'Win share spread': (L) => 100 * mean(L.map((r) => r.sdWin)), 'Hurdles, % of moves': (L) => 100 * L.at(-1).hurdleShare, 'Hurdles, % in season 1': (L) => 100 * L[0].hurdleShare, 'Hurdles per 100 carries, late': (L) => 100 * L.at(-1).hurdlesPerCarry };
console.log(`build ${[...builds]}, seeds ${seeds.join(', ')}, ${n} seasons\n\n| | ${arms.join(' | ')} |\n|${' --- |'.repeat(arms.length + 1)}`);
for (const [k, g] of Object.entries(M)) { const f = (v) => v.toFixed(Math.abs(v) < 4 ? 2 : 1); console.log(`| ${k} | ${arms.map((a, i) => { const v = mean(seeds.map((s) => g(by[a][s]))), d = seeds.map((s) => g(by[a][s]) - g(by[arms[0]][s])); return i ? `${f(v)} (${mean(d) >= 0 ? '+' : ''}${f(mean(d))} ± ${f(sd(d) / Math.sqrt(d.length))})` : f(v); }).join(' | ')} |`); }
console.log('\nLate points by seed'); for (const a of arms) console.log(a, seeds.map((s) => `${s}: ${late((r) => r.ppg)(by[a][s]).toFixed(0)}`).join('  '));
