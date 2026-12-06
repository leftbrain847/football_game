// J (2026-12-06): "ball should always be in the middle of the screen with camera rotation keeping that 1 and downfield 2
// as priorities" and "camera zooms too far in post-handoff leaving no view or reaction time on side attacking
// defenders". The game screen's camera run tick by tick through the moving rig as the screen draws it (not at rest), on
// a 390 x 844 phone: the Oklahoma drill, quick-play runs steered upfield and passes the engine's QB throws.
// Measured on main before (the carrier held low, `carryAt`, the carry shot ±1 yd): the ball a median 63 px from the
// middle (p90 125; carried 84 / 144; in the air 65 / 102), about 6 yd of field across the screen at the carrier, 53% of
// the defenders within 10 yd of him on the screen. After: see the bounds below (CAMERA_REPORT=1 prints them).
import { describe, expect, it } from 'vitest';
import { createPlay, DEFAULT_GAME_CONFIG, resolveConfig, step, type PlayState } from '../../engine/src';
import { DEFAULT_SCREEN, DEFAULT_TUTORIAL, lessonKeep, lessonPlay, rigVariant, shotVariant, YOU_PLAY, type CameraConfig, type ScreenBand } from '../../src/game';
import { H, runScreenCamera, W, type Frame } from './screen_camera_harness';

const cam = DEFAULT_SCREEN.camera;
const GAME: ScreenBand = { top: 110 / H, bottom: 1 };
const TUT: ScreenBand = { top: 175 / H, bottom: 1 };

const upfield = (_k: number, s: PlayState) => (s.yac ? [{ type: 'steer' as const, x: 0, y: 1 }] : []);
const q = (a: number[], p: number) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))] ?? NaN;
const share = (a: number[], f: (v: number) => boolean) => a.filter(f).length / Math.max(1, a.length);

function oklahoma(c: CameraConfig): Frame[] {
  const ix = DEFAULT_TUTORIAL.lessons.findIndex((l) => l.id === 'run');
  const { config, setup, lesson } = lessonPlay(DEFAULT_TUTORIAL, ix);
  const state = step(createPlay(config, setup), [{ type: 'callPlay', playId: lesson.playId }], config);
  return runScreenCamera({ config, state, band: TUT, cam: c, inputs: upfield, keep: (v) => lessonKeep(lesson, v) });
}

function snap(playId: string, seed: number, you: boolean, c: CameraConfig, screen?: { w: number; h: number }): Frame[] {
  const config = you ? resolveConfig(DEFAULT_GAME_CONFIG, YOU_PLAY) : resolveConfig(DEFAULT_GAME_CONFIG);
  const state = step(createPlay(config, { seed, down: 1, distance: 10, yardsToGoal: 70 }), [{ type: 'callPlay', playId }], config);
  return runScreenCamera({ config, state, band: GAME, cam: c, dotsInFrame: true, ...(you ? { inputs: upfield } : {}), ...(screen ? { screen } : {}) });
}

const SEEDS = [1, 2, 3, 4, 5, 6];
const off = (f: Frame, w = W, h = H) => Math.hypot(f.ball.x - w / 2, f.ball.y - h / 2);

