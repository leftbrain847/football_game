/**
 * The hands on the camera (J, 2026-12-31: zoom by a two finger pull, x by a side swipe, y by a vertical swipe, z by a two
 * finger slide, saved as Custom 1, 2 and 3 without pausing; "the dial should end in a lock icon"): the sums, and the
 * game screen itself. The side swipe is in camera_swipe.test.ts.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { camera, dotsNow, hooks, key, lineUp, live, places, press, rec, screenAt, settle, thrown, wait } from './tap_screen_harness';
import { between, CAMERA_HANDS as H, grounded, pairKind, parseCustomView, describeCustomView, CUSTOM_VIEWS, pulled, raised, saveCustomView, emptyCustomViews, slid, swipeAxis } from '../../src/game';
import { CAM_ADJUST_DEFAULT as REST, type CamAdjust } from '../../src/game/camera_adjust';
import { DEFAULT_PRESNAP_CAMERA as P, HOLD_LOCK } from '../../src/game/presnap_camera';

type At = { x: number; y: number };
const h = () => hooks as unknown as { camYaw(y?: number): number; snap(): void; camView(i: number, save: boolean): void; stage(): { kind: string }; presnapCam(): { turned: boolean; holdS: number; at: At; shows: CamAdjust } };
const shows = () => h().presnapCam().shows;

describe('the sums', () => {
  const a = { zoom: 0.4, heightM: 1, losPct: 33 };
  it('a swipe keeps to the way it starts', () => {
    expect(swipeAxis(20, 5)).toBe('turn');
    expect(swipeAxis(-5, 20)).toBe('height');
  });
  it('up raises the camera, down lowers it, never into the ground', () => {
    expect(raised(a, 50, 20).heightM).toBeCloseTo(1 + 50 * H.heightMPerPx, 9);
    expect(raised(a, -9999, 20).heightM).toBeCloseTo(H.minEyeM - 20, 9);
    expect(grounded({ ...a, zoom: 0.2, heightM: -17 }, 0.4, 20).heightM).toBeCloseTo(H.minEyeM - 10, 9);
  });
  it('two fingers do whichever they do first: pull or slide', () => {
    const f: [At, At] = [{ x: 100, y: 200 }, { x: 200, y: 200 }];
    expect(pairKind(f, [{ x: 97, y: 200 }, { x: 203, y: 200 }])).toBeNull();
    expect(pairKind(f, [{ x: 80, y: 200 }, { x: 220, y: 200 }])).toBe('zoom');
    expect(pairKind(f, [{ x: 100, y: 170 }, { x: 200, y: 170 }])).toBe('slide');
  });
  it('apart zooms in and together out, within the slider; a slide moves the field with the fingers', () => {
    expect(pulled(a, 100, 200).zoom).toBeCloseTo(0.2, 9);
    expect(pulled(a, 100, 50).zoom).toBeCloseTo(0.8, 9);
    expect(pulled(a, 1000, 1).zoom).toBeLessThan(1.1);
    expect(pulled({ ...a, zoom: 2.5 }, 100, 100).zoom).toBe(2.5);
    expect(slid(a, 80, 800).losPct).toBeCloseTo(43, 9);
    expect(slid(a, 9999, 800).losPct).toBe(H.los.max);
  });
  it('goes back smoothly to the view: all the way, none, and between', () => {
    const b = { zoom: 0.1, heightM: 11, losPct: 53 };
    expect(between(a, b, 1)).toEqual(b);
    expect(between(a, b, 0)).toEqual(a);
    expect(between(a, b, 0.5)).toEqual({ zoom: expect.closeTo(0.2, 9), heightM: expect.closeTo(6, 9), losPct: expect.closeTo(43, 9) });
  });
  it('a view keeps the lock, and one saved before has none', () => {
    const v = saveCustomView(emptyCustomViews(), 1, { mode: 'fixed', yawDeg: 10, ...REST, lock: true });
    expect(v.slots[1]).toMatchObject({ lock: true });
    expect(describeCustomView(v.slots[1]!)).toContain('locked');
    expect(parseCustomView({ mode: 'fixed', yawDeg: 10 })).toEqual({ mode: 'fixed', yawDeg: 10 });
    expect(parseCustomView({ mode: 'fixed', yawDeg: 10, lock: 'yes' })).not.toHaveProperty('lock');
  });
});

/** Two fingers from `a` and `b` to `a2` and `b2`, in steps, both lifted. */
function two(a: At, b: At, a2: At, b2: At): void {
  const f = press(a), g = press(b);
  for (let i = 1; i <= 10; i++) { const k = i / 10; f.move(a.x + (a2.x - a.x) * k, a.y + (a2.y - a.y) * k); g.move(b.x + (b2.x - b.x) * k, b.y + (b2.y - b.y) * k); }
  f.up();
  g.up();
}

