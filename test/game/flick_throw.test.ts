import { describe, expect, it } from 'vitest';
import { DEFAULT_RATINGS, FLIGHT_STANDARD } from '../../engine/src';
import {
  armShare,
  controlsHelp,
  DEFAULT_FLICK_THROW,
  DEFAULT_FLICK_TUNING,
  DEFAULT_THROW_CONTROL,
  DEFAULT_THROW_DEMO,
  DEFAULT_TUTORIAL,
  demoFor,
  demoFrame,
  FLICK_TUNING_SLIDERS,
  flickGhost,
  flickMph,
  flickShare,
  flickSpeed,
  flickThrow,
  hikeSpots,
  lessonWaitsForHike,
  lessonWords,
  parseFlickTuning,
  parseThrowControl,
  reachYds,
  trimTrail,
  within,
  type Sample,
} from '../../src/game';

const C = DEFAULT_FLICK_THROW;
const T = DEFAULT_FLICK_TUNING;
/** A straight flick up the screen at `pxPerMs`, sampled every 10 ms for 200 ms, ending at `now` = 200. */
const flickAt = (pxPerMs: number): Sample[] => Array.from({ length: 21 }, (_, i) => ({ x: 0, y: -pxPerMs * i * 10, at: i * 10 }));

describe('flick to throw: the dials', () => {
  it("J's defaults (2026-12-11), each inside its slider's range", () => {
    expect(T).toEqual({ minMph: 30, maxMph: 62, slow: 0.25, fast: 2.2, carry: 0, startPx: 70 });
    expect(C.tuning).toBe(T);
    const ranges = Object.fromEntries(FLICK_TUNING_SLIDERS.map((s) => [s.key, [s.min, s.max]]));
    expect(ranges).toEqual({ minMph: [15, 45], maxMph: [45, 75], slow: [0.05, 1], fast: [0.8, 4], carry: [0, 0.6], startPx: [30, 200] });
    for (const s of FLICK_TUNING_SLIDERS) expect(T[s.key]).toBeGreaterThanOrEqual(s.min), expect(T[s.key]).toBeLessThanOrEqual(s.max);
  });

  it('a stored tuning is read back held to the ranges; anything unreadable is the default', () => {
    expect(parseFlickTuning(null)).toEqual(T);
    expect(parseFlickTuning('not json')).toEqual(T);
    expect(parseFlickTuning(JSON.stringify({ minMph: 40, maxMph: 999, slow: 'x', startPx: 10 }))).toEqual({ ...T, minMph: 40, maxMph: 75, startPx: 30 });
  });

  it('the throw control is the flick unless the slingshot is stored', () => {
    expect(DEFAULT_THROW_CONTROL).toBe('flick');
    expect(parseThrowControl(null)).toBe('flick');
    expect(parseThrowControl('junk')).toBe('flick');
    expect(parseThrowControl('sling')).toBe('sling');
  });
});

