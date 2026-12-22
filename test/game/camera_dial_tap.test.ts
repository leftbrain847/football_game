/**
 * The camera dial is see-through to the thumb too (J, 2026-12-22): a tap on it goes to the field under it, a swipe turns
 * the camera. What a tap throws with the ball live is in tap_inputs_pinned.test.ts.
 */
import { describe, expect, it } from 'vitest';
import { hooks, lineUp, places, press, rec, screenAt, wait } from './tap_screen_harness';
import { DEFAULT_CAMERA_DIAL as D, DEFAULT_CONTROL_PLACES } from '../../src/game';
import { DEFAULT_TAP_THROW } from '../../src/game/tap_throw';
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

it('a swipe starts where a tap ends, and the dial is fainter than before, fainter still with the ball live', () => {
  expect(D.swipePx).toBe(DEFAULT_TAP_THROW.slopPx);
  expect(D.swipePx).toBeLessThan(DEFAULT_CONTROL_PLACES.radiusPx.camera / 2);
  expect(CAMERA_DIAL_LOOK.idleAlpha).toBeLessThanOrEqual(0.4);
  expect(CAMERA_DIAL_LOOK.liveAlpha).toBeLessThan(CAMERA_DIAL_LOOK.idleAlpha);
});
