/**
 * Thumb sides on the game screen, run headless (./tap_screen_harness.ts): HIKE is the only touch snap, so nothing may
 * take its tap and nothing but a tap may use it; mirrored too. And the defender's action button stays off the stick.
 */
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { dom, hooks, key, lineUp, press, rec, settle, stop, thrown, wait } from './tap_screen_harness';
import { DEFAULT_CONTROL_PLACES, NO_PLACES, resolvePlaces, type ControlsSide } from '../../src/game';
import { GIVEN_WAY, overlaps } from '../../src/game/control_places';
import { DEFAULT_FLICK_THROW } from '../../src/game/flick_throw';
import { controlsOff } from '../../src/game/throw_method';
import { CONTROLS_SIDE } from '../../src/client/controls_side';
import { CONTROL_PLACES } from '../../src/client/game/control_places';
import { NEXT_STORE } from '../../src/client/game/next/panel';

const P = { ...DEFAULT_CONTROL_PLACES, off: controlsOff() };
const SCREENS = [[390, 844], [844, 390], [360, 640]] as const;
const SIDES = ['stickLeft', 'stickRight'] as const;
const R = DEFAULT_FLICK_THROW.hike.padR;

beforeEach(() => {
  (window as unknown as { localStorage: Storage }).localStorage = localStorage;
});

const use = (side: ControlsSide) => localStorage.setItem(CONTROLS_SIDE.key, side);
const at = (w: number, h: number, side: ControlsSide, kind: 'run' | 'pass' = 'pass') => resolvePlaces(NO_PLACES, w, h, null, side, P, kind);
const off = (p: { x: number; y: number }, dx: number, dy: number) => ({ x: p.x + dx, y: p.y + dy });
/** A tap there, and what it snapped. */
async function tapAt(p: { x: number; y: number }) {
  rec.sent.length = 0;
  press(p).up();
  await settle();
  return thrown();
}

describe('HIKE', () => {
  it.each(SCREENS)('%i x %i: a swipe or a long press on it does not hike; mirrored, a tap does', async (w, h) => {
    for (const side of SIDES) {
      // A long press saves the d-pad where it was let go, and a saved place holds on either side: each side starts clean.
      localStorage.removeItem(CONTROL_PLACES.passKey);
      use(side);
      await lineUp(w, h, 'pass');
      const pad = at(w, h, side).moves;
      expect(pad.x > w / 2).toBe(side === 'stickLeft');
      rec.sent.length = 0;
      const f = press(pad);
      f.move(pad.x, pad.y - 50);
      f.up();
      await settle();
      const held = press(pad);
      await wait(DEFAULT_CONTROL_PLACES.longPressMs + 100);
      held.up();
      await settle();
      expect(thrown()).toEqual([]);
      expect(hooks.play().phase).toBe('presnap');
      stop();
      localStorage.removeItem(CONTROL_PLACES.passKey);
      await lineUp(w, h, 'pass');
      expect(await tapAt(at(w, h, side).moves)).toEqual([{ type: 'snap' }]);
      stop();
    }
  });

  it('held sideways on a run, a man standing by it never takes its tap, anywhere in the circle', async () => {
    const edge = R - 2;
    for (const [dx, dy] of [[0, 0], [edge, 0], [-edge, 0], [0, edge], [0, -edge]] as const) {
      await lineUp(844, 390, 'run');
      expect(await tapAt(off(at(844, 390, 'stickLeft', 'run').moves, dx, dy)), `${dx},${dy}`).toEqual([{ type: 'snap' }]);
      stop();
    }
  });

  // The field's canvas beside the route card on small phones held sideways: 667 x 375 and 568 x 320.
  it.each([[360, 375], [307, 320]] as const)('with the route card open (%i x %i of field) the dial gives way: HIKE still taps', async (w, h) => {
    for (const side of SIDES) for (const kind of ['run', 'pass'] as const) {
      const p = at(w, h, side, kind);
      expect(p.camera).toEqual(GIVEN_WAY);
      expect(overlaps('moves', p.moves, { run: p.run, camera: p.camera }, P)).toBe(false);
      use(side);
      await lineUp(w, h, kind);
      expect([dom.size.w, await tapAt(p.moves)]).toEqual([w, [{ type: 'snap' }]]);
      stop();
    }
  });

  it('the dial stays wherever everything fits', () => {
    for (const [w, h] of [...SCREENS, [667, 375], [568, 320]] as const) for (const side of SIDES) expect(at(w, h, side).camera).not.toEqual(GIVEN_WAY);
  });
});

describe('the defender\'s action button', () => {
  type Theirs = { theirBall: () => void; holdSnap: () => void; snap: () => void };
  const button = () => (rec.controls as { className: string }[]).find((c) => String(c.className).includes('def-action'));

  /** Their ball, a defense called and snapped. */
  async function defending(w: number, h: number): Promise<void> {
    await lineUp(w, h, 'pass');
    const g = hooks as unknown as Theirs;
    g.theirBall();
    await wait(500);
    key('1');
    await wait(500);
    g.snap();
    await wait(300);
  }

  it.each(SCREENS)('%i x %i: takes the corner away from the run stick', async (w, h) => {
    // Next gameplay off: on (the default), Your defender puts the action in the middle of the d-pad and there is no button.
    localStorage.setItem(NEXT_STORE.key, JSON.stringify({ on: false, off: [] }));
    for (const side of SIDES) {
      use(side);
      await defending(w, h);
      expect(button()?.className.split(' ').includes('left'), side).toBe(side === 'stickRight');
      stop();
    }
  });

  it.each(SCREENS)('%i x %i: with Your defender on (the default) there is no button', async (w, h) => {
    await defending(w, h);
    expect(hooks.play().phase).toBe('live');
    expect(button()).toBeUndefined();
  });

  /** The button's box as game.css puts it: upright by the base rule, sideways by the landscape one (no safe insets). */
  const css = readFileSync('src/client/game/game.css', 'utf8');
  const rules = [...css.matchAll(/\.game \.def-action \{([^}]*)\}/g)].map((m) => m[1]!);
  const num = (rule: string, re: RegExp) => Number(re.exec(rule)![1]);

  it.each(SCREENS)('%i x %i: clear of the run stick and the camera dial', (w, h) => {
    const sideways = w > h, rule = rules[sideways ? 1 : 0]!;
    const size = num(rule, /width: (\d+)px/), from = sideways ? num(rule, /right: max\((\d+)px/) : num(rule, /right: (\d+)px/), up = num(rule, /bottom: max\((\d+)px/);
    for (const side of SIDES) {
      const x = side === 'stickRight' ? from : w - from - size, y = h - up - size;
      const p = at(w, h, side, 'run');
      for (const id of ['run', 'camera'] as const) {
        const r = P.radiusPx[id], near = { x: Math.max(x, Math.min(x + size, p[id].x)), y: Math.max(y, Math.min(y + size, p[id].y)) };
        expect(Math.hypot(p[id].x - near.x, p[id].y - near.y), `${side} ${id}`).toBeGreaterThanOrEqual(r);
      }
    }
    expect(css).toContain('.game .def-action.left { right: auto; left: 14px; }');
    expect(css).toContain('.game .def-action.left { right: auto; left: max(16px, var(--safe-l)); }');
  });
});
