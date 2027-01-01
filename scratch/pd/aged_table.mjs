/** node aged_table.mjs <aged.jsonl>: points a game against the same league and draw `as_is`, averaged by league. */
import { readFileSync } from 'node:fs';
const L = readFileSync(process.argv[2], 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)), mean = (x) => x.reduce((a, b) => a + b, 0) / x.length, se = (x) => Math.sqrt(x.reduce((a, b) => a + (b - mean(x)) ** 2, 0) / (x.length - 1) / x.length);
const seeds = [...new Set(L.map((l) => l.seed))].sort((a, b) => a - b), of = (m, s, d) => L.find((l) => l.mode === m && l.seed === s && l.draw === d);
for (const m of ['as_is', 'no_book', 'starting']) console.log(m, 'points', seeds.map((s) => mean(L.filter((l) => l.mode === m && l.seed === s).map((l) => l.ppg)).toFixed(1)).join(' '), 'yards', mean(L.filter((l) => l.mode === m).map((l) => l.yps)).toFixed(2), 'runs', mean(L.filter((l) => l.mode === m).map((l) => l.run)).toFixed(3));
for (const [a, b] of [['as_is', 'no_book'], ['as_is', 'starting'], ['starting', 'no_book']]) for (const k of ['ppg', 'epa']) {
  const by = seeds.map((s) => [1, 2, 3].flatMap((d) => (of(a, s, d) && of(b, s, d) ? [of(a, s, d)[k] - of(b, s, d)[k]] : []))).filter((x) => x.length), one = by.map(mean), all = by.flat();
  console.log(`${a} less ${b} (${k}): by league ${one.map((v) => v.toFixed(k === 'ppg' ? 1 : 3)).join(', ')} | average ${mean(one).toFixed(3)} ± ${se(one).toFixed(3)} (${one.length} leagues); over ${all.length} playings ± ${se(all).toFixed(3)}`);
}
