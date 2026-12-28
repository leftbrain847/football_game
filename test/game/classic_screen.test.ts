/**
 * Classic as the game screen draws it is what it was before the camera presets (J: the Classic camera stays). The
 * expected shots in ../fixtures/classic_screen_before_trio.json were recorded by running `classicShots` on the screen
 * before the presets (src at 4adcd02), where the stored choices were tight, auto and wide.
 */
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG } from '../../engine/src';
import before from '../fixtures/classic_screen_before_trio.json';
import { classicShots, SIZES } from './classic_screen_shots';
import { NEXT_STORE } from '../../src/client/game/next/panel';

const WAS = { tight: 'tight', medium: 'auto', wide: 'wide' } as const;

// Next gameplay off: the shots were recorded on the plain game. On (the default), Run blocking, Run defense, At the line
// and Smarter defense each play the run differently, and the live shot follows the ball.
// The same for the run under it: recorded before the contact physics, real bodies and moves by expected points (on since 2026-12-28).
const PHYSICS = [DEFAULT_GAME_CONFIG.moves.contact, DEFAULT_GAME_CONFIG.moves.ai.ev, DEFAULT_GAME_CONFIG.run.bodies];
const shipped = PHYSICS.map((x) => x.enabled);
afterAll(() => PHYSICS.forEach((x, i) => { x.enabled = shipped[i]!; }));
beforeEach(() => {
  for (const x of PHYSICS) x.enabled = false;
  localStorage.setItem(NEXT_STORE.key, JSON.stringify({ on: false, off: [] }));
  Object.assign(window, { localStorage });
});

describe.each(Object.entries(WAS))('Classic under %s draws Classic’s %s shot, as before', (now, was) => {
  for (const [name, w, h] of SIZES) {
    it(name, async () => {
      const got = await classicShots(now, w, h);
      const want = (before as unknown as Record<string, Record<string, number[]>>)[`${was} ${name}`]!;
      expect(Object.keys(got)).toEqual(Object.keys(want));
      for (const [moment, v] of Object.entries(want)) v.forEach((n, i) => expect(got[moment]![i], `${moment} [${i}]`).toBeCloseTo(n, 5));
    });
  }
});