describe.each([['upright', 390, 844], ['sideways', 844, 390]] as const)('on the field, %s', (_n, w, ht) => {
  /** Two spots off the stick, the pad and each other, low on the field where no man stands. */
  const mid = { x: w / 2, y: ht / 2 };
  /** The spot a finger has most room round it: off the men, the dots, the stick and the pad. */
  const roomy = (up = 0): At => {
    const men = (hooks.play() as unknown as { disks: { pos: At }[] }).disks.map((d) => screenAt(d.pos)), at = places(), off = [...men, ...dotsNow().map((d) => screenAt(d.at))];
    let best = mid, room = -1;
    for (let x = 60; x <= w - 60; x += 10) for (let y = 60 + up; y <= ht - 60; y += 10) {
      if ([at.run, at.moves].some((c) => Math.hypot(x - c.x, y - c.y) < 95)) continue;
      const n = Math.min(...off.map((o) => Math.hypot(o.x - x, o.y - y)));
      if (n > room) [best, room] = [{ x, y }, n];
    }
    return best;
  };
  const pull = (px: number) => two({ x: mid.x - 40, y: mid.y + 60 }, { x: mid.x + 40, y: mid.y + 60 }, { x: mid.x - 40 - px, y: mid.y + 60 }, { x: mid.x + 40 + px, y: mid.y + 60 });
  /** The seconds dial scrolled past its longest. */
  const scrollLock = () => { const { at } = h().presnapCam(), f = press(at); f.move(at.x, at.y - (P.maxHoldS + 2) * P.pxPerStep); f.up(); };

  beforeEach(() => { Object.assign(window, { localStorage }); });

  it('before the snap: a pull comes nearer and opens no routes; after the snap it holds for the seconds, then eases back to the view', async () => {
    await lineUp(w, ht, 'run');
    await wait(400);
    const rest = shows(), high = camera().position.y;
    pull(40);
    await wait(100);
    const set = shows();
    expect(set.zoom).toBeCloseTo(rest.zoom * (80 + 2 * 8) / 160, 1);
    expect(set.zoom).toBeLessThan(rest.zoom * 0.7);
    expect(camera().position.y).toBeLessThan(high * 0.8);
    expect(h().presnapCam().turned).toBe(true);
    expect(rec.controls).toHaveLength(0);
    h().snap();
    await wait(1000);
    expect(shows()).toEqual(set);
    await wait((P.holdS + P.easeS) * 1000);
    expect(shows()).toEqual(rest);
  });

  it('a swipe up raises it, a slide up moves the field up, and neither turns it', async () => {
    await lineUp(w, ht, 'pass');
    await wait(400);
    const rest = shows(), from = roomy(80), f = press(from);
    for (let i = 1; i <= 8; i++) f.move(from.x, from.y - i * 10);
    f.up();
    await wait(100);
    expect(shows().heightM).toBeCloseTo(rest.heightM + (80 - 14) * H.heightMPerPx, 6);
    two({ x: mid.x - 40, y: mid.y + 70 }, { x: mid.x + 40, y: mid.y + 70 }, { x: mid.x - 40, y: mid.y }, { x: mid.x + 40, y: mid.y });
    await wait(100);
    expect(shows().losPct).toBeGreaterThan(rest.losPct + 2);
    expect(shows().zoom).toBeCloseTo(rest.zoom, 6);
    expect(h().camYaw()).toBe(0);
    expect(rec.controls).toHaveLength(0);
  });

  it('with the ball to throw, two fingers throw nothing, resting first or not; what they set then stays', async () => {
    for (const rested of [0, 500]) {
      await live(w, ht);
      const f = press({ x: mid.x - 40, y: mid.y + 60 }), g = press({ x: mid.x + 40, y: mid.y + 60 });
      await wait(rested);
      for (let i = 1; i <= 6; i++) { f.move(mid.x - 40 - i * 8, mid.y + 60); g.move(mid.x + 40 + i * 8, mid.y + 60); }
      f.up();
      g.up();
      await settle();
      expect(thrown(), `rested ${rested}`).toEqual([]);
      const set = shows();
      await wait(1500);
      expect(shows()).toEqual(set);
    }
  });

  it('scrolled to the lock it stays the whole play', async () => {
    await lineUp(w, ht, 'run');
    await wait(400);
    pull(30);
    scrollLock();
    expect(h().presnapCam().holdS).toBe(HOLD_LOCK);
    const set = shows();
    h().snap();
    await wait(2500);
    expect(shows()).toEqual(set);
    if (h().stage().kind === 'live') { await wait(2000); if (h().stage().kind === 'live') expect(shows()).toEqual(set); }
  });

  it('saved without pausing, it is the view from then on, lock and all; an empty one changes nothing', async () => {
    await lineUp(w, ht, 'run');
    await wait(400);
    const rest = shows();
    h().camView(2, false);
    expect(shows()).toEqual(rest);
    pull(30);
    scrollLock();
    const set = shows();
    h().camView(0, true);
    const kept = JSON.parse(localStorage.getItem(CUSTOM_VIEWS.key)!) as { slots: unknown[]; pick: number };
    expect(kept).toMatchObject({ pick: 0, slots: [{ lock: true }, null, null] });
    expect(shows().zoom).toBeCloseTo(set.zoom, 1);
    pull(-20);
    expect(shows().zoom).toBeGreaterThan(set.zoom);
    h().camView(0, false);
    expect(shows().zoom).toBeCloseTo(set.zoom, 1);
    expect(h().presnapCam().holdS).toBe(HOLD_LOCK);
    // Back to Tight (C steps on from Custom 1): the lock was the view's.
    key('c');
    expect(h().presnapCam().holdS).toBe(P.holdS);
  });
});
