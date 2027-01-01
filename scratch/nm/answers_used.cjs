// What a league's defenses call against its most-run new plays at the end, and what the matrix says: node answers_used.cjs <league folder>
const { readFileSync } = require('fs'), { gunzipSync } = require('zlib'), d = process.argv[2];
const w = JSON.parse(gunzipSync(readFileSync(d + '/world.json.gz'))).world, last = readFileSync(d + '/seasons.jsonl', 'utf8').trim().split('\n').map((x) => JSON.parse(x)).at(-1);
const a = w.adaptNew ?? w.adapt, T = a.matrix?.table, f2 = (v) => v.toFixed(2);
console.log(d.split('/').pop(), 'matrix', T ? `${Object.keys(T.plays).length} plays x ${T.calls.length} calls, ${T.findings.length} findings, made ${JSON.stringify(T.made).slice(0, 200)}` : 'none');
for (const t of last.top.filter((t) => !t.id.startsWith('base.')).slice(0, 6)) {
  const r = {}; let n = 0;
  for (const st of Object.values(a.staffs)) for (const [k, v] of Object.entries(st.defense)) if (k.endsWith('|' + t.id)) { const c = k.split('|')[0], x = (r[c] ??= [0, 0]); x[0] += v[0]; x[1] += v[1]; n += v[0]; }
  const used = Object.entries(r).sort((x, y) => y[1][0] - x[1][0]).slice(0, 5).map(([c, v]) => `${c} ${(100 * v[0] / n).toFixed(0)}% ${f2(v[1] / v[0])}`);
  const m = T?.plays[t.id], best = m ? T.calls.map((c, i) => [c, m[i]]).sort((x, y) => x[1] - y[1]) : [], exp = m ? Object.entries(r).reduce((s, [c, v]) => s + (T.calls.includes(c) ? m[T.calls.indexOf(c)] * v[0] : 0), 0) / n : 0;
  console.log(` ${t.id} n${t.n} ${t.yds}yd epa ${t.epa} | used ${used.join(', ')}${m ? ` | matrix best ${best.slice(0, 4).map(([c, v]) => `${c} ${f2(v)}`).join(', ')}; worst ${best.slice(-2).map(([c, v]) => `${c} ${f2(v)}`).join(', ')}; as called ${f2(exp)}` : ''}`);
}
