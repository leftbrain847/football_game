/**
 * The exact inputs tap to pass sends, recorded through the game screen itself (J, 2026-12-21: tap to pass must not
 * change; harness and what it stands in for: ./tap_screen_harness.ts). A quick game (fixed seed, a fake clock) calls a
 * pass by its number key, hikes with Space, then puts fingers on the pad. The numbers are literals: any change to where
 * a tap throws, when, or as what, shows here.
 */
import { describe, expect, it } from 'vitest';
import { dotsNow, hooks, lineUp, live, places, press, qb, rec, screenAt, settle, stop, thrown, wait } from './tap_screen_harness';
import { DEFAULT_CONTROL_PLACES, DEFAULT_CONTROLS } from '../../src/game';
import { DEFAULT_TAP_THROW as C } from '../../src/game/tap_throw';

/** A `throwAt` to a field spot (yards), to six places. */
const throwAt = (x: number, y: number, style: 'touch' | 'bullet') => ({ type: 'throwAt', x: expect.closeTo(x, 6), y: expect.closeTo(y, 6), style });

/** The literal spots, per screen: two open-field points (shares of the screen) and where a tap there throws. */
const SCREENS = [
  { name: 'portrait 390 x 844', w: 390, h: 844, quick: { at: [0.5, 0.3], spot: [26.665, 119.57282025779745], after200ms: [26.665, 118.76096960761433] }, held: { at: [0.3, 0.4], spot: [13.594910131343294, 86.58569741167656] }, dot: [12.199194187218884, 44.08708131605291] },
  { name: 'landscape 844 x 390', w: 844, h: 390, quick: { at: [0.5, 0.3], spot: [26.665, 59.117317107894486], after200ms: [26.665, 58.275786778002974] }, held: { at: [0.45, 0.25], spot: [23.190180986887917, 63.1138167006691] }, dot: [12.199194187218884, 44.08708131605291] },
] as const;

/** Where the first dot has got to as a bullet held on it leaves (the same field spot on both screens). */
const BULLET_DOT = [15.016142299673481, 46.9269410540925] as const;

