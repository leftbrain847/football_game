/**
 * Tap to pass is the only throw (J, 2026-12-21; docs/decisions/tap_only.md): what is off, and that HIKE still works.
 * The game screen runs headless (./tap_screen_harness.ts, which says what it stands in for). What tap itself sends is
 * ./tap_inputs_pinned.test.ts.
 */
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { dom, hooks, key, lineUp, live, press, qb, rec, screenAt, settle, stop, thrown, wait } from './tap_screen_harness';
import { controlAt, controlsHelp, DEFAULT_CONTROL_PLACES, DEFAULT_TUTORIAL, dropControl, NO_PLACES, resolvePlaces } from '../../src/game';
import { shownPlaces } from '../../src/game/control_places';
import { DEFAULT_TAP_THROW } from '../../src/game/tap_throw';
import { controlsOff, THROW_METHOD, throwMethod, throwStickOn } from '../../src/game/throw_method';
import { THROW_CONTROL } from '../../src/client/game/throw_control';
import { saveLayout } from '../../src/client/game/control_places';
import { NEXT_STORE } from '../../src/client/game/next/panel';

const P = { ...DEFAULT_CONTROL_PLACES, off: controlsOff() };
const pads = () => resolvePlaces(NO_PLACES, dom.size.w, dom.size.h, null, 'stickLeft', P, 'pass');
const SCREENS = [[390, 844], [844, 390], [360, 640]] as const;

// The screen stores through `window.localStorage`: give it the harness's, so what a test stores is what the game reads.
beforeEach(() => {
  (window as unknown as { localStorage: Storage }).localStorage = localStorage;
});

describe('the setting', () => {
  it('is tap, with no choice: the stored pick is not read, and the throw stick is off', () => {
    expect(THROW_METHOD).toEqual({ method: 'tap', choose: false });
    expect(throwMethod(() => 'flick')).toBe('tap');
    expect(throwMethod(() => 'sling')).toBe('tap');
    expect(throwStickOn()).toBe(false);
    expect(controlsOff()).toEqual(['throw']);
  });

  it('brought back by the config alone: the stored pick is read and the throw stick is there', () => {
    const back = { method: 'tap', choose: true } as const;
    expect(throwMethod(() => 'flick', back)).toBe('flick');
    expect(throwStickOn(back)).toBe(true);
    expect(controlsOff(back)).toEqual([]);
  });

  it('the throw stick is never hit, never in a drop\'s way, and not drawn when placing; a saved spot for it is ignored', () => {
    const [w, h] = [390, 844];
    const at = resolvePlaces(NO_PLACES, w, h, null, 'stickLeft', P, 'pass');
    const on = resolvePlaces(NO_PLACES, w, h, null, 'stickLeft', DEFAULT_CONTROL_PLACES, 'pass');
    for (const id of ['moves', 'run', 'camera'] as const) expect(at[id]).toEqual(on[id]);
    // With the d-pad (which sits there now) moved out of the way, the throw stick's spot hits nothing.
    expect(controlAt(at.throw, { ...at, moves: { x: -999, y: -999 } }, P)).toBeNull();
    expect(Object.keys(shownPlaces(at, P))).toEqual(['moves', 'run', 'camera']);
    const saved = { portrait: { throw: { x: 0.5, y: 0.5 } }, landscape: {} };
    expect(resolvePlaces(saved, w, h, null, 'stickLeft', P, 'pass').throw).toEqual(at.throw);
    // The d-pad moved away, the dial can be dropped where the off throw stick sits.
    const away = dropControl(NO_PLACES, 'moves', { x: w / 2, y: h * 0.45 }, w, h, null, 'stickLeft', P, 'pass')!;
    const moved = dropControl(away, 'camera', at.throw, w, h, null, 'stickLeft', P, 'pass')!;
    expect(resolvePlaces(moved, w, h, null, 'stickLeft', P, 'pass').camera).toEqual(at.throw);
  });
});

