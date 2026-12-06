// J (2026-12-05): "on the Oklahoma, the ball carrier spends the whole game in the top 1/4 of the screen giving minimal
// reaction time". The carry shot, run tick by tick through the moving rig as the screen draws it (not at rest), on a
// 390 x 844 phone: the Oklahoma drill and a quick-play run, steered upfield. Measured before the fix (rest fit, dial
// bottom centre) and after (the closing loop, the dial bottom right).
import { describe, expect, it } from 'vitest';
import { createPlay, DEFAULT_GAME_CONFIG, resolveConfig, step, type PlayState } from '../../engine/src';
import { DEFAULT_SCREEN, DEFAULT_TUTORIAL, lessonKeep, lessonPlay, rigVariant, shotVariant, YOU_PLAY, type CameraConfig, type ScreenBand } from '../../src/game';
import { H, runScreenCamera, type Frame } from './screen_camera_harness';

const cam = DEFAULT_SCREEN.camera;
// Before: the dial at the bottom centre, its top near 708 px; the HUD to about 110 px (the lesson card to about 175 px).
const BEFORE_GAME: ScreenBand = { top: 110 / H, bottom: 708 / H };
const BEFORE_TUT: ScreenBand = { top: 175 / H, bottom: 708 / H };
const OLD_CAM: CameraConfig = { ...cam, band: { ...cam.band, carryAt: 0.42, carryMaxY: 1, leadPerMps: 0, trimGain: 0, maxTrimM: 0 } };
// After: the controls sit in the bottom corners, so the free band runs to the bottom of the screen over them.
const AFTER_GAME: ScreenBand = { top: 110 / H, bottom: 1 };
const AFTER_TUT: ScreenBand = { top: 175 / H, bottom: 1 };

const upfield = (_k: number, s: PlayState) => (s.yac ? [{ type: 'steer' as const, x: 0, y: 1 }] : []);

function oklahoma(band: ScreenBand, c: CameraConfig, trim: boolean): Frame[] {
  const ix = DEFAULT_TUTORIAL.lessons.findIndex((l) => l.id === 'run');
  const { config, setup, lesson } = lessonPlay(DEFAULT_TUTORIAL, ix);
  const state = step(createPlay(config, setup), [{ type: 'callPlay', playId: lesson.playId }], config);
  return runScreenCamera({ config, state, band, cam: c, trim, inputs: upfield, keep: (v) => lessonKeep(lesson, v) });
}

function quickRun(band: ScreenBand, c: CameraConfig, trim: boolean, seed: number): Frame[] {
  const config = resolveConfig(DEFAULT_GAME_CONFIG, YOU_PLAY);
  const state = step(createPlay(config, { seed, down: 1, distance: 10, yardsToGoal: 70 }), [{ type: 'callPlay', playId: 'insideZone' }], config);
  return runScreenCamera({ config, state, band, cam: c, trim, inputs: upfield });
}

/** The carry's frames from 0.5 s in (the shot has turned to him): their screen heights, 0 = top. */
const carryYs = (frames: Frame[]): number[] => {
  const ys = frames.filter((f) => f.carrier).map((f) => f.carrier!.y / H);
  return ys.slice(10);
};
const share = (ys: number[], f: (y: number) => boolean) => ys.filter(f).length / Math.max(1, ys.length);
const median = (ys: number[]) => [...ys].sort((a, b) => a - b)[Math.floor(ys.length / 2)] ?? NaN;

describe('held sideways with the sideline shot on (landscapeSideline): the carrier a little behind the middle, clear of the pad and the stick', () => {
  const LW = 844, LH = 390;
  const config = resolveConfig(DEFAULT_GAME_CONFIG, YOU_PLAY);
  const side: CameraConfig = { ...cam, landscapeSideline: true };
  const xs = (c: CameraConfig) =>
    [1, 2, 3, 4].flatMap((seed) => {
      const state = step(createPlay(config, { seed, down: 1, distance: 10, yardsToGoal: 70 }), [{ type: 'callPlay', playId: 'insideZone' }], config);
      return runScreenCamera({ config, state, band: AFTER_GAME, cam: c, trim: true, inputs: upfield, screen: { w: LW, h: LH } })
        .filter((f) => f.carrier)
        .slice(10)
        .map((f) => f.carrier!.x / LW);
    });
  it('about carryAtX across while he runs, never over the pad', () => {
    const before = xs({ ...side, band: { ...side.band, carryAtX: null } });
    const after = xs(side);
    const pad = (v: number[]) => (share(v, (x) => x < 0.2) * 100).toFixed(0);
    if (process.env['CARRY_REPORT']) console.log(`sideways before: median ${(median(before) * 100).toFixed(0)}% across, ${pad(before)}% of ticks over the pad; after ${(median(after) * 100).toFixed(0)}%, ${pad(after)}%`);
    expect(after.length).toBeGreaterThan(20);
    expect(median(after)).toBeGreaterThan(0.3);
    expect(median(after)).toBeLessThan(0.55);
    // Clear of the pad (it reaches about 0.2 of the width) on every frame.
    expect(share(after, (x) => x < 0.2)).toBe(0);
  });
});

