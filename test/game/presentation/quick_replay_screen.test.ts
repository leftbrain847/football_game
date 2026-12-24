/** The quick replay on the game screen, run headless (../tap_screen_harness.ts): off it changes nothing; on it holds the result, and every way on skips it. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { hooks, key, lineUp, places, press, rec, stop, wait } from '../tap_screen_harness';
import { DEFAULT_QUICK_REPLAY } from '../../../src/game/presentation/quick_replay';
import type { GameState } from '../../../src/game';
import type { PlayState } from '../../../engine/src';

type H = { play: () => PlayState; game: () => GameState; stage: () => { kind: string } };
const h = () => hooks as unknown as H;
const kept = { ...DEFAULT_QUICK_REPLAY };
const button = () => (rec.controls as { textContent?: string }[]).map((c) => c?.textContent ?? '');

/** A run to its whistle with the presentation on or off (every snap earns a replay here). */
async function whistled(on: boolean, opts: Record<string, unknown> = { clocked: true }): Promise<void> {
  localStorage.setItem('football-game.next-gameplay.v1', JSON.stringify({ on, off: [] }));
  rec.steps.length = 0;
  await lineUp(390, 844, 'run', opts);
  key(' ');
  for (let i = 0; i < 400 && h().play().phase !== 'resolved'; i++) await wait(50);
  expect(h().play().phase).toBe('resolved');
}

beforeEach(() => {
  // The harness's window has no storage of its own.
  (window as unknown as { localStorage: Storage }).localStorage = localStorage;
  Object.assign(DEFAULT_QUICK_REPLAY, { runYds: -99, passYds: -99, gapSnaps: 0 });
});
afterEach(() => { Object.assign(DEFAULT_QUICK_REPLAY, kept); });

describe('the quick replay on the screen', () => {
  it('off: the result goes on by itself as ever; the snap is the same snap with it on', async () => {
    await whistled(false);
    const off = JSON.stringify(rec.steps);
    await wait(4200);
    expect(h().stage().kind).not.toBe('result');
    stop();
    await whistled(true);
    expect(JSON.stringify(rec.steps)).toBe(off);
  });
  it('on: the replay comes up with its skip, steps no engine, and the game goes on after it', async () => {
    await whistled(true);
    await wait(kept.afterWhistleMs + kept.coverMs + 200);
    expect(button()).toContain('Skip replay ▸');
    const steps = rec.steps.length, before = JSON.stringify(h().game());
    // The picture is the replay's: its camera is far below the game's.
    const cam = rec.camera as { position: { y: number } };
    expect(cam.position.y).toBeLessThan(12);
    await wait(1000);
    expect(h().stage().kind).toBe('result');
    expect(rec.steps.length - steps).toBeLessThan(80);
    expect(JSON.stringify(h().game())).toBe(before);
    await wait(kept.maxMs + 2000);
    expect(h().stage().kind).toBe('call');
    expect(cam.position.y).toBeGreaterThan(12);
  });
  it('a tap on the field skips it at once', async () => {
    await whistled(true);
    await wait(kept.afterWhistleMs + kept.coverMs + 400);
    press({ x: 195, y: 300 }).up();
    await wait(40);
    expect(h().stage().kind).toBe('call');
  });
  it('the hurry-up never waits for it: up twice on the d-pad goes on at once, before or during', async () => {
    for (const into of [400, kept.afterWhistleMs + kept.coverMs + 400]) {
      await whistled(true);
      await wait(into);
      const p = places().moves;
      for (let i = 0; i < 2; i++) { press({ x: p.x, y: p.y - 42 }).up(); await wait(120); }
      expect(['presnap', 'call']).toContain(h().stage().kind);
      expect(h().game().hurry).toBe(true);
      stop();
    }
  });
  it('one feature off in the settings: none', async () => {
    localStorage.setItem('football-game.next-gameplay.v1', JSON.stringify({ on: true, off: ['pt'] }));
    await lineUp(390, 844, 'run', { clocked: true });
    key(' ');
    for (let i = 0; i < 400 && h().play().phase !== 'resolved'; i++) await wait(50);
    await wait(4200);
    expect(h().stage().kind).not.toBe('result');
  });
});