describe('flick to throw: speed, arm and reach', () => {
  it('flick speed is measured over the last 90 ms only', () => {
    // Slow for 300 ms, then fast for the last 90: the speed is the fast part's.
    const s: Sample[] = [];
    for (let t = 0; t <= 300; t += 10) s.push({ x: 0, y: -0.1 * t, at: t });
    for (let t = 310; t <= 390; t += 10) s.push({ x: 0, y: -30 - 2 * (t - 300), at: t });
    expect(flickSpeed(s, 390, C.windowMs)).toBeCloseTo(2, 6);
    expect(flickSpeed([], 0, 90)).toBe(0);
  });

  it('speed maps linearly from slow..fast onto minMph..maxMph, held at the ends', () => {
    expect(flickMph(0, T)).toBe(30);
    expect(flickMph(T.slow, T)).toBe(30);
    expect(flickMph(T.fast, T)).toBe(62);
    expect(flickMph(10, T)).toBe(62);
    expect(flickMph((T.slow + T.fast) / 2, T)).toBeCloseTo(46, 9);
    expect(flickShare((T.slow + T.fast) / 2, T)).toBeCloseTo(0.5, 9);
  });

  it("the arm scales it: only an elite arm reaches maxMph", () => {
    expect(armShare({ throwPower: C.eliteRating }, DEFAULT_RATINGS)).toBe(1);
    expect(armShare({ throwPower: 99 }, DEFAULT_RATINGS)).toBe(1);
    const neutral = armShare(undefined, DEFAULT_RATINGS), weak = armShare({ throwPower: 20 }, DEFAULT_RATINGS);
    expect(neutral).toBeLessThan(1);
    expect(weak).toBeLessThan(neutral);
    expect(flickMph(T.fast, T, neutral)).toBeLessThan(T.maxMph);
  });

  it("reach comes from the engine's flight: its calibrated range at reachMph, going as speed², as 1/gravity, and shorter in thick air", () => {
    expect(reachYds(C.reachMph, undefined)).toBeCloseTo(FLIGHT_STANDARD.rangeYds, 9);
    expect(reachYds(C.reachMph / 2, undefined)).toBeCloseTo(FLIGHT_STANDARD.rangeYds / 4, 9);
    expect(reachYds(C.reachMph, { gravityYdsPerS2: FLIGHT_STANDARD.gravity * 2 })).toBeCloseTo(FLIGHT_STANDARD.rangeYds / 2, 9);
    expect(reachYds(C.reachMph, { air: 3 })).toBeLessThan(FLIGHT_STANDARD.rangeYds);
    expect(reachYds(0, undefined)).toBe(0);
  });
});

describe('flick to throw: the throw', () => {
  const qb = { x: 26, y: 0 };

  it('a fast flick goes to where you lift', () => {
    const t = flickThrow(qb, { x: 30, y: 20 }, flickAt(2.5), 200, 1, undefined)!;
    expect(t.short).toBe(false);
    expect(t.spot.x).toBeCloseTo(30, 9);
    expect(t.spot.y).toBeCloseTo(20, 9);
    expect(t.mph).toBe(62);
    expect(t.style).toBe('bullet');
  });

  it('too slow for the distance, it falls short along the same line', () => {
    const t = flickThrow(qb, { x: 26, y: 50 }, flickAt(0.1), 200, 1, undefined)!;
    expect(t.mph).toBe(30);
    expect(t.short).toBe(true);
    expect(t.landYds).toBeCloseTo(reachYds(30, undefined), 9);
    expect(t.spot.x).toBeCloseTo(26, 9);
    expect(t.spot.y).toBeLessThan(50);
    expect(t.style).toBe('touch');
  });

  it('a weak arm falls short where an elite arm reaches', () => {
    const far = { x: 26, y: 70 };
    expect(flickThrow(qb, far, flickAt(3), 200, 1, undefined)!.short).toBe(false);
    expect(flickThrow(qb, far, flickAt(3), 200, armShare({ throwPower: 10 }, DEFAULT_RATINGS), undefined)!.short).toBe(true);
  });

  it('carry adds yards past the lift per mph over the min', () => {
    const t = flickThrow(qb, { x: 26, y: 10 }, flickAt(2.5), 200, 1, undefined, C, { ...T, carry: 0.25 })!;
    expect(t.wantYds).toBeCloseTo(10 + 0.25 * (62 - 30), 9);
    expect(t.spot.y).toBeCloseTo(18, 9);
  });

  it('a lift on the QB throws nothing', () => {
    expect(flickThrow(qb, { x: 26.2, y: 0.3 }, flickAt(2), 200, 1, undefined)).toBeNull();
  });
});

