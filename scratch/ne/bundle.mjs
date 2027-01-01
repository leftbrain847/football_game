/** Bundles climb.ts (lane NM's, with lane NE's arms): node scratch/ne/bundle.mjs <out file>. Half-and-half leagues patch the bundle's copy of a few lines, never the repo. */
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
const root = process.cwd(), { build } = createRequire(`${root}/package.json`)('esbuild');
const swap = (text, pairs, file) => pairs.reduce((t, [a, b]) => { if (t.split(a).length !== 2) throw new Error(`${file}: expected once: ${a}`); return t.replace(a, () => b); }, text);
const BY = '(c.learning && globalThis.neOn && !globalThis.neOn.has(me) ? { ...c.learning, config: { ...c.learning.config, defenses: { enabled: false } } } : c.learning)';
const PATCH = {
  'src/league/season.ts': [['withLearning(c.staffs[me]!, c.learning)', `withLearning(c.staffs[me]!, ${BY})`]],
  'src/league/adapt/learn.ts': [['if (EVO.enabled && rd > 0) {', 'if (EVO.enabled && rd > 0 && (!globalThis.neOn || globalThis.neOn.has(t))) {']],
};
await build({
  entryPoints: [process.argv[3] ?? 'scratch/ne/climb.ts'], bundle: true, platform: 'node', format: 'esm', outfile: process.argv[2], logLevel: 'warning', alias: { '3d_engine': `${root}/vendor/3d_engine` },
  plugins: [{ name: 'mix', setup(b) { b.onLoad({ filter: /src\/league\/(season|adapt\/learn)\.ts$/ }, (a) => { const f = a.path.slice(resolve(root).length + 1); return { contents: PATCH[f] ? swap(readFileSync(a.path, 'utf8'), PATCH[f], f) : readFileSync(a.path, 'utf8'), loader: 'ts' }; }); } }],
});
