/** Why a setting climbs less: ideas drawn up, ideas copied, and what each kind of play earns. node why.mjs <runs> */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
const dir = process.argv[2], arms = {};
for (const d of readdirSync(dir)) { const f = d.endsWith('.jsonl') ? `${dir}/${d}` : `${dir}/${d}/seasons.jsonl`; if (!existsSync(f) || d.startsWith('six')) continue; const L = readFileSync(f, 'utf8').trim().split('\n').map(JSON.parse); if (L.length >= 8) (arms[L[0].arm] ??= []).push(L); }
const mean = (x) => x.reduce((a, b) => a + b, 0) / x.length, f = (v, d = 1) => v.toFixed(d);
console.log('| Setting | Drawn up a summer | Tried | Copied a summer | Different new plays in use, late | Best 8 plays, points a snap | New plays: own, points a snap | New: copied | Opening plays | Share own / copied / opening |\n|' + ' --- |'.repeat(10));
for (const a of Object.keys(arms).sort()) {
  const A = arms[a], over = (g) => mean(A.map((L) => mean(L.slice(-3).map(g)))), all = (g) => mean(A.map((L) => mean(L.map(g)))), o = (r, k) => r.byOrigin[k] ?? [0, 0, 0, 0], tot = (r) => Object.values(r.byOrigin).reduce((x, y) => x + y[0], 0);
  const per = (k) => { let n = 0, e = 0; for (const L of A) for (const r of L.slice(-3)) { n += o(r, k)[0]; e += o(r, k)[2]; } return n ? f(e / n, 2) : '-'; };
  console.log(`| ${a} | ${f(all((r) => r.adapt.invented))} | ${f(all((r) => r.adapt.tried), 0)} | ${f(all((r) => r.adapt.copied))} | ${f(over((r) => Object.keys(r.ran).length), 0)} | ${f(over((r) => r.top.reduce((x, t) => x + t.epa * t.n, 0) / r.top.reduce((x, t) => x + t.n, 0)), 2)} | ${per('invented')} | ${per('copied')} | ${per('base')} | ${f(100 * over((r) => o(r, 'invented')[0] / tot(r)), 0)} / ${f(100 * over((r) => o(r, 'copied')[0] / tot(r)), 0)} / ${f(100 * over((r) => o(r, 'base')[0] / tot(r)), 0)}% |`);
}
