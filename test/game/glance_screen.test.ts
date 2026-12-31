/** A lesson's card holds the play until it is tapped away (src/game/glance.ts), after a miss too, on offense and defense. */
import { expect, it, vi } from 'vitest';
import { hooks, press, rec, start, wait } from './tap_screen_harness';
import type { PlayerInput } from '../../engine/src';
import { DEFAULT_TUTORIAL, NEXT_DRILLS } from '../../src/game';

vi.mock('../../src/client/game/thumbs', () => ({ twoThumbsSvg: () => null }));
const drawn = vi.hoisted(() => ({ lit: [] as boolean[] }));
vi.mock('../../src/client/game/glance', () => ({ glanceSvg: (_card: unknown, _side: unknown, lit: boolean) => { drawn.lit.push(lit); return null; } }));

it.each(['stumble', 'hit', 'read'] as const)('%s: missed by a thumb, the lit card holds the next try, with no paragraph over the field', async (id) => {
  drawn.lit.length = 0;
  const lesson = [...DEFAULT_TUTORIAL.lessons, ...NEXT_DRILLS.map((d) => d.lesson)].find((l) => l.id === id)!;
  await start({ seed: 7, tutorial: { config: { ...DEFAULT_TUTORIAL, lessons: [lesson] }, players: () => [], onFinish: () => {}, onDone: () => {} } });
  // Until a thumb touches the screen there is no card: a mouse and keys keep the line of words.
  expect(drawn.lit).toEqual([]);
  press({ x: 200, y: 300 }).up();
  for (let i = 0; i < 80 && drawn.lit.length === 0; i++) {
    if (hooks.play().phase === 'presnap') press({ x: 310, y: 697 }).up();
    await wait(500);
  }
  expect(drawn.lit).toEqual([true]);
  rec.hints.length = 0;
  rec.sent.length = 0;
  await wait(8000);
  expect(hooks.play().phase).toBe('presnap');
  expect(rec.sent.filter((i) => (i as PlayerInput).type === 'snap')).toEqual([]);
  expect(rec.hints.filter(Boolean)).toEqual([]);
  expect(drawn.lit).toEqual([true]);
}, 90_000);
