/**
 * A swipe on open field turns the camera, and the dial is gone (J, 2026-12-31: "I want the cam dial gone and swipe
 * overtaking it. A tap on a wr still brings up hot routes"; docs/decisions/camera.md). What a tap throws is in
 * tap_inputs_pinned.test.ts.
 */
import { describe, expect, it } from 'vitest';
import { dotsNow, hooks, lineUp, live, places, press, rec, screenAt, settle, thrown, wait } from './tap_screen_harness';
import { CONTROLS_GONE, DEFAULT_CAMERA_DIAL as D, DEFAULT_CONTROLS, swipeYaw } from '../../src/game';
import { DEFAULT_TAP_THROW } from '../../src/game/tap_throw';

const T = DEFAULT_CONTROLS.touch;
type At = { x: number; y: number };
const h = () => hooks as unknown as { camYaw(y?: number): number; presnapCam(): { turned: boolean }; play(): { disks: { id: string; role: string; side: string; pos: At }[]; phase: string } };
const men = () => h().play().disks.map((d) => ({ ...d, at: screenAt(d.pos) }));

/** A spot well off every man, every catch dot and every control, in the middle of the field. */
function open(w: number, ht: number): At {
  const at = places(), off = [...men().map((m) => m.at), ...dotsNow().map((d) => screenAt(d.at))];
  let best: At = { x: w / 2, y: ht / 2 }, room = -1;
  for (let x = 90; x <= w - 90; x += 10) for (let y = 110; y <= ht - 90; y += 10) {
    if ((['moves', 'run'] as const).some((id) => Math.hypot(x - at[id].x, y - at[id].y) < T.dial.grabRadiusPx + 20)) continue;
    const near = Math.min(...off.map((o) => Math.hypot(o.x - x, o.y - y)));
    if (near > room) [best, room] = [{ x, y }, near];
  }
  return best;
}
const swipe = (from: At, dx: number, dy = 0): void => { const f = press(from); f.move(from.x + dx / 2, from.y + dy / 2); f.move(from.x + dx, from.y + dy); f.up(); };

it('right turns the field clockwise, left back, up and down nothing, held within the limit; a swipe starts where a tap ends', () => {
  expect(swipeYaw(0, 100)).toBeCloseTo(100 * D.swipeDegPerPx, 9);
  expect(swipeYaw(10, -100)).toBeCloseTo(10 - 100 * D.swipeDegPerPx, 9);
  expect(swipeYaw(5, 0)).toBe(5);
  expect(swipeYaw(0, 9999)).toBe(D.maxYawDeg);
  expect(swipeYaw(0, -9999)).toBe(-D.maxYawDeg);
  expect(D.swipePx).toBe(DEFAULT_TAP_THROW.slopPx);
  expect(CONTROLS_GONE).toContain('camera');
});

describe.each([['upright', 390, 844], ['sideways', 844, 390]] as const)('a swipe on open field, %s', (_n, w, ht) => {
  it('before the snap: turns the camera, picks nobody and brings up the seconds; a short move turns nothing', async () => {
    await lineUp(w, ht, 'pass');
    const at = open(w, ht);
    press(at).up();
    const f = press(at);
    f.move(at.x + D.swipePx - 4, at.y);
    f.up();
    expect(h().camYaw()).toBe(0);
    expect(h().presnapCam().turned).toBe(false);
    swipe(at, 60);
    expect(h().camYaw()).toBeCloseTo((60 - D.swipePx) * D.swipeDegPerPx, 6);
    expect(h().presnapCam().turned).toBe(true);
    expect(rec.controls).toHaveLength(0);
    swipe(at, 0, 60);
    expect(h().camYaw()).toBeCloseTo((60 - D.swipePx) * D.swipeDegPerPx, 6);
  });

  it('a tap on a receiver still opens his routes, the camera turned or not', async () => {
    await lineUp(w, ht, 'pass');
    swipe(open(w, ht), 50);
    await wait(100);
    const wr = men().find((m) => m.role === 'WR' && m.at.x > 10 && m.at.x < w - 10 && m.at.y > 10 && m.at.y < ht - 10 && !(['moves', 'run'] as const).some((id) => Math.hypot(m.at.x - places()[id].x, m.at.y - places()[id].y) < T.dial.grabRadiusPx + 10))!;
    const yaw = h().camYaw();
    press(wr.at).up();
    await wait(50);
    expect(rec.controls.length).toBeGreaterThan(0);
    expect(h().camYaw()).toBe(yaw);
  });

  it('with the ball to throw: turns the camera and throws nothing, quick or slow; a tap there still throws', async () => {
    await live(w, ht);
    const at = open(w, ht);
    swipe(at, 50);
    await settle();
    expect(thrown()).toEqual([]);
    const yaw = h().camYaw();
    expect(yaw).toBeGreaterThan(5);
    const from = open(w, ht), f = press(from);
    for (let i = 1; i <= 60; i++) { f.move(from.x - i * 0.6, from.y); await wait(16); }
    f.up();
    await settle();
    expect(thrown()).toEqual([]);
    expect(h().camYaw()).toBeLessThan(yaw - 3);
  });

  it('a swipe that starts on a receiver’s dot drags the ball off him, and turns nothing', async () => {
    await live(w, ht);
    const at = places(), dot = dotsNow().map((d) => screenAt(d.at)).find((p) => p.x > 30 && p.x < w - 80 && p.y > 40 && p.y < ht - 40 && !(['moves', 'run'] as const).some((id) => Math.hypot(p.x - at[id].x, p.y - at[id].y) < T.dial.grabRadiusPx + 10))!;
    swipe(dot, 40);
    await settle();
    expect(thrown()).toEqual([expect.objectContaining({ type: 'throwAt', style: 'touch' })]);
    expect(h().camYaw()).toBe(0);
  });

  it('on the d-pad or the run stick a swipe is theirs', async () => {
    await live(w, ht);
    swipe(places().moves, 40);
    const { run } = places();
    press(run).move(run.x + 40, run.y);
    await settle();
    expect(h().camYaw()).toBe(0);
    expect((rec.sent as { type: string }[]).length).toBeGreaterThan(0);
  });
});

it('carrying the ball: a swipe on open field turns the camera and is no move; on the d-pad it is a move and turns nothing', async () => {
  await lineUp(390, 844, 'run');
  (hooks as unknown as { snap(): void }).snap();
  for (let i = 0; i < 40 && !(h().play() as unknown as { yac?: unknown }).yac; i++) await wait(100);
  expect((h().play() as unknown as { yac?: unknown }).yac).toBeTruthy();
  const moves = () => (rec.sent as { type: string }[]).filter((i) => i.type === 'move' || i.type === 'lateral').length + (rec.steps.flatMap((s) => s.inputs) as { type: string }[]).filter((i) => i.type === 'move' || i.type === 'lateral').length;
  const was = moves();
  swipe(open(390, 844), 60);
  await wait(50);
  expect(h().camYaw()).toBeCloseTo((60 - D.swipePx) * D.swipeDegPerPx, 6);
  expect(moves()).toBe(was);
  const yaw = h().camYaw();
  swipe(places().moves, 45);
  await wait(50);
  expect(moves()).toBeGreaterThan(was);
  expect(h().camYaw()).toBe(yaw);
});
