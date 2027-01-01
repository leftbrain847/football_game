/** Mixed leagues: is it new's offenses or its defenses? node scratch/nm/sides.mjs <kind> <folder> [folder ...]. Points a game an offense scores, by who learns how on each side of the ball; a league and its swap together, so rosters cancel. */
import { readdirSync, readFileSync } from 'node:fs';
const [kind, ...dirs] = process.argv.slice(2), by = {};
for (const d of dirs) for (const f of readdirSync(d)) { const m = f.match(new RegExp(`^${kind}_([ab])-(\\d+)\\.jsonl$`)); if (m) (by[m[2]] ??= {})[m[1]] = readFileSync(`${d}/${f}`, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); }
const mean = (x) => x.reduce((a, b) => a + b, 0) / x.length, se = (x) => Math.sqrt(x.reduce((a, b) => a + (b - mean(x)) ** 2, 0) / (x.length - 1) / x.length), f = (v) => (v >= 0 ? '+' : '') + v.toFixed(1);
/** Points a game: new's and classic's offense against new's and classic's defense. */
function cells(L) {
  const s = (g) => L.reduce((a, r) => a + g(r), 0), g = s((r) => r.cross.g), nn = s((r) => r.all.new.g) - g, cc = s((r) => r.all.classic.g) - g;
  return { NC: s((r) => r.cross.pf) / g, CN: s((r) => r.cross.pa) / g, NN: (s((r) => r.all.new.pf) - s((r) => r.cross.pf)) / nn, CC: (s((r) => r.all.classic.pf) - s((r) => r.cross.pa)) / cc };
}
for (const [name, a, b] of [['all five seasons', 0, 5], ['seasons 1-3', 0, 3], ['seasons 4-5', 3, 5]]) {
  const P = Object.entries(by).filter(([, x]) => x.a && x.b).map(([s, x]) => { const [p, q] = ['a', 'b'].map((h) => cells(x[h].slice(a, b))), c = Object.fromEntries(Object.keys(p).map((k) => [k, (p[k] + q[k]) / 2])); return { s, ...c, off: (c.NC - c.CC + c.NN - c.CN) / 2, def: (c.CN - c.CC + c.NN - c.NC) / 2 }; });
  const m = (k) => mean(P.map((x) => x[k]));
  console.log(`${kind}, ${name}, ${P.length} pairs: new's offense scores ${f(m('off'))} ± ${se(P.map((x) => x.off)).toFixed(1)} (${P.map((x) => `${x.s} ${f(x.off)}`).join(', ')}); new's defense allows ${f(m('def'))} ± ${se(P.map((x) => x.def)).toFixed(1)} (${P.map((x) => `${x.s} ${f(x.def)}`).join(', ')}) | new on classic ${m('NC').toFixed(1)}, classic on new ${m('CN').toFixed(1)}, new on new ${m('NN').toFixed(1)}, classic on classic ${m('CC').toFixed(1)}`);
}
