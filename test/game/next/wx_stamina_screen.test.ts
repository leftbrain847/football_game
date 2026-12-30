/** Stamina on the real game screen, run headless (test/game/tap_screen_harness.ts): the next snap carries the tired men. */
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { config, hooks, key, lineUp, rec, stop, wait } from '../tap_screen_harness';
import { DEFAULT_GAME_CONFIG, type GameConfig } from '../../../engine/src';
import { SKIES, type Sky } from '../../../engine/src/config/next/wx_weather';
import { deepMerge } from '../../../engine/src/math/merge';
import { NEXT_STORE } from '../../../src/client/game/next/panel';
import { NEXT_FEATURES } from '../../../src/game/next';
import { startJob } from '../../../src/league';
import { standardGames, type ParityGame } from '../../league/stepper_fixtures';

/** The league fixture, built once: it takes a while cold. */
let fixture: ParityGame;
beforeAll(() => { fixture = standardGames().find((x) => x.name === 'standard 1')!; }, 180_000);

/** Every game under one sky, and work so dear (with no rest) that one run tires the men who did it. */
const hard = (sky: Sky): GameConfig => deepMerge(DEFAULT_GAME_CONFIG, {
  next: { wx: {
    weather: { odds: Object.fromEntries(SKIES.map((s) => [s, s === sky ? 1 : 0])), minStrength: 1 },
    stamina: { work: { costPerYd: 0.03 }, rest: { huddle: 0, hurry: 0, bench: 0, change: 0, timeout: 0, quarter: 0, half: 0 } },
  } },
});
const store = (v: unknown) => localStorage.setItem(NEXT_STORE.key, JSON.stringify(v));
const tired = () => (config() as unknown as GameConfig).next.wx.stamina.tired;

/** A run snapped and played to its whistle, then the next run called and lined up. */
async function oneRunThenLineUp(sky: Sky, opts: Record<string, unknown> = {}): Promise<Record<string, number>> {
  await lineUp(390, 844, 'run', { base: hard(sky), ...opts });
  expect(tired()).toEqual({});
  key(' ');
  for (let i = 0; i < 40 && hooks.play().phase !== 'resolved'; i++) await wait(500);
  expect(hooks.play().phase).toBe('resolved');
  // The result holds, the next picker comes up, and the same run is called again.
  for (let i = 0; i < 40 && hooks.play().phase !== 'presnap'; i++) await wait(500);
  await wait(3000);
  key('r');
  key('1');
  await wait(3000);
  expect(hooks.play().phase).toBe('presnap');
  expect(hooks.play().call.type).toBe('run');
  const out = { ...tired() };
  stop();
  return out;
}
const most = (t: Record<string, number>) => Math.max(0, ...Object.values(t));

beforeEach(() => {
  (window as unknown as { localStorage: Storage }).localStorage = localStorage;
  rec.hints.length = 0;
});

describe('stamina on the game screen', () => {
  it('carries the men the last snap tired into the next one, more of it on a hot day', async () => {
    store({ on: true, off: [] });
    const clear = await oneRunThenLineUp('clear');
    expect(most(clear)).toBeGreaterThan(DEFAULT_GAME_CONFIG.next.wx.stamina.effects.from);
    // The sky's layer is on the snap whose work is settled: heat makes the same run cost more.
    const hot = await oneRunThenLineUp('heat');
    expect(most(hot)).toBeGreaterThan(most(clear));
  }, 60_000);
  it('is on the league snaps you play (the game\'s conditions)', async () => {
    // Only this feature: with the others on the one run can be over too soon to tire anyone.
    store({ on: true, off: NEXT_FEATURES.map((f) => f.id).filter((id) => id !== 'wx') });
    // A league game takes its rules from the league, so the dear work goes in there.
    const run = startJob({ ...fixture.ctx, game: deepMerge(fixture.ctx.game, { engine: { next: hard('clear').next } }) }, fixture.job);
    expect(most(await oneRunThenLineUp('clear', { run }))).toBeGreaterThan(DEFAULT_GAME_CONFIG.next.wx.stamina.effects.from);
  }, 90_000);
  it('is off with Next gameplay switched off, and with Conditions turned off', async () => {
    for (const v of [{ on: false, off: [] }, { on: true, off: ['wx'] }]) {
      store(v);
      expect(await oneRunThenLineUp('clear')).toEqual({});
    }
  }, 60_000);
  it('never reaches a game scored at a shared level', async () => {
    store({ on: true, off: [] });
    expect(await oneRunThenLineUp('clear', { sharedScore: 'the Daily Drive' })).toEqual({});
  }, 60_000);
});
