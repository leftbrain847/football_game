/**
 * Bundles climb.ts against the repo it is run in: node scratch/nm/bundle.mjs <out file>. For the mixed leagues it also
 * changes two lines of the copy in the bundle (never the repo): a staff learns by the new system only when its team is
 * in `globalThis.nmNew`, and every game keeps each team's own film, two classic teams' too. Without mixed leagues
 * (`nmNew` null) both lines do what they did.
 */
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
const root = process.cwd(), { build } = createRequire(`${root}/package.json`)('esbuild');
const swap = (text, pairs, file) => pairs.reduce((t, [a, b]) => { if (t.split(a).length !== 2) throw new Error(`${file}: expected once: ${a}`); return t.replace(a, () => b); }, text);
const BY = '(!globalThis.nmNew || globalThis.nmNew.has(me) ? c.learning : undefined)';
const PATCH = {
  'src/league/season.ts': [['withLearning(c.staffs[me]!, c.learning)', `withLearning(c.staffs[me]!, ${BY})`], ['r.defense, c.learning)', `r.defense, ${BY})`]],
  'src/league/match.ts': [['o.staffs?.some((x) => ownFilmOn(x.staff)) ?', 'o.staffs?.some((x) => globalThis.nmNew || ownFilmOn(x.staff)) ?']],
};
await build({
  entryPoints: ['scratch/nm/climb.ts'], bundle: true, platform: 'node', format: 'esm', outfile: process.argv[2], logLevel: 'warning', alias: { '3d_engine': `${root}/vendor/3d_engine` },
  plugins: [{ name: 'mix', setup(b) { b.onLoad({ filter: /src\/league\/(season|match)\.ts$/ }, (a) => { const f = a.path.slice(resolve(root).length + 1); return { contents: PATCH[f] ? swap(readFileSync(a.path, 'utf8'), PATCH[f], f) : readFileSync(a.path, 'utf8'), loader: 'ts' }; }); } }],
});
