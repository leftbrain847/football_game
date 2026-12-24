// The long tasks of a measure.mjs --profile run and the functions they were spent in; --steady adds the ordinary frames.
import { readFileSync } from 'node:fs';
const f = process.argv[2], minGap = +(process.argv[3] ?? 60), top = +(process.argv[4] ?? 9);
const log = JSON.parse(readFileSync(f)), P = JSON.parse(readFileSync(f.replace('.json', '.cpuprofile')));
const N = new Map(P.nodes.map((n) => [n.id, n])); for (const n of P.nodes) for (const c of n.children ?? []) N.get(c).parent = n;
let t = P.startTime; const S = P.samples.map((id, i) => ({ t: (t += P.timeDeltas[i]) / 1000, d: P.timeDeltas[i] / 1000, n: N.get(id) }));
// Clock offset: profile time vs performance.now, from idle gaps vs. frames: the profile's start is just before t0.
const off = P.startTime / 1000 - log.t0 + 2;
const name = (n) => `${n.callFrame.functionName || '(anon)'}:${n.callFrame.lineNumber + 1}`;
const lm = (t) => { let r = ''; for (const m of log.marks) if (m.t <= t) r = `${m.n} +${Math.round(t - m.t)}`; return r; };
function agg(a, b) { const incl = new Map(), self = new Map(); let busy = 0; for (const s of S) { const st = s.t - off; if (st < a || st > b) continue; const nm = s.n.callFrame.functionName; if (nm === '(idle)') continue; busy += s.d; const seen = new Set(); self.set(name(s.n), (self.get(name(s.n)) ?? 0) + s.d); for (let n = s.n; n; n = n.parent) { const k = name(n); if (!seen.has(k)) { seen.add(k); incl.set(k, (incl.get(k) ?? 0) + s.d); } } } return { busy, incl, self }; }
const show = (m, k) => [...m].sort((x, y) => y[1] - x[1]).slice(0, k).map(([n, v]) => `${n} ${v.toFixed(0)}`).join(', ');
const long = log.long.filter((l) => l.t > log.t0 && l.d >= minGap).sort((a, b) => b.d - a.d).slice(0, 24).sort((a, b) => a.t - b.t);
for (const l of long) { const r = agg(l.t - 3, l.t + l.d + 3); console.log(`\n${l.d.toFixed(0)} ms at ${l.t.toFixed(0)} (${lm(l.t)}) busy ${r.busy.toFixed(0)}\n  incl: ${show(r.incl, top * 2)}\n  self: ${show(r.self, top)}`); }
if (process.argv.includes('--steady')) { const r = agg(log.t0 + 5000, Infinity); console.log('\nSTEADY incl', r.busy.toFixed(0), show(r.incl, 70).replaceAll(', ', '\n  ')); console.log('SELF', show(r.self, 50).replaceAll(', ', '\n  ')); }
