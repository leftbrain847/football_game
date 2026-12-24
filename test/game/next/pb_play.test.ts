/** An option play through the real game screen, headless (test/game/tap_screen_harness.ts). */
import { describe, expect, it, vi } from 'vitest';
import type { PlayState } from '../../../engine/src';
import { OPTION_CUE } from '../../../src/game/next/pb_screen';
import { hooks, key, rec, start } from '../tap_screen_harness';

const game = () => hooks as unknown as { play: () => PlayState };

/** Call the eighth run card: the first added one (there are seven standard runs). */
async function lined(on = true): Promise<void> {
  // The harness's window has no storage of its own: give it one, with New plays on or nothing saved.
  const saved = on ? JSON.stringify({ on: true, off: [] }) : null;
  Object.assign(window, { localStorage: { getItem: (k: string) => (k === 'football-game.next-gameplay.v1' ? saved : null), setItem: () => {}, removeItem: () => {} } });
  await start({});
  key('r');
  key('8');
  await vi.advanceTimersByTimeAsync(1000);
}

describe('an option play on the screen', () => {
  it('called, hiked and left alone: the hint says what to read, the back gets it, and he is yours to steer', async () => {
    await lined();
    expect(game().play().call).toMatchObject({ type: 'pass', option: { kind: 'read' } });
    expect(rec.hints.some((h) => h.includes('watch '))).toBe(true);
    key(' ');
    await vi.advanceTimersByTimeAsync(300);
    expect(rec.hints).toContain(OPTION_CUE.hints.liveRead);
    for (let i = 0; i < 80 && !game().play().yac; i++) await vi.advanceTimersByTimeAsync(50);
    expect(game().play().call.type).toBe('run');
    expect(game().play().yac?.carrierId).toBe('o5');
  }, 60000);

  it('with the feature off the play is not on offer', async () => {
    await lined(false);
    // Key 8 is past the seven standard runs: nothing is called, and key 7 still is the draw.
    expect(game().play().playId).toBeNull();
    key('7');
    expect(game().play().playId).toBe('draw');
  }, 60000);
});