describe.each(SCREENS)('tap to pass: the inputs the game screen sends ($name)', ({ w, h, quick, held, dot }) => {
  const at = (share: readonly [number, number] | readonly number[]) => ({ x: w * share[0]!, y: h * share[1]! });
  const open = () => at(quick.at);

  it('a quick tap on open field: one touch pass, sent as the finger lifts, to the tapped ground spot', async () => {
    await live(w, h);
    const f = press(open());
    await wait(C.holdMs - 100);
    expect(rec.sent).toEqual([]);
    f.up();
    await settle();
    // (The camera has moved on in those 200 ms, so the same screen point is a slightly nearer ground spot.)
    expect(rec.sent).toEqual([throwAt(quick.after200ms[0], quick.after200ms[1], 'touch')]);
  });

  it('held past holdMs: one bullet at the threshold, before the lift; the lift adds nothing', async () => {
    await live(w, h);
    const f = press(at(held.at));
    await wait(C.holdMs - 40);
    expect(rec.sent).toEqual([]);
    await wait(140);
    expect(rec.sent).toEqual([throwAt(held.spot[0], held.spot[1], 'bullet')]);
    f.up();
    await settle();
    expect(rec.sent).toHaveLength(1);
  });

  it('drift: within slopPx it throws to where the finger landed; past it nothing is thrown, on the lift or the hold', async () => {
    await live(w, h);
    let p = open();
    let f = press(p);
    f.move(p.x + C.slopPx, p.y);
    f.up();
    await settle();
    expect(rec.sent).toEqual([throwAt(quick.spot[0], quick.spot[1], 'touch')]);

    for (const lift of [true, false]) {
      stop();
      await live(w, h);
      p = open();
      f = press(p);
      f.move(p.x + C.slopPx + 1, p.y);
      // Back to where it began: it is still no tap.
      f.move(p.x, p.y);
      if (lift) f.up();
      await wait(C.holdMs + 200);
      if (!lift) f.up();
      await settle();
      expect(thrown()).toEqual([]);
    }
  });

  it('near a leading dot: the pass goes to the dot\'s spot, not the tapped one (touch and bullet)', async () => {
    await live(w, h);
    let d = dotsNow()[0]!;
    let s = screenAt(d.at);
    press({ x: s.x - C.dotRadiusPx + 2, y: s.y }).up();
    await settle();
    expect(rec.sent).toEqual([{ type: 'throwAt', x: d.at.x, y: d.at.y, style: 'touch' }]);
    expect([d.at.x, d.at.y]).toEqual([expect.closeTo(dot[0], 6), expect.closeTo(dot[1], 6)]);

    stop();
    await live(w, h);
    d = dotsNow()[0]!;
    s = screenAt(d.at);
    // The dot runs on while the finger is held, so the finger goes down a little ahead of it: it is within reach both
    // as the finger lands and as the bullet leaves, and the spot sent is the dot's as the bullet leaves.
    press({ x: s.x + 30, y: s.y - 12 });
    await wait(C.holdMs + 100);
    expect(rec.sent).toEqual([expect.objectContaining({ type: 'throwAt', style: 'bullet' })]);
    expect(rec.sent).toEqual([throwAt(BULLET_DOT[0], BULLET_DOT[1], 'bullet')]);
  });

  it('behind the QB: nothing', async () => {
    await live(w, h);
    const p = screenAt({ x: qb().pos.x, y: qb().pos.y - 3 });
    expect(p.y).toBeLessThan(h);
    const f = press(p);
    await wait(C.holdMs + 100);
    f.up();
    await settle();
    expect(thrown()).toEqual([]);
  });

  it('on a control (the moves pad, the run stick out to its grab radius, the camera dial): nothing is thrown', async () => {
    const R = DEFAULT_CONTROL_PLACES.radiusPx;
    for (const spot of [
      () => places().moves,
      () => ({ x: places().moves.x, y: places().moves.y - R.moves + 2 }),
      () => places().run,
      () => ({ x: places().run.x + DEFAULT_CONTROLS.touch.dial.grabRadiusPx - 1, y: places().run.y }),
      () => places().camera,
    ]) {
      for (const holdFor of [50, C.holdMs + 100]) {
        await live(w, h);
        const f = press(spot());
        await wait(holdFor);
        f.up();
        await settle();
        expect(thrown()).toEqual([]);
        stop();
      }
    }
  });

  it('on a button of the HUD: nothing is sent', async () => {
    await live(w, h);
    const f = press(open(), { onButton: true });
    await wait(C.holdMs + 100);
    f.up();
    await settle();
    expect(rec.sent).toEqual([]);
  });

  it('a touch the browser takes back throws nothing', async () => {
    await live(w, h);
    const f = press(open());
    f.cancel();
    await wait(C.holdMs + 100);
    expect(rec.sent).toEqual([]);
  });

  it('one pass a snap: a second finger or a second tap sends no second throw', async () => {
    await live(w, h);
    const first = press(open());
    const second = press(at(held.at));
    second.up();
    first.up();
    press(at(held.at)).up();
    await settle();
    press(at(held.at)).up();
    await settle();
    expect(thrown()).toEqual([throwAt(quick.spot[0], quick.spot[1], 'touch')]);
  });

  it('the mouse: the main button throws the same pass; another button does not', async () => {
    await live(w, h);
    press(open(), { type: 'mouse', button: 2 }).up();
    press(open(), { type: 'mouse' }).up();
    await settle();
    expect(thrown()).toEqual([throwAt(quick.spot[0], quick.spot[1], 'touch')]);
  });

  it('before the snap a tap on open field sends nothing and does not snap', async () => {
    await lineUp(w, h);
    rec.sent.length = 0;
    const f = press(open());
    await wait(C.holdMs + 100);
    f.up();
    await settle();
    expect(rec.sent).toEqual([]);
    expect(hooks.play().phase).toBe('presnap');
  });
});
