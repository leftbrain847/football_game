/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import { configDefaults } from 'vitest/config';
import config from './app.config.json';
import { buildStamp } from './tools/build_stamp.mjs';
import { thirdPartyNotices } from './licences/notices.mjs';
import { gzInline } from './tools/gz_inline.mjs';
import EvenRunners from './tools/test_shards/sequencer';
import { fastTestModules } from './tools/test_shards/fast_modules';

// Friends build: served at /<id>/ on the shared hostname. Play build: bundled into the app, relative paths.
const play = process.env.VITE_TARGET === 'play';

// The vendored 3D engine (vendor/3d_engine, a generated copy of leftbrain847/3D_engine) is imported as `3d_engine/...`;
// src/client/game/3d_engine.d.ts types the parts the game uses.
export const ENGINE_3D = { find: /^3d_engine\//, replacement: decodeURIComponent(new URL('./vendor/3d_engine/', import.meta.url).pathname) };

// three.js carries two URL-shaped strings that never reach the network: the XHTML namespace name it creates canvases
// with, and a forum link in a console warning. The Play bundle check refuses any URL-shaped text, so the build swaps
// them for the document's own namespace and plain words. Nothing else in three is touched.
const W3 = ['http', '://www.w3.org/1999/xhtml'].join('');
const FORUM = ['https', '://discourse.threejs.org/t/updates-to-lighting-in-three-js-r155/53733'].join('');
export const THREE_URL_FREE = {
  name: 'three-url-free',
  transform(code: string, id: string) {
    if (!id.includes('/node_modules/three/') || (!code.includes(W3) && !code.includes(FORUM))) return null;
    return { code: code.replaceAll(`'${W3}'`, 'document.documentElement.namespaceURI').replaceAll(FORUM, 'the three.js forum (lighting updates in r155)'), map: null };
  },
};

export default defineConfig({
  // Licence gate + THIRD_PARTY_NOTICES.txt from what the bundle really contains (licences/notices.mjs).
  plugins: [gzInline(), THREE_URL_FREE, thirdPartyNotices({ target: play ? 'play' : 'friends' }), fastTestModules()],
  resolve: { alias: [ENGINE_3D] },
  // Which commit this page was built from (src/client/build_stamp.ts shows it).
  define: { __BUILD_STAMP__: JSON.stringify(buildStamp()) },
  // Whole-game sims and league scans take seconds; 5 s timed out on busy runners. Fail on real hangs, not load.
  // reddit/ is its own Node app with node:test tests (`npm test` there).
  // sequencer: CI's runners share the files out by how long they take (tools/test_shards/); every file still runs once.
  // setupFiles: tests reach loopback only; any other host throws (test/setup/no_outside_network.ts).
  test: { testTimeout: 30_000, exclude: [...configDefaults.exclude, 'reddit/**', 'test/setup/fixtures/**'], setupFiles: ['test/setup/no_outside_network.ts'], sequence: { sequencer: EvenRunners } },
  // The player body's binaries (vendor/3d_engine/kits/football/assets/players/*.bin) are assets: src/client/faces/assets.ts
  // imports them with ?inline so the Play build needs no file request.
  assetsInclude: ['**/*.bin'],
  // League sim workers (src/client/league/sim.worker.ts) as ES modules, each its own file from the app's origin.
  worker: { format: 'es' },
  base: play ? './' : `/${config.id}/`,
  build: {
    outDir: play ? 'dist/play' : 'dist/friends',
    emptyOutDir: true,
    // The host's CSP forbids inline scripts and styles; keep every asset a separate file.
    assetsInlineLimit: 0,
    // Vite's preload polyfill calls fetch(); every target browser supports modulepreload natively.
    modulePreload: { polyfill: false },
  },
});
