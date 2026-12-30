import { defineConfig } from 'vite';
import { gzInline } from '../tools/gz_inline.mjs';
import { buildStamp } from '../tools/build_stamp.mjs';
import { ENGINE_3D, THREE_URL_FREE } from '../vite.config';

// dev/office.html as one script and one stylesheet, to try on a phone with no server (never part of the app):
//   npx vite build -c dev/office.vite.ts   →  dist/dev_office/
const none = (path: string): string => decodeURIComponent(new URL(path, import.meta.url).pathname);
export default defineConfig({
  root: 'dev',
  base: './',
  plugins: [gzInline(), THREE_URL_FREE],
  resolve: {
    alias: [
      ENGINE_3D,
      { find: /^\.\/sim_worker_url$/, replacement: none('../src/client/league/sim_worker_url.none.ts') },
      { find: /^\.\/scan_worker_url$/, replacement: none('../src/client/insight/scan_worker_url.none.ts') },
      { find: /^\.\/lab_worker_url$/, replacement: none('../src/client/lab/lab_worker_url.none.ts') },
      { find: /^\.\/nfldata_worker_url$/, replacement: none('../src/client/nfldata/nfldata_worker_url.none.ts') },
    ],
  },
  assetsInclude: ['**/*.bin'],
  define: { __BUILD_STAMP__: JSON.stringify(buildStamp()) },
  build: {
    outDir: '../dist/dev_office', emptyOutDir: true, assetsInlineLimit: Number.MAX_SAFE_INTEGER, modulePreload: { polyfill: false },
    rollupOptions: { input: 'dev/office.html', output: { inlineDynamicImports: true } },
  },
});
