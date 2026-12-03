import { defineConfig } from 'vitest/config';

// The tuning batch: slow, run by hand with `npm run tune`, kept out of `npm test`.
export default defineConfig({ test: { include: ['engine/tune/**/*.tune.ts', 'test/realism/**/*.tune.ts'], testTimeout: 600_000, silent: false } });
