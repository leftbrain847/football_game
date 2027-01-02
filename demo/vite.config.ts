import { defineConfig } from 'vite';
import config from '../app.config.json';
import { ENGINE_3D, THREE_URL_FREE } from '../vite.config';
import { buildStamp } from '../tools/build_stamp.mjs';
import { thirdPartyNotices } from '../licences/notices.mjs';
import { gzInline } from '../tools/gz_inline.mjs';

// The sprint demo: the whole app in one page that runs with no server (a Claude artifact, or the public sprint
// site). One JS chunk and one stylesheet, which demo/inline.mjs folds into a single file. Solo apps build their
// offline Play client; invite apps run the platform's real room in the page (src/client/demo.ts).
export default defineConfig({
  root: 'demo',
  base: './',
  mode: 'demo',
  plugins: [gzInline(), THREE_URL_FREE, thirdPartyNotices({ target: 'demo' })],
  // One page, no files beside it: no Explore scan, rules lab or Roster Grader worker files (they
  // run on the page). The League sim's worker is carried inside the page (sim_worker_url.inline.ts).
  resolve: {
    alias: [
      ENGINE_3D,
      { find: /^\.\/sim_worker_url$/, replacement: decodeURIComponent(new URL('../src/client/league/sim_worker_url.inline.ts', import.meta.url).pathname) },
      { find: /^\.\/learned_worker_url$/, replacement: decodeURIComponent(new URL('../src/client/game/learned_worker_url.inline.ts', import.meta.url).pathname) },
      { find: /^\.\/scan_worker_url$/, replacement: decodeURIComponent(new URL('../src/client/insight/scan_worker_url.none.ts', import.meta.url).pathname) },
      { find: /^\.\/lab_worker_url$/, replacement: decodeURIComponent(new URL('../src/client/lab/lab_worker_url.none.ts', import.meta.url).pathname) },
      { find: /^\.\/nfldata_worker_url$/, replacement: decodeURIComponent(new URL('../src/client/nfldata/nfldata_worker_url.none.ts', import.meta.url).pathname) },
    ],
  },
  // The player body and motion binaries are assets (as in vite.config.ts), inlined into the page like everything else.
  assetsInclude: ['**/*.bin'],
  // The workers, as in vite.config.ts, each in one piece: the learned drills' worker loads its trained minds with
  // import(), and a file beside the page would never arrive.
  worker: { format: 'es', rollupOptions: { output: { inlineDynamicImports: true } } },
  // Which commit this page was built from (src/client/build_stamp.ts shows it).
  define: { __BUILD_STAMP__: JSON.stringify(buildStamp()), ...(config.mode === 'solo' ? { 'import.meta.env.VITE_TARGET': JSON.stringify('play') } : {}) },
  build: {
    outDir: '../dist/demo',
    emptyOutDir: true,
    assetsInlineLimit: Number.MAX_SAFE_INTEGER,   // images and fonts go inside the page: it must stand alone
    modulePreload: { polyfill: false },
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
});
