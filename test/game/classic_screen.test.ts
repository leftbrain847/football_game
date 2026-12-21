/**
 * Classic as the game screen draws it is what it was before the camera presets (J: the Classic camera stays). The
 * expected shots in ../fixtures/classic_screen_before_trio.json were recorded by running `classicShots` on the screen
 * before the presets (src at 4adcd02), where the stored choices were tight, auto and wide.
 */
import { describe, expect, it } from 'vitest';
import before from '../fixtures/classic_screen_before_trio.json';
import { classicShots, SIZES } from './classic_screen_shots';

const WAS = { tight: 'tight', medium: 'auto', wide: 'wide' } as const;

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
