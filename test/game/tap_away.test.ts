/** Throwing it away by touch: a quick tap well behind the quarterback or well past a sideline (docs/decisions/tap_throw.md). */
import { describe, expect, it } from 'vitest';
import { hooks, live, places, press, qb, screenAt, settle, stop, thrown, wait } from './tap_screen_harness';
import { controlsHelp, DEFAULT_CONTROL_PLACES, DEFAULT_CONTROLS } from '../../src/game';
import { DEFAULT_TAP_THROW as C, tapsAway, type TapDot } from '../../src/game/tap_throw';

describe('where a quick tap throws it away', () => {
  const qbAt = { x: 26, y: 20 }, p = { x: 200, y: 600 }, W = 53.33;
  const at = (x: number, y: number, dots: TapDot[] = []) => tapsAway(p, dots, { x, y }, qbAt, W, C);
  it('well behind him, or well past a sideline; not on him, nor a throw led a little wide', () => {
    expect(at(26, 20 - C.away.behindYds)).toBe(true);
    expect(at(26, 20 - C.away.behindYds + 0.1)).toBe(false);
    expect(at(-C.away.sidelineYds, 40)).toBe(true);
    expect(at(W + C.away.sidelineYds, 40)).toBe(true);
    expect(at(-C.away.sidelineYds + 0.1, 40)).toBe(false);
    expect(at(W + C.away.sidelineYds - 0.1, 40)).toBe(false);
    expect(tapsAway(p, [], null, qbAt, W, C)).toBe(false);
  });
  it('never on a receiver\'s dot', () => {
    expect(at(26, 5, [{ receiverId: 'a', spot: { x: 26, y: 5 }, at: p }])).toBe(false);
  });
});

describe.each([['upright', 390, 844], ['sideways', 844, 390]] as const)('through the game screen, %s', (_n, w, h) => {
  // (`screenAt` draws a spot a yard up, so the ground under that point is nearer him than this.)
  const behind = () => screenAt({ x: qb().pos.x, y: qb().pos.y - 4.5 });
  it('a quick tap behind him: the play ends as an incomplete pass, thrown away', async () => {
    await live(w, h);
    press(behind()).up();
    await settle();
    expect(thrown()).toEqual([{ type: 'throwAway' }]);
    expect((hooks.play() as unknown as { result: { reason: string } }).result.reason).toBe('throwaway');
  });

  it('a finger resting there, or one that slides, throws nothing', async () => {
    await live(w, h);
    const f = press(behind());
    await wait(C.holdMs + 100);
    f.up();
    const p = behind(), g = press(p);
    g.move(p.x + C.slopPx + 1, p.y);
    g.up();
    await settle();
    expect(thrown()).toEqual([]);
  });

  it('a double tap on HIKE, or a thumb just off the run stick, throws nothing away', async () => {
    await live(w, h, 50);
    for (let i = 0; i < 2; i++) { press(places().moves).up(); await wait(80); }
    const r = places().run, out = DEFAULT_CONTROLS.touch.dial.grabRadiusPx + 3;
    press({ x: r.x + out, y: r.y }).up();
    await settle();
    // (Sideways the grass there is downfield: a throw, as before.)
    expect(thrown()).not.toContainEqual({ type: 'throwAway' });
  });

  it('a click with the mouse does it too', async () => {
    await live(w, h);
    press(behind(), { type: 'mouse' }).up();
    await settle();
    expect(thrown()).toEqual([{ type: 'throwAway' }]);
  });

  it('a thumb that just misses the d-pad throws nothing away', async () => {
    for (const [dx, dy] of [[-1, 0], [0, 1]] as const) {
      await live(w, h);
      const m = places().moves, r = DEFAULT_CONTROL_PLACES.radiusPx.moves + C.away.clearPx - 4;
      press({ x: m.x + dx * r, y: m.y + dy * r }).up();
      await settle();
      // (Held sideways, the grass beside the d-pad is downfield: a throw there is a throw, as before.)
      expect(thrown()).not.toContainEqual({ type: 'throwAway' });
      stop();
    }
  });
});

it('the Controls sheet says how, on touch and on a keyboard', () => {
  for (const mode of ['touch', 'keys'] as const) expect(controlsHelp(mode).flatMap((s) => s.rows).filter((r) => r.action === 'Throw it away')).toHaveLength(1);
});
