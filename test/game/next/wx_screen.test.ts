/** Conditions on the real game screen, run headless (test/game/tap_screen_harness.ts): which snaps get weather. */
import { beforeEach, describe, expect, it } from 'vitest';
import { config, lineUp, rec, start } from '../tap_screen_harness';
import { DEFAULT_GAME_CONFIG } from '../../../engine/src';
import { DEFAULT_TUTORIAL } from '../../../src/game';
import { skyFor } from '../../../src/game/next/wx_weather';
import { NEXT_STORE } from '../../../src/client/game/next/panel';

/** The first game seed with real wind and rain (the words then name both sky and wind only for a windy one). */
const seedOf = (sky: string): number => Array.from({ length: 500 }, (_, i) => i + 1).find((s) => skyFor(true, s, DEFAULT_GAME_CONFIG).sky === sky)!;
const RAIN = seedOf('rain');
const store = (v: unknown) => localStorage.setItem(NEXT_STORE.key, JSON.stringify(v));
const weather = () => (config() as unknown as typeof DEFAULT_GAME_CONFIG).next.wx;

beforeEach(() => {
  (window as unknown as { localStorage: Storage }).localStorage = localStorage;
  rec.hints.length = 0;
});

describe('weather on the game screen', () => {
  it('is on your snap, and said over the picker, with Next gameplay on', async () => {
    store({ on: true, off: [] });
    await lineUp(390, 844, 'pass', { seed: RAIN });
    expect(weather().enabled).toBe(true);
    expect(weather().weather.sky).toBe('rain');
    expect(rec.hints.some((h) => h.startsWith('Rain'))).toBe(true);
  });
  it('is off with Next gameplay switched off, and with Conditions turned off', async () => {
    for (const v of [{ on: false, off: [] }, { on: true, off: ['wx'] }]) {
      store(v);
      await lineUp(390, 844, 'pass', { seed: RAIN });
      expect(weather().enabled).toBe(false);
      expect(weather().weather.sky).toBe('clear');
    }
    expect(rec.hints.some((h) => h.startsWith('Rain'))).toBe(false);
  });
  it('never reaches a game scored at a shared level', async () => {
    store({ on: true, off: [] });
    await lineUp(390, 844, 'pass', { seed: RAIN, sharedScore: 'the Daily Drive' });
    expect(weather().enabled).toBe(false);
    expect(weather().weather.sky).toBe('clear');
  });
  it('never reaches a lesson', async () => {
    store({ on: true, off: [] });
    await start({ seed: RAIN, tutorial: { config: DEFAULT_TUTORIAL, onDone: () => {} } });
    expect(weather().weather.sky).toBe('clear');
    expect(rec.hints.some((h) => h.startsWith('Rain'))).toBe(false);
  });
});
