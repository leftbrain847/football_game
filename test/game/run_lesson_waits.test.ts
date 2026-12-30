/** The running lesson after a miss waits for HIKE on touch; it used to snap itself again and again (2026-12-30). */
import { expect, it, vi } from 'vitest';
import { hooks, key, press, rec, start, wait } from './tap_screen_harness';
import { DEFAULT_TUTORIAL } from '../../src/game';

vi.mock('../../src/client/game/thumbs', () => ({ twoThumbsSvg: () => null }));

/** Until the play on screen is in `phase`, half a second at a time. */
const until = async (phase: string) => {
  for (let i = 0; i < 60 && hooks.play().phase !== phase; i++) await wait(500);
  expect(hooks.play().phase).toBe(phase);
};

it('missed, the run again: lined up until you hike, every time', async () => {
  const run = DEFAULT_TUTORIAL.lessons.find((l) => l.thumbs)!;
  await start({ seed: DEFAULT_TUTORIAL.setup.seed, tutorial: { config: { ...DEFAULT_TUTORIAL, lessons: [run] }, players: () => [], onFinish: () => {}, onDone: () => {} } });
  // Nobody has touched the screen, so no two-thumbs card: it snaps at once, as it did. Then a thumb makes it touch.
  expect(hooks.play().phase).toBe('live');
  press({ x: 80, y: 640 }).up();
  // The first miss puts the card up; hiking from there and doing nothing is a miss each time.
  for (let miss = 0; miss < 3; miss++) {
    await until('presnap');
    rec.sent.length = 0;
    await wait(8000);
    expect(hooks.play().phase).toBe('presnap');
    expect(rec.sent).toEqual([]);
    key(' ');
    await until('live');
  }
}, 90_000);
