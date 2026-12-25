import { expect, it } from 'vitest';
import { hooks, key, lineUp, rec, wait } from './tap_screen_harness';

/** From your third carry on nothing replaced the line's hint, so "tap to pitch it" stayed across the top for the whole run. */
it('once the moves hint has had its carries, a run starts with the hint line clear', async () => {
  // (After the harness has put its stand-ins in place.)
  const { DEFAULT_GAME_SCREEN } = await import('../../src/client/game/screen');
  const config = { ...DEFAULT_GAME_SCREEN, realPlayers: false, moves: { ...DEFAULT_GAME_SCREEN.moves, hintCarries: 0 } };
  await lineUp(390, 844, 'run', { config });
  key(' ');
  await wait(100);
  expect(rec.hints.at(-1)).toMatch(/tap to pitch/);
  for (let i = 0; i < 60 && !hooks.play().yac; i++) await wait(50);
  await wait(60);
  expect(hooks.play().phase).toBe('live');
  expect(rec.hints.at(-1)).toBe('');
});
