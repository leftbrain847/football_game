/** The game screen hands Smarter defense your difficulty (test/game/tap_screen_harness.ts: `runGame` for real, headless), in a quick game and in a season game. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { key, start, stop, wait } from '../tap_screen_harness';
import { DIFFICULTY_STORE } from '../../../src/client/difficulty';
import { DEFAULT_GAME_SCREEN } from '../../../src/client/game/screen';
import { readsOf, type DifficultySettings } from '../../../src/game/difficulty';
import { AdMemory } from '../../../src/game/next/ad_plan';
import { startJob } from '../../../src/league';
import { standardGames } from '../../league/stepper_fixtures';

const MINE: DifficultySettings = { run: 'rookie', pass: 'hallOfFame' };

describe('your levels reach the defense that reads you', () => {
  afterEach(() => { stop(); vi.restoreAllMocks(); localStorage.removeItem(DIFFICULTY_STORE.key); });
  const levels = async (opts: Record<string, unknown>): Promise<unknown[]> => {
    (window as unknown as { localStorage: Storage }).localStorage = localStorage;
    localStorage.setItem(DIFFICULTY_STORE.key, JSON.stringify(MINE));
    const up = vi.spyOn(AdMemory.prototype, 'lineUp');
    await start({ config: { ...DEFAULT_GAME_SCREEN, realPlayers: false }, ...opts });
    await wait(2500);
    key('1');
    await wait(300);
    return up.mock.calls.map((c) => c[5]);
  };
  it('in a quick game', async () => {
    const got = await levels({ clocked: true });
    expect(got.length).toBeGreaterThan(0);
    for (const l of got) expect(l).toEqual(readsOf(MINE));
  }, 60_000);
  it('in a season game', async () => {
    const g = standardGames().find((x) => x.name === 'standard full length')!;
    let got: unknown[] = [];
    for (const seat of [0, 1]) { got = [...got, ...await levels({ run: startJob(g.ctx, g.job), seat })]; stop(); }
    expect(got.length).toBeGreaterThan(0);
    for (const l of got) expect(l).toEqual(readsOf(MINE));
  }, 60_000);
});
