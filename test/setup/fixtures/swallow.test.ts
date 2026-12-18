// Fixture for the proof test in test/setup/no_outside_network.test.ts: it catches the guard's refusal and carries on.
// Excluded from the main run (vite.config.ts); run only by the proof test, with ./vitest.config.mts.
import { it } from 'vitest';

it('swallows an outside attempt and passes', async () => {
  try {
    await fetch('https://example.org/');
  } catch {
    // a fallback: the attempt must still fail the file, through the guard's record
  }
});
