// Config for the swallow fixture only: runs it with the guard, so the proof test can check that a swallowed refusal fails.
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    root: new URL('.', import.meta.url).pathname,
    include: ['*.test.ts'],
    setupFiles: [new URL('../no_outside_network.ts', import.meta.url).pathname],
  },
});
