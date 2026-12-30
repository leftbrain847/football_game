import { defineConfig } from 'vitest/config';
import { ENGINE_3D } from './vite.config';
import { fastTestModules } from './tools/test_shards/fast_modules';

// The tuning batch: slow, run by hand with `npm run tune`, kept out of `npm test`. The realism harness reaches the
// franchise code, which imports the vendored 3D engine's face spec, so the alias comes along.
export default defineConfig({ plugins: [fastTestModules()], resolve: { alias: [ENGINE_3D] }, test: { include: ['engine/tune/**/*.tune.ts', 'test/realism/**/*.tune.ts'], testTimeout: 600_000, silent: false, setupFiles: ['test/setup/no_outside_network.ts'] } });
