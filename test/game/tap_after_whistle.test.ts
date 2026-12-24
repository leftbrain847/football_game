/** A tap on the field after the whistle goes on, and only that: its click never reaches what comes up under the finger. */
import { expect, it } from 'vitest';
import type { GameState } from '../../src/game';
import type { PlayState } from '../../engine/src';
import { hooks, key, lineUp, press, rec, wait } from './tap_screen_harness';

type H = { play: () => PlayState; game: () => GameState; stage: () => { kind: string } };
const h = () => hooks as unknown as H;
/** The click a tap ends in, as the browser sends it to the pad first (capture): did it get through? */
function click(detail = 1): boolean {
  let through = true;
  const e = { target: null, detail, stopPropagation: () => { through = false; }, preventDefault: () => {} };
  for (const f of (rec.pad as { listeners: Map<string, ((e: unknown) => void)[]> }).listeners.get('click') ?? []) f(e);
  return through;
}

it('the tap that goes on is spent; the next tap is not', async () => {
  await lineUp(390, 844, 'run', { clocked: true });
  key(' ');
  for (let i = 0; i < 400 && h().play().phase !== 'resolved'; i++) await wait(50);
  // Too soon: the press does nothing, and nothing is held back.
  press({ x: 195, y: 300 }).up();
  expect([h().stage().kind, click()]).toEqual(['result', true]);
  await wait(1200);
  press({ x: 195, y: 300 }).up();
  expect(h().stage().kind).toBe('call');
  expect(click()).toBe(false);
  expect(click()).toBe(true);
  press({ x: 195, y: 300 }).up();
  expect(click()).toBe(true);
});

it('a drag that went on ends in no click: the next key press on a button is still its own', async () => {
  await lineUp(390, 844, 'run', { clocked: true });
  key(' ');
  for (let i = 0; i < 400 && h().play().phase !== 'resolved'; i++) await wait(50);
  await wait(1200);
  press({ x: 195, y: 300 }).up(195, 500);
  expect(click(0)).toBe(true);
});
