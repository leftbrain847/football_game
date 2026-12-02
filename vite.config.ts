import { defineConfig } from 'vite';
import config from './app.config.json';

// Friends build: served at /<id>/ on the shared hostname. Play build: bundled into the app, relative paths.
const play = process.env.VITE_TARGET === 'play';

// The vendored 3D engine (vendor/3d_engine, a generated copy of leftbrain847/3D_engine) is imported as `3d_engine/...`;
// src/client/game/3d_engine.d.ts types the parts the game uses.
export const ENGINE_3D = { find: /^3d_engine\//, replacement: decodeURIComponent(new URL('./vendor/3d_engine/', import.meta.url).pathname) };

export default defineConfig({
  resolve: { alias: [ENGINE_3D] },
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
