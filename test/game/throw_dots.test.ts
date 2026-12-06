// J (2026-12-05): "the throw target spots go off camera. This is an issue with the camera/throw engine" (short slants in
// the tutorial). The catch dots, drawn every frame until the throw on the moving rig as the screen runs it, on a 390 x 844
// phone: the tutorial's read lesson (slants, one corner) and a quick-play slants against the full defense.
import { describe, expect, it } from 'vitest';
import { createPlay, DEFAULT_GAME_CONFIG, resolveConfig, step } from '../../engine/src';
import { DEFAULT_TUTORIAL, lessonKeep, lessonPlay, YOU_PLAY, type ScreenBand } from '../../src/game';
import { H, runScreenCamera, W, type Frame } from './screen_camera_harness';

const GAME: ScreenBand = { top: 110 / H, bottom: 1 };
const TUT: ScreenBand = { top: 175 / H, bottom: 1 };
// A dot's ring is about 14 px across: on screen means its middle at least this far inside every edge.
const INSET = 7;

function slantsLesson(dotsInFrame: boolean, lessonDots: boolean): Frame[] {
  const ix = DEFAULT_TUTORIAL.lessons.findIndex((l) => l.id === 'read');
  const { config, setup, lesson } = lessonPlay(DEFAULT_TUTORIAL, ix);
  const state = step(createPlay(config, setup), [{ type: 'callPlay', playId: lesson.playId }], config);
  // Before the fix the screen kept the lesson's dots through `keep`; now they go in as `catchPoints` in every mode.
  return runScreenCamera({ config, state, band: TUT, dotsInFrame, keep: (v) => lessonKeep(lesson, v), ...(lessonDots ? { keepDots: true } : {}), maxTicks: 60 });
}

function slantsGame(dotsInFrame: boolean, seed: number): Frame[] {
  const config = resolveConfig(DEFAULT_GAME_CONFIG, YOU_PLAY);
  const state = step(createPlay(config, { seed, down: 1, distance: 10, yardsToGoal: 60 }), [{ type: 'callPlay', playId: 'slants' }], config);
  return runScreenCamera({ config, state, band: GAME, dotsInFrame, maxTicks: 60 });
}

const off = (frames: Frame[]) => {
  const withDots = frames.filter((f) => f.dots.length > 0);
  const bad = withDots.filter((f) => f.dots.some((d) => d.x < INSET || d.x > W - INSET || d.y < INSET || d.y > H - INSET));
  return { frames: withDots.length, off: bad.length };
};

describe('catch dots stay on the screen until the throw', () => {
  const before = { lesson: off(slantsLesson(false, true)), game: [1, 2, 3].map((s) => off(slantsGame(false, s))) };
  const after = { lesson: off(slantsLesson(true, false)), game: [1, 2, 3].map((s) => off(slantsGame(true, s))) };
  if (process.env['DOTS_REPORT']) console.log(JSON.stringify({ before, after }));

  it('every dot on screen on every frame before the throw', () => {
    expect(after.lesson.frames).toBeGreaterThan(10);
    expect(after.lesson.off).toBe(0);
    for (const g of after.game) {
      expect(g.frames).toBeGreaterThan(10);
      expect(g.off).toBe(0);
    }
  });
});