describe('flick to throw: where it sits', () => {
  it('HIKE: see-through in the middle of all three controls on every play (the slingshot ring stands in for the throw stick on its passes)', () => {
    const at = { moves: { x: 80, y: 740 }, run: { x: 308, y: 740 }, throw: { x: 195, y: 600 }, ring: { x: 190, y: 560 } };
    for (const kind of ['run', 'pass'] as const) {
      const f = hikeSpots(kind, 'flick', at);
      expect(f).toEqual([
        { id: 'moves', centre: at.moves, r: C.hike.movesR },
        { id: 'run', centre: at.run, r: C.hike.stickR },
        { id: 'throw', centre: at.throw, r: T.startPx },
      ]);
    }
    expect(hikeSpots('pass', 'sling', at)[2]).toEqual({ id: 'throw', centre: at.ring, r: C.hike.slingR });
    expect(hikeSpots('run', 'sling', at)[2]).toEqual({ id: 'throw', centre: at.throw, r: T.startPx });
    expect(hikeSpots('pass', 'flick', at, C, { ...T, startPx: 120 })[2]!.r).toBe(120);
    expect(within({ x: 308, y: 809 }, at.run, 70)).toBe(true);
    expect(within({ x: 308, y: 811 }, at.run, 70)).toBe(false);
  });

  it('the trail keeps the recent samples (at least two)', () => {
    const s: Sample[] = [{ x: 0, y: 0, at: 0 }, { x: 0, y: 1, at: 100 }, { x: 0, y: 2, at: 500 }];
    trimTrail(s, 500, 360);
    expect(s.map((p) => p.at)).toEqual([100, 500]);
  });
});

describe('Learn to play with the flick', () => {
  const [throwLesson, , , run] = DEFAULT_TUTORIAL.lessons;

  it('throwing lessons wait for HIKE with the flick; the run and the slingshot snap at once', () => {
    expect(lessonWaitsForHike(throwLesson!, 'flick')).toBe(true);
    expect(lessonWaitsForHike(throwLesson!, 'sling')).toBe(false);
    expect(lessonWaitsForHike(run!, 'flick')).toBe(false);
  });

  it('teaches the flick: HIKE, flick from the QB, lift = aim, speed = power, and names the Slingshot setting', () => {
    const W = DEFAULT_TUTORIAL.words;
    expect(W.hikeFlick).toMatch(/HIKE/);
    expect(W.hikeFlick).toMatch(/flick from the throw stick/);
    // One line says the controls can be moved.
    expect(W.hikePlace).toMatch(/move the controls in Settings/);
    expect(W.hikeFlick).toMatch(/lift = aim/);
    expect(W.hikeFlick).toMatch(/speed = power/);
    expect(W.hikeFlick).toMatch(/Slingshot/);
    expect(lessonWords(throwLesson!, 'flick').hint.touch).toMatch(/[Ff]lick/);
    expect(lessonWords(throwLesson!, 'sling').hint).toBe(throwLesson!.hint);
    expect(lessonWords(run!, 'flick').hint).toBe(run!.hint);
  });

  it("the flick's demo: a quick flick to the dot with no hold before the lift, and its own words", () => {
    const d = demoFor(DEFAULT_THROW_DEMO, true);
    expect(d.phases.hold).toBe(0);
    expect(d.phases.pull).toBeLessThan(DEFAULT_THROW_DEMO.phases.pull);
    expect(d.words.pull).toMatch(/[Ff]lick/);
    expect(d.words.skip).toBe(DEFAULT_THROW_DEMO.words.skip);
    expect(demoFor(DEFAULT_THROW_DEMO, false)).toBe(DEFAULT_THROW_DEMO);
    // Through the flick the thumb goes straight from the start to the dot; it never holds.
    expect(demoFrame(d.phases.place + d.phases.pull - 1, d).phase).toBe('pull');
    expect(demoFrame(d.phases.place + d.phases.pull + 1, d).phase).toBe('fly');
    expect(flickGhost({ x: 0, y: 100 }, { x: 40, y: 0 }, 0.5)).toEqual({ x: 20, y: 50 });
  });
});

describe('the Controls sheet with the flick', () => {
  const words = (c: 'flick' | 'sling') => controlsHelp('touch', undefined, undefined, undefined, { throwControl: c }).flatMap((s) => s.rows.map((r) => `${r.action}: ${r.how}`)).join('\n');
  it('explains the flick by default and the slingshot when chosen', () => {
    expect(words('flick')).toMatch(/[Ff]lick toward the spot/);
    expect(words('flick')).toMatch(/flick from the throw stick/);
    expect(words('flick')).toMatch(/Controls layout/);
    expect(words('flick')).toMatch(/Throw control/);
    expect(words('sling')).toMatch(/Pull back anywhere/);
    expect(controlsHelp('touch').flatMap((s) => s.rows.map((r) => r.how)).join('\n')).toMatch(/[Ff]lick toward the spot/);
  });
});
