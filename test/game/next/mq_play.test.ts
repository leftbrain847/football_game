/** The quarterback's runs through the real game screen, headless (test/game/tap_screen_harness.ts). */
import { describe, expect, it, vi } from 'vitest';
import type { PlayState } from '../../../engine/src';
import { hooks, key, start } from '../tap_screen_harness';

const play = (): PlayState => (hooks as unknown as { play: () => PlayState }).play();

/** Only Running quarterback on (or nothing saved), then the run card at key `k`. */
async function call(k: string, on = true, opts: Record<string, unknown> = {}): Promise<void> {
  const off = ['tk', 'bc', 'qb', 'ct', 'ru', 'ol', 'cv', 'mn', 'du', 'pb', 'ps', 'ad', 'ao', 'ki', 'bl', 'pu', 'rf', 'st', 'bz', 'fx', 'rd', 'wx'];
  const saved = on ? JSON.stringify({ on: true, off }) : null;
  Object.assign(window, { localStorage: { getItem: (n: string) => (n === 'football-game.next-gameplay.v1' ? saved : null), setItem: () => {}, removeItem: () => {} } });
  await start(opts);
  key('r');
  key(k);
  await vi.advanceTimersByTimeAsync(1000);
}

describe("the quarterback's runs on the screen", () => {
  it('called and hiked, he keeps it', async () => {
    await call('8');
    expect(play().playId).toBe('qbDraw');
    key(' ');
    for (let i = 0; i < 80 && !play().yac; i++) await vi.advanceTimersByTimeAsync(50);
    expect(play().disks.find((d) => d.id === play().yac?.carrierId)?.role).toBe('QB');
  }, 60000);

  it('a game under league rules never offers them', async () => {
    await call('8', true, { leagueRules: true });
    expect(play().playId).toBeNull();
  }, 60000);

  it('with the feature off they are not on offer', async () => {
    await call('8', false);
    expect(play().playId).toBeNull();
    key('7');
    expect(play().playId).toBe('draw');
  }, 60000);
});
