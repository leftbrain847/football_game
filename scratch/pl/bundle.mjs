/** Bundles climb.ts with the repo it is run in, nothing patched (the half-and-half arms, mix_*, need NM's own bundler): node scratch/pl/bundle.mjs <out file>. */
import { createRequire } from 'node:module';
const root = process.cwd(), { build } = createRequire(`${root}/package.json`)('esbuild');
await build({ entryPoints: ['scratch/pl/climb.ts'], bundle: true, platform: 'node', format: 'esm', outfile: process.argv[2], logLevel: 'warning', alias: { '3d_engine': `${root}/vendor/3d_engine` } });
