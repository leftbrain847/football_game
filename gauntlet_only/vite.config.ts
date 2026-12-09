import { defineConfig } from 'vite';
import config from '../app.config.json';
import { ENGINE_3D, THREE_URL_FREE } from '../vite.config';
import { buildStamp } from '../tools/build_stamp.mjs';
import { thirdPartyNotices } from '../licences/notices.mjs';
import { gzInline } from '../tools/gz_inline.mjs';

// The Daily Gauntlet alone (the Reddit entry): the same build as demo/vite.config.ts, entry gauntlet_only/main.ts.
export default defineConfig({
  root: 'gauntlet_only',
  base: './',
  mode: 'demo',
  plugins: [gzInline(), THREE_URL_FREE, thirdPartyNotices({ target: 'demo' })],
  // One page, no files beside it: no League sim, Explore scan, rules lab or Roster Grader worker files (all run on the page).
  resolve: {
    alias: [
      ENGINE_3D,
      { find: /^\.\/sim_worker_url$/, replacement: decodeURIComponent(new URL('../src/client/league/sim_worker_url.none.ts', import.meta.url).pathname) },
      { find: /^\.\/scan_worker_url$/, replacement: decodeURIComponent(new URL('../src/client/insight/scan_worker_url.none.ts', import.meta.url).pathname) },
      { find: /^\.\/lab_worker_url$/, replacement: decodeURIComponent(new URL('../src/client/lab/lab_worker_url.none.ts', import.meta.url).pathname) },
      { find: /^\.\/nfldata_worker_url$/, replacement: decodeURIComponent(new URL('../src/client/nfldata/nfldata_worker_url.none.ts', import.meta.url).pathname) },
    ],
  },
  // The player body and motion binaries are assets (as in vite.config.ts), inlined into the page like everything else.
  assetsInclude: ['**/*.bin'],
  // Which commit this page was built from (src/client/build_stamp.ts shows it).
  define: { __BUILD_STAMP__: JSON.stringify(buildStamp()), ...(config.mode === 'solo' ? { 'import.meta.env.VITE_TARGET': JSON.stringify('play') } : {}) },
  build: {
    outDir: '../dist/gauntlet_only',
    emptyOutDir: true,
    assetsInlineLimit: Number.MAX_SAFE_INTEGER,   // images and fonts go inside the page: it must stand alone
    modulePreload: { polyfill: false },
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
});