describe.each(SCREENS)('in the game (%i x %i)', (w, h) => {
  const store = (v: string) => localStorage.setItem(THROW_CONTROL.key, v);

  it.each(['flick', 'sling'])('a stored %s pick plays as tap: a tap throws; a flick or a pull does not', async (pick) => {
    store(pick);
    // Next gameplay off: on (the default), Passing's ball placement throws on a drag that starts on a receiver's dot, as
    // the pull below does held sideways.
    localStorage.setItem(NEXT_STORE.key, JSON.stringify({ on: false, off: [] }));
    expect(window.localStorage.getItem(THROW_CONTROL.key)).toBe(pick);
    await live(w, h);
    // On open field just under the QB: a flick from where the throw stick sat would now start under the d-pad.
    const q = screenAt(qb().pos), s = { x: q.x, y: q.y + 40 };
    expect(controlAt(s, pads(), P)).toBeNull();
    let f = press(s);
    f.move(s.x, s.y - 120);
    f.up();
    await wait(DEFAULT_TAP_THROW.holdMs + 100);
    expect(thrown()).toEqual([]);
    f = press({ x: w / 2, y: h * 0.3 });
    f.move(w / 2, h * 0.3 + 150);
    f.up();
    await settle();
    expect(thrown()).toEqual([]);
    press({ x: w / 2, y: h * 0.3 }).up();
    await settle();
    expect(thrown()).toEqual([expect.objectContaining({ type: 'throwAt', style: 'touch' })]);
  });

  it('a throw stick the player had moved up the field is gone: a tap there throws', async () => {
    // (At its default spot it is behind the QB, where a tap throws nothing, as before.)
    saveLayout(localStorage, 'pass', { portrait: { throw: { x: 0.5, y: 0.3 } }, landscape: { throw: { x: 0.5, y: 0.3 } } });
    await live(w, h);
    press({ x: w * 0.5, y: h * 0.3 }).up();
    await settle();
    expect(thrown()).toEqual([expect.objectContaining({ type: 'throwAt' })]);
  });

  it('HIKE on a pass: a tap in the middle of the d-pad snaps', async () => {
    await lineUp(w, h);
    expect(hikeIds()).toEqual(['moves']);
    rec.sent.length = 0;
    press(pads().moves).up();
    await settle();
    expect(thrown()).toEqual([{ type: 'snap' }]);
    expect(hooks.play().phase).toBe('live');
  });

  const hikeIds = () => (window as unknown as { __game: { flick: () => { hike: { id: string }[] } } }).__game.flick().hike.map((k) => k.id);

  it('HIKE on a run: the same spot; Space still snaps a pass', async () => {
    await lineUp(w, h);
    key(' ');
    await settle();
    expect(thrown()).toContainEqual({ type: 'snap' });
    stop();
    await lineUp(w, h, 'run');
    expect(hikeIds()).toEqual(['moves']);
    rec.sent.length = 0;
    const dpad = resolvePlaces(NO_PLACES, w, h, null, 'stickLeft', P, 'run').moves;
    press(dpad).up();
    await settle();
    expect(thrown()).toEqual([{ type: 'snap' }]);
  });

  it('HIKE is only the middle of the d-pad: not the run stick, not the d-pad\'s edge', async () => {
    for (const play of ['pass', 'run'] as const) {
      await lineUp(w, h, play);
      rec.sent.length = 0;
      const at = pads();
      press(at.run).up();
      await settle();
      expect(rec.sent).toEqual([]);
      // The d-pad's arms call plays (FG7): never a snap, never anything but a call.
      for (const spot of [{ x: at.moves.x, y: at.moves.y - 40 }, { x: at.moves.x - 40, y: at.moves.y }]) {
        press(spot).up();
        await settle();
      }
      expect((rec.sent as { type: string }[]).filter((i) => i.type !== 'callPlay')).toEqual([]);
      expect(hooks.play().phase).toBe('presnap');
      stop();
    }
  });
});

describe('the words and the wiring', () => {
  const sheet = (mode: 'touch' | 'keys') => controlsHelp(mode).flatMap((s) => s.rows.map((r) => `${r.action}: ${r.how}`)).join('\n');
  it('the Controls sheet and Learn to play say only tap', () => {
    expect(sheet('touch')).not.toMatch(/slingshot|pull back|throw stick|Throw control/i);
    expect(sheet('keys')).not.toMatch(/slingshot|pull back|throw stick/i);
    expect(DEFAULT_TUTORIAL.words.hikeTap).not.toMatch(/flick|slingshot|settings/i);
  });

  it('Settings, ⚙ and the tuning panel offer the choice only behind the config', () => {
    const settings = readFileSync('src/client/difficulty.ts', 'utf8'), screen = readFileSync('src/client/game/screen.ts', 'utf8');
    expect(settings).toMatch(/\(THROW_METHOD\.choose \? \[section\(\{ title: THROW_CONTROL\.heading \}/);
    expect(screen).toMatch(/\(THROW_METHOD\.choose \? \[throwControlPanel\(/);
    expect(screen).toContain('if (THROW_METHOD.choose && !opts.drill) flickTuning = mountThrowTuning(');
    expect(screen.match(/mountThrowTuning\(/g)).toHaveLength(1);
    expect(screen.match(/loadThrowControl\(/g)).toHaveLength(1);
  });
});
