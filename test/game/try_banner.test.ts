/** A try's snap is told as a try on the game screen, not as "No gain" (PD playtest, 2026-12-23). A quick game watched to its first tries, headless. */
import { expect, it } from 'vitest';
import type { GameState } from '../../src/game';
import { hooks, rec, start, wait } from './tap_screen_harness';

it('the banner after a try says so, good or bad by whose it was', async () => {
  await start({ seed: 5, clocked: true });
  const h = hooks as unknown as { game: () => GameState; stage: () => { kind: string }; watch: () => void };
  h.watch();
  const tries: { offense: number; headline: string; banner: [string, string, string] }[] = [];
  let seen = 0;
  for (let i = 0; i < 9000 && tries.length < 2 && h.stage().kind !== 'final'; i++) {
    await wait(100);
    const log = h.game().log;
    if (log.length === seen) continue;
    seen = log.length;
    const last = log[seen - 1]!;
    if (last.headline.startsWith('Try')) tries.push({ offense: last.offense, headline: last.headline, banner: rec.banners.at(-1)! });
  }
  expect(tries.length).toBeGreaterThan(0);
  for (const t of tries) {
    expect(t.banner[0]).toContain(t.headline);
    expect(t.banner[2]).toBe(t.headline.startsWith('Try good') === (t.offense === 0) ? 'good' : 'bad');
  }
}, 60_000);