// J (2026-12-06): "Landscape should not flip to sideline cam." By default a phone held sideways keeps the shot behind
// the play: the carrier runs up the screen, across the middle (between the pad and the stick), in the lower band.
describe('held sideways by default: behind the play, the carrier up the middle', () => {
  const LW = 844, LH = 390;
  const config = resolveConfig(DEFAULT_GAME_CONFIG, YOU_PLAY);
  const frames = [1, 2, 3, 4].flatMap((seed) => {
    const state = step(createPlay(config, { seed, down: 1, distance: 10, yardsToGoal: 70 }), [{ type: 'callPlay', playId: 'insideZone' }], config);
    return runScreenCamera({ config, state, band: AFTER_GAME, cam, trim: true, inputs: upfield, screen: { w: LW, h: LH } }).filter((f) => f.carrier).slice(10);
  });
  it('the shot is behind the play at any aspect', () => {
    expect(shotVariant(cam, LW / LH)).toBe('behind');
    expect(shotVariant(cam, 390 / 844)).toBe('behind');
    expect(rigVariant(cam)).toBe('behind');
    expect(shotVariant({ ...cam, landscapeSideline: true }, LW / LH)).toBe('sideline');
    expect(rigVariant({ ...cam, landscapeSideline: true })).toBe('auto');
  });
  it('the carrier stays across the middle and low, clear of both thumbs', () => {
    expect(frames.length).toBeGreaterThan(20);
    const xs = frames.map((f) => f.carrier!.x / LW), ys = frames.map((f) => f.carrier!.y / LH);
    if (process.env['CARRY_REPORT']) console.log(`sideways behind: median ${(median(xs) * 100).toFixed(0)}% across, ${(median(ys) * 100).toFixed(0)}% down`);
    expect(share(xs, (x) => x < 0.2 || x > 0.8)).toBe(0);
    expect(median(ys)).toBeGreaterThan(0.4);
    expect(share(ys, (y) => y < 0.25)).toBeLessThan(0.05);
  });
});

describe('your carry on the moving camera: the carrier low on the screen, the field ahead of him', () => {
  const runs = {
    before: { okl: carryYs(oklahoma(BEFORE_TUT, OLD_CAM, false)), run: [1, 2, 3, 4].flatMap((s) => carryYs(quickRun(BEFORE_GAME, OLD_CAM, false, s))) },
    after: { okl: carryYs(oklahoma(AFTER_TUT, cam, true)), run: [1, 2, 3, 4].flatMap((s) => carryYs(quickRun(AFTER_GAME, cam, true, s))) },
  };
  if (process.env['CARRY_REPORT']) {
    for (const [k, r] of Object.entries(runs))
      for (const [n, ys] of Object.entries(r))
        console.log(`${k} ${n}: ${ys.length} ticks, top quarter ${(share(ys, (y) => y < 0.25) * 100).toFixed(0)}%, median ${(median(ys) * 100).toFixed(0)}% down, 50–70% ${(share(ys, (y) => y >= 0.5 && y <= 0.7) * 100).toFixed(0)}%`);
  }

  it('before: the rest fit left him high while he ran (J saw it)', () => {
    expect(runs.before.okl.length).toBeGreaterThan(25);
    expect(median(runs.before.okl)).toBeLessThan(0.4);
  });

  it('after: never in the top quarter once the shot is on him, and mostly in the lower middle', () => {
    for (const ys of [runs.after.okl, runs.after.run]) {
      expect(ys.length).toBeGreaterThan(20);
      expect(share(ys, (y) => y < 0.25)).toBe(0);
      expect(median(ys)).toBeGreaterThan(0.55);
      expect(median(ys)).toBeLessThan(0.66);
      expect(share(ys, (y) => y >= 0.48 && y <= 0.72)).toBeGreaterThan(0.85);
    }
  });
});
