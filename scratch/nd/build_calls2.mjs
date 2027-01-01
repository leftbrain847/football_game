// half.ts, with each staff's settings its own (`__for`): the experiment's only change to the game.
import { build } from 'esbuild'; import { readFileSync } from 'node:fs';
await build({ entryPoints: ['scratch/nd/half_calls2.ts'], bundle: true, platform: 'node', format: 'esm', outfile: process.argv[2], logLevel: 'warning', alias: { '3d_engine': './vendor/3d_engine' }, plugins: [{ name: 'half', setup(b) { b.onLoad({ filter: /src\/league\/season\.ts$/ }, (a) => {
  let s = readFileSync(a.path, 'utf8'); const t = s.replace('withLearning(c.staffs[me]!, c.learning)', 'withLearning(c.staffs[me]!, globalThis.__for(me, c.learning))').replace('r.defense, c.learning)', 'r.defense, globalThis.__for(me, c.learning))');
  if (t.split('__for').length !== 3) throw new Error('season.ts changed'); return { contents: t, loader: 'ts' }; }); } }] });
