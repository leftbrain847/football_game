/** New plays on their ball through the real game screen, headless (test/game/tap_screen_harness.ts). */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PlayState } from '../../../engine/src';
import { DEFAULT_NEXT_PB } from '../../../engine/src/config/next/pb';
import { hooks, key, rec, start, stop } from '../tap_screen_harness';

const settings = vi.hoisted(() => ({ on: true, off: [] as string[] }));
// The screen's settings are this object, so a test can switch them off mid-snap as the gear sheet does.
vi.mock('../../../src/client/game/next/panel', async (original) => ({ ...(await original<object>()), loadNext: () => settings }));

const game = () => hooks as unknown as { play: () => PlayState; theirBall: () => void; holdSnap: () => void; stage: () => { kind: string; step?: string } };
const added = (id: string | null) => DEFAULT_NEXT_PB.entries.some((e) => e.id === id);

/** Their ball, first and ten, the defense picker up. */
async function theirs(seed: number, opts: Record<string, unknown> = {}): Promise<void> {
  await start({ seed, ...opts });
  game().theirBall();
  await vi.advanceTimersByTimeAsync(1500);
}
async function lined(): Promise<string | null> {
  key('1');
  game().holdSnap();
  await vi.advanceTimersByTimeAsync(300);
  return game().play().playId;
}

afterEach(() => { stop(); Object.assign(settings, { on: true, off: [] }); });

describe('new plays on their ball, on the screen', () => {
  it('some of their calls are new plays with the feature on, none with it off, and no hint names the read', async () => {
    const seeds = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], seen: Record<string, (string | null)[]> = { on: [], off: [] };
    for (const mode of ['on', 'off']) for (const seed of seeds) {
      settings.on = mode === 'on';
      await theirs(seed);
      seen[mode]!.push(await lined());
      expect(rec.hints.some((h) => /READ|crashes|safeties|HIKE/.test(h))).toBe(false);
      stop();
    }
    expect(seen['on']!.filter(added).length).toBeGreaterThan(0);
    expect(seen['on']!.filter(added).length).toBeLessThan(8);
    expect(seen['off']!.some(added)).toBe(false);
  }, 120000);

  it('switched off while you pick a defense: the play they called is still a play', async () => {
    let tried = 0;
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) {
      settings.on = true;
      await theirs(seed);
      settings.on = false;
      const id = await lined();
      expect(id, `seed ${seed}`).not.toBeNull();
      if (added(id)) tried++;
      stop();
    }
    expect(tried).toBeGreaterThan(0);
  }, 120000);
});