describe('the ball in the middle of the screen, the field round the carrier in view', () => {
  const runs = [oklahoma(cam), ...SEEDS.flatMap((s) => ['insideZone', 'outsideZone', 'toss'].map((p) => snap(p, s, true, cam)))];
  const passes = SEEDS.flatMap((s) => ['slants', 'fourVerticals', 'mesh'].map((p) => snap(p, s, false, cam)));
  const all = [...runs, ...passes].flat();
  const carried = all.filter((f) => f.carrier);
  const inAir = passes.flat().filter((f) => f.view.ball.status === 'inFlight');
  const near = carried.flatMap((f) => f.near);
  const report = {
    ball: { med: q(all.map((f) => off(f)), 0.5), p90: q(all.map((f) => off(f)), 0.9) },
    carried: { med: q(carried.map((f) => off(f)), 0.5), p90: q(carried.map((f) => off(f)), 0.9) },
    inAir: { med: q(inAir.map((f) => off(f)), 0.5), p90: q(inAir.map((f) => off(f)), 0.9) },
    acrossYds: { p10: q(carried.map((f) => f.acrossYds), 0.1), med: q(carried.map((f) => f.acrossYds), 0.5), p90: q(carried.map((f) => f.acrossYds), 0.9) },
    nearOnScreen: share(near.map((n) => (n.on ? 1 : 0)), (v) => v === 1),
  };
  if (process.env['CAMERA_REPORT']) console.log(JSON.stringify({ frames: all.length, nCarried: carried.length, nInAir: inAir.length, nNear: near.length, ...report }));

  it('the ball sits in the middle: before the throw, in the air and carried', () => {
    expect(all.length).toBeGreaterThan(1000);
    expect(inAir.length).toBeGreaterThan(50);
    expect(report.ball.med).toBeLessThan(10);
    expect(report.ball.p90).toBeLessThan(40);
    expect(report.carried.med).toBeLessThan(20);
    expect(report.carried.p90).toBeLessThan(50);
    expect(report.inAir.p90).toBeLessThan(70);
  });

  it('after the handoff the shot is wide enough to see who is closing from the side', () => {
    expect(carried.length).toBeGreaterThan(300);
    expect(report.acrossYds.p10).toBeGreaterThan(18);
    expect(report.nearOnScreen).toBeGreaterThan(0.97);
  });

  it('downfield runs up the screen: the camera turns toward the ball near a sideline, never more than 30 degrees', () => {
    const tilt = all.map((f) => (Math.atan2(Math.abs(f.up.x - f.ball.x), f.ball.y - f.up.y) * 180) / Math.PI);
    if (process.env['CAMERA_REPORT']) console.log(`downfield off vertical: median ${q(tilt, 0.5).toFixed(1)} deg, max ${Math.max(...tilt).toFixed(1)}`);
    expect(all.every((f) => f.up.y < f.ball.y)).toBe(true);
    expect(Math.max(...tilt)).toBeLessThan(30);
  });
});

describe('held sideways with the sideline shot on (landscapeSideline): the carrier a little behind the middle, clear of the pad and the stick', () => {
  const LW = 844, LH = 390;
  const side: CameraConfig = { ...cam, landscapeSideline: true };
  const xs = [1, 2, 3, 4].flatMap((seed) => snap('insideZone', seed, true, side, { w: LW, h: LH }).filter((f) => f.carrier).slice(10).map((f) => f.carrier!.x / LW));
  it('about carryAtX across while he runs, never over the pad', () => {
    expect(xs.length).toBeGreaterThan(20);
    expect(q(xs, 0.5)).toBeGreaterThan(0.3);
    expect(q(xs, 0.5)).toBeLessThan(0.55);
    // Clear of the pad (it reaches about 0.2 of the width) on every frame.
    expect(share(xs, (x) => x < 0.2)).toBe(0);
  });
});

// J (2026-12-06): "Landscape should not flip to sideline cam." By default a phone held sideways keeps the shot behind
// the play, and the ball in the middle like any other shot.
describe('held sideways by default: behind the play, the ball in the middle', () => {
  const LW = 844, LH = 390;
  const frames = [1, 2, 3, 4].flatMap((seed) => snap('insideZone', seed, true, cam, { w: LW, h: LH }));
  it('the shot is behind the play at any aspect', () => {
    expect(shotVariant(cam, LW / LH)).toBe('behind');
    expect(shotVariant(cam, 390 / 844)).toBe('behind');
    expect(rigVariant(cam)).toBe('behind');
    expect(shotVariant({ ...cam, landscapeSideline: true }, LW / LH)).toBe('sideline');
    expect(rigVariant({ ...cam, landscapeSideline: true })).toBe('auto');
  });
  it('the ball stays in the middle, between the pad and the stick', () => {
    expect(frames.length).toBeGreaterThan(20);
    const d = frames.map((f) => off(f, LW, LH));
    if (process.env['CAMERA_REPORT']) console.log(`sideways: ball median ${q(d, 0.5).toFixed(0)} px from the middle, p90 ${q(d, 0.9).toFixed(0)}`);
    expect(q(d, 0.5)).toBeLessThan(15);
    expect(share(frames.map((f) => f.ball.x / LW), (x) => x < 0.25 || x > 0.75)).toBe(0);
  });
});
