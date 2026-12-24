/** The quick replay on the game screen, run headless (../tap_screen_harness.ts): off it changes nothing; on it holds the result, and every way on skips it. */
import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { hooks, key, lineUp, places, press, rec, stop, wait } from '../tap_screen_harness';
import { DEFAULT_QUICK_REPLAY } from '../../../src/game/presentation/quick_replay';
import type { GameState } from '../../../src/game';
import type { PlayState } from '../../../engine/src';
import { NEXT_FEATURES } from '../../../src/game/next';

/** Every other lane's feature, off: only this lane's is switched here. */
const others = NEXT_FEATURES.map((f) => f.id);
/** Every step taken, state and inputs, as one short print (a mismatch would list megabytes). */
const played = (): string => createHash('sha256').update(JSON.stringify(rec.steps)).digest('hex');

type H = { play: () => PlayState; game: () => GameState; stage: () => { kind: string } };
const h = () => hooks as unknown as H;
const kept = { ...DEFAULT_QUICK_REPLAY };
const button = () => (rec.controls as { textContent?: string }[]).map((c) => c?.textContent ?? '');

/** A run to its whistle with the presentation on or off (every snap earns a replay here). */
async function whistled(on: boolean, opts: Record<string, unknown> = { clocked: true }): Promise<void> {
  localStorage.setItem('football-game.next-gameplay.v1', JSON.stringify({ on, off: others }));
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
    const off = played();
    await wait(4200);
    expect(h().stage().kind).not.toBe('result');
    stop();
    await whistled(true);
    expect(played()).toBe(off);
  });
  it('on: the replay comes up with its skip, steps no engine, and the game goes on after it', async () => {
    await whistled(true);
    await wait(kept.afterWhistleMs + kept.coverMs + 200);
    expect(button()).toContain('Skip replay ▸');
    // The play's own ending may still tick; nothing is sent to it, and the game stands as the whistle left it.
    rec.sent.length = 0;
    const before = JSON.stringify(h().game());
    // The picture is the replay's: its camera is far below the game's.
    const cam = rec.camera as { position: { y: number } };
    expect(cam.position.y).toBeLessThan(12);
    await wait(1000);
    expect(h().stage().kind).toBe('result');
    expect(rec.sent).toEqual([]);
    expect(JSON.stringify(h().game())).toBe(before);
    await wait(kept.maxMs + 2000);
    expect(h().stage().kind).toBe('call');
    expect(cam.position.y).toBeGreaterThan(12);
  });
  it('a tap on the field skips it at once', async () => {
    await whistled(true);
    await wait(kept.afterWhistleMs + kept.coverMs + 400);
    expect(button()).toContain('Skip replay ▸');
    // On its click, not the press: the picker coming up under the finger would take the click as a play called.
    press({ x: 195, y: 300 }).up();
    await wait(40);
    expect(h().stage().kind).toBe('result');
    for (const f of (rec.pad as { listeners: Map<string, ((e: unknown) => void)[]> }).listeners.get('click') ?? []) f({ target: null, stopPropagation: () => {} });
    await wait(40);
    expect(h().stage().kind).toBe('call');
  });
  it('the hurry-up never waits for it: up twice on the d-pad goes on at once, before or during', async () => {
    for (const into of [400, kept.afterWhistleMs + kept.coverMs + 400]) {
      await whistled(true);
      await wait(into);
      expect(h().stage().kind).toBe('result');
      const p = places().moves;
      for (let i = 0; i < 2; i++) { press({ x: p.x, y: p.y - 42 }).up(); await wait(120); }
      expect(['presnap', 'call']).toContain(h().stage().kind);
      expect(h().game().hurry).toBe(true);
      stop();
    }
  });
  it('one press up as it ends holds it for the second: the hurry-up, not the picker', async () => {
    await whistled(true);
    const p = places().moves, up = async () => { press({ x: p.x, y: p.y - 42 }).up(); await wait(100); };
    // To the last moments of the way out, found by stepping up to it.
    let left = kept.afterWhistleMs + kept.coverMs * 2 + kept.maxMs;
    for (; left > 0; left -= 50) {
      await wait(50);
      if (h().stage().kind !== 'result') break;
    }
    const whole = kept.afterWhistleMs + kept.coverMs * 2 + kept.maxMs - left;
    stop();
    await whistled(true);
    await wait(whole - 250);
    expect(h().stage().kind).toBe('result');
    await up();
    await wait(300);
    expect(h().stage().kind).toBe('result');
    await up();
    expect(h().game().hurry).toBe(true);
  });
  it('Sim drive pressed over a replay of their snap ends it with their drive', async () => {
    localStorage.setItem('football-game.next-gameplay.v1', JSON.stringify({ on: true, off: others }));
    await lineUp(390, 844, 'run', { clocked: true });
    (hooks as unknown as { theirBall: () => void }).theirBall();
    await wait(1500);
    key('1');
    for (let i = 0; i < 400 && h().play().phase !== 'resolved'; i++) await wait(50);
    const cam = rec.camera as { position: { y: number } };
    for (let i = 0; i < 80 && cam.position.y > 12; i++) await wait(50);
    expect(cam.position.y).toBeLessThan(12);
    key('s');
    await wait(100);
    expect(cam.position.y).toBeGreaterThan(12);
  });
  it('the last play of the first half: none', async () => {
    await whistled(true, { clocked: true });
    stop();
    await lineUp(390, 844, 'run', { clocked: true });
    const clock = h().game().clock!;
    Object.assign(clock, { quarter: 2, secondsLeft: 2 });
    key(' ');
    for (let i = 0; i < 400 && h().play().phase !== 'resolved'; i++) await wait(50);
    expect(h().game().clock!.quarter).toBe(3);
    await wait(kept.afterWhistleMs + kept.coverMs + 200);
    expect(button()).not.toContain('Skip replay ▸');
  });
  it('one feature off in the settings: none', async () => {
    localStorage.setItem('football-game.next-gameplay.v1', JSON.stringify({ on: true, off: [...others, 'pt'] }));
    await lineUp(390, 844, 'run', { clocked: true });
    key(' ');
    for (let i = 0; i < 400 && h().play().phase !== 'resolved'; i++) await wait(50);
    await wait(4200);
    expect(h().stage().kind).not.toBe('result');
  });
});
