/**
 * The camera dial is see-through to the thumb too (J, 2026-12-22): a tap on it goes to the field under it, a swipe turns
 * the camera. What a tap throws with the ball live is in tap_inputs_pinned.test.ts.
 */
import { describe, expect, it } from 'vitest';
import { hooks, lineUp, live, places, press, rec, screenAt, settle, thrown, wait } from './tap_screen_harness';
import { DEFAULT_CAMERA_DIAL as D, DEFAULT_CONTROL_PLACES } from '../../src/game';
import { DEFAULT_TAP_THROW } from '../../src/game/tap_throw';
import { CONTROL_PLACES } from '../../src/client/game/control_places';
import { CAMERA_DIAL_LOOK } from '../../src/client/game/flick_draw';

const h = () => hooks as unknown as { camYaw(y?: number): number; play(): { disks: { id: string; role: string; side: string; pos: { x: number; y: number } }[]; phase: string } };

/** Turn the camera until one of your receivers stands under the dial or at its edge: the spot on the dial nearest to him (a tap reaches him from there). */
async function receiverUnderDial(): Promise<{ x: number; y: number }> {
  const c = places().camera, R = DEFAULT_CONTROL_PLACES.radiusPx.camera, moves = places().moves;
  for (let yaw = 0; yaw <= 60; yaw += 2) for (const way of [1, -1]) {
    h().camYaw(yaw * way);
    await wait(50);
    for (const d of h().play().disks) {
      if (d.side !== 'offense' || !['WR', 'TE', 'RB', 'SLOT', 'FB'].includes(d.role)) continue;
      const s = screenAt(d.pos);
      const far = Math.hypot(s.x - c.x, s.y - c.y), k = Math.min(1, (R - 4) / far);
      if (far < R + 16 && Math.hypot(s.x - moves.x, s.y - moves.y) > DEFAULT_CONTROL_PLACES.radiusPx.moves) return { x: c.x + (s.x - c.x) * k, y: c.y + (s.y - c.y) * k };
    }
  }
  throw new Error('no receiver under the dial at any turn');
}

describe.each([['upright', 390, 844], ['sideways', 844, 390]] as const)('the camera dial, %s', (_n, w, ht) => {
  it('before the snap a tap on a receiver under it opens his routes; a swipe from the same spot does not', async () => {
    await lineUp(w, ht, 'pass');
    const s = await receiverUnderDial();
    expect(rec.controls).toHaveLength(0);
    const f = press(s);
    f.move(s.x + (s.x > places().camera.x ? -30 : 30), s.y + 6);
    f.up();
    await wait(50);
    expect(rec.controls).toHaveLength(0);
    const again = await receiverUnderDial();
    press(again).up();
    await wait(50);
    expect(rec.controls.length).toBeGreaterThan(0);
  });

  it('before the snap a tap picks nobody it is not on, and turns nothing; a swipe turns the camera and picks nobody', async () => {
    await lineUp(w, ht, 'pass');
    const c = places().camera, yaw = h().camYaw();
    press({ x: c.x, y: c.y }).up();
    await wait(50);
    expect(h().camYaw()).toBe(yaw);
    const f = press({ x: c.x, y: c.y - 35 });
    f.move(c.x + D.swipePx - 4, c.y - 35);
    expect(h().camYaw()).toBe(yaw);
    f.move(c.x + 34, c.y);
    f.up();
    expect(Math.abs(h().camYaw() - yaw)).toBeGreaterThan(20);
    // A tap does not straighten it.
    const turned = h().camYaw();
    press({ x: c.x, y: c.y }).up();
    expect(h().camYaw()).toBe(turned);
  });
});

describe.each([['upright', 390, 844], ['sideways', 844, 390]] as const)('the camera dial with the ball to throw, %s', (_n, w, ht) => {
  /** Creep across the dial from `from`, `px` a step every 16 ms. */
  const creep = async (f: ReturnType<typeof press>, from: { x: number; y: number }, px: number, steps: number) => {
    for (let i = 1; i <= steps; i++) { f.move(from.x + i * px, from.y); await wait(16); }
  };
  it('a slow turn turns the camera and throws nothing', async () => {
    await live(w, ht);
    const c = places().camera, from = { x: c.x - 20, y: c.y - 25 }, yaw = h().camYaw(), f = press(from);
    await creep(f, from, 0.6, 60);
    f.up();
    await settle();
    expect(thrown()).toEqual([]);
    expect(Math.abs(h().camYaw() - yaw)).toBeGreaterThan(5);
  });

  it('a thumb resting on it does not take the other hand’s tap', async () => {
    await live(w, ht);
    const c = places().camera, f = press(c);
    await wait(50);
    press({ x: w / 2, y: ht * 0.35 }).up();
    await wait(DEFAULT_TAP_THROW.holdMs + 100);
    f.up();
    await settle();
    expect(thrown()).toEqual([expect.objectContaining({ type: 'throwAt', style: 'touch' })]);
  });

  it('placed beside the run stick, a swipe only turns the camera, and the stick still works', async () => {
    const run = places().run, at = { x: run.x + 116, y: run.y };
    // J's own places, a pass's, as the phone keeps them.
    const o = w > ht ? 'landscape' : 'portrait';
    localStorage.setItem(CONTROL_PLACES.passKey, JSON.stringify({ [o]: { camera: { x: at.x / w, y: at.y / ht } } }));
    Object.assign(window, { localStorage });
    await live(w, ht);
    const yaw = h().camYaw(), from = { x: at.x - 35, y: at.y }, f = press(from);
    f.move(at.x, at.y - 35);
    f.up();
    await settle();
    expect(Math.abs(h().camYaw() - yaw)).toBeGreaterThan(20);
    expect((rec.sent as { type: string }[])).toEqual([]);
    press(run).move(run.x, run.y + 40);
    await settle();
    expect((rec.sent as { type: string }[]).length).toBeGreaterThan(0);
  });
});

it('a swipe starts where a tap ends, and the dial is fainter than before, fainter still with the ball live', () => {
  expect(D.swipePx).toBe(DEFAULT_TAP_THROW.slopPx);
  expect(D.swipePx).toBeLessThan(DEFAULT_CONTROL_PLACES.radiusPx.camera / 2);
  expect(CAMERA_DIAL_LOOK.idleAlpha).toBeLessThanOrEqual(0.4);
  expect(CAMERA_DIAL_LOOK.liveAlpha).toBeLessThan(CAMERA_DIAL_LOOK.idleAlpha);
});
