import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, DEFAULT_RATINGS, FLIGHT_STANDARD, resolveConfig } from '../../engine/src';
import { rangeYds as engineRange, speedRangeYds } from '../../engine/src/sim/flight';
import { armTopSpeed, inputBallSpeed } from '../../engine/src/sim/throwBall';
import { inputOf, LogWriter, PLAY_COLUMNS, PLAY_LOG, type PlayColumn } from '../../src/league';
import {
  controlsHelp,
  DEFAULT_FLICK_THROW,
  DEFAULT_FLICK_TUNING,
  DEFAULT_THROW_CONTROL,
  DEFAULT_THROW_DEMO,
  DEFAULT_TUTORIAL,
  demoFor,
  demoFrame,
  FLICK_TUNING_SLIDERS,
  flickArmOf,
  flickGhost,
  flickMph,
  flickRelease,
  type FlickOutcome,
  type FlickRelease,
  hikeTapped,
  presnapPress,
  saneTuning,
  topMph,
  flickShare,
  flickSpeed,
  flickThrow,
  hikeSpots,
  lessonHikeWords,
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
const ELITE = flickArmOf({ throwPower: C.eliteRating }, DEFAULT_RATINGS);
const NEUTRAL = flickArmOf(undefined, DEFAULT_RATINGS);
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

  it('the throw control is tap unless the flick or the slingshot is stored', () => {
    expect(DEFAULT_THROW_CONTROL).toBe('tap');
    expect(parseThrowControl(null)).toBe('tap');
    expect(parseThrowControl('junk')).toBe('tap');
    expect(parseThrowControl('flick')).toBe('flick');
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

  it('the arm scales the top speed only, linearly: only an elite arm reaches maxMph, and the slowest flick stays minMph', () => {
    expect(ELITE.factor).toBe(ELITE.elite);
    expect(topMph(T, ELITE)).toBe(T.maxMph);
    expect(topMph(T, flickArmOf({ throwPower: 99 }, DEFAULT_RATINGS))).toBe(T.maxMph);
    expect(NEUTRAL.factor).toBe(1);
    expect(topMph(T, NEUTRAL)).toBeCloseTo(T.maxMph / NEUTRAL.elite, 9);
    const weak = flickArmOf({ throwPower: 20 }, DEFAULT_RATINGS);
    expect(topMph(T, weak)).toBeLessThan(topMph(T, NEUTRAL));
    expect(flickMph(0, T, weak)).toBe(T.minMph);
    expect(flickMph(T.fast, T, NEUTRAL)).toBeLessThan(T.maxMph);
    // Never below the slowest flick, however weak the arm.
    expect(topMph(T, { factor: 0.01, elite: 1.2 })).toBe(T.minMph);
  });

  it("reach is the engine's range: a full flick from a neutral arm reaches rangeYds, from an elite arm the elite range; linear in speed", () => {
    expect(reachYds(flickMph(T.fast, T, NEUTRAL), undefined, T, NEUTRAL)).toBeCloseTo(FLIGHT_STANDARD.rangeYds, 9);
    expect(reachYds(flickMph(T.fast, T, ELITE), undefined, T, ELITE)).toBeCloseTo(FLIGHT_STANDARD.rangeYds * ELITE.elite, 9);
    // Where the engine caps a throw (any gravity but the standard) the full flick reaches exactly that cap.
    const low = { gravityYdsPerS2: 5 };
    for (const arm of [NEUTRAL, ELITE]) expect(reachYds(flickMph(T.fast, T, arm), low, T, arm)).toBeCloseTo(engineRange(arm.factor, low), 9);
    const full = reachYds(T.maxMph, undefined, T, ELITE);
    expect(reachYds(T.maxMph / 2, undefined, T, ELITE)).toBeCloseTo(full / 2, 9);
    expect(reachYds(T.maxMph, { air: 3 }, T, ELITE)).toBeLessThan(full);
    expect(reachYds(0, undefined, T, ELITE)).toBe(0);
  });

  it('a tuning with slow above fast is made usable (fast just above slow)', () => {
    const t = saneTuning({ ...T, slow: 1, fast: 0.8 });
    expect(t.fast).toBeCloseTo(1 + C.minSpeedGap, 9);
    expect(parseFlickTuning(JSON.stringify({ slow: 1, fast: 0.8 })).fast).toBeCloseTo(1 + C.minSpeedGap, 9);
    expect(flickShare(0.9, t)).toBe(0);
    expect(flickShare(2, t)).toBe(1);
  });
});

describe('flick to throw: the throw', () => {
  const qb = { x: 26, y: 0 };

  it('a fast flick goes to where you lift', () => {
    const t = flickThrow(qb, { x: 30, y: 20 }, flickAt(2.5), 200, ELITE, undefined)!;
    expect(t.short).toBe(false);
    expect(t.spot.x).toBeCloseTo(30, 9);
    expect(t.spot.y).toBeCloseTo(20, 9);
    expect(t.mph).toBe(62);
    expect(t.style).toBe('bullet');
  });

  it('too slow for the distance, it falls short along the same line', () => {
    const t = flickThrow(qb, { x: 26, y: 50 }, flickAt(0.1), 200, ELITE, undefined)!;
    expect(t.mph).toBe(30);
    expect(t.short).toBe(true);
    expect(t.landYds).toBeCloseTo(reachYds(30, undefined, T, ELITE), 9);
    expect(t.spot.x).toBeCloseTo(26, 9);
    expect(t.spot.y).toBeLessThan(50);
    expect(t.style).toBe('touch');
  });

  it("a weak arm falls short where an elite arm reaches (each at its engine range)", () => {
    const weak = flickArmOf({ throwPower: 10 }, DEFAULT_RATINGS);
    const far = { x: 26, y: (FLIGHT_STANDARD.rangeYds * (weak.factor + ELITE.factor)) / 2 };
    expect(flickThrow(qb, far, flickAt(3), 200, ELITE, undefined)!.short).toBe(false);
    const w = flickThrow(qb, far, flickAt(3), 200, weak, undefined)!;
    expect(w.short).toBe(true);
    expect(w.landYds).toBeCloseTo(FLIGHT_STANDARD.rangeYds * weak.factor, 9);
  });

  it('carry adds yards past the lift per mph over the min', () => {
    const t = flickThrow(qb, { x: 26, y: 10 }, flickAt(2.5), 200, ELITE, undefined, C, { ...T, carry: 0.25 })!;
    expect(t.wantYds).toBeCloseTo(10 + 0.25 * (62 - 30), 9);
    expect(t.spot.y).toBeCloseTo(18, 9);
  });

  it('a lift on the QB throws nothing', () => {
    expect(flickThrow(qb, { x: 26.2, y: 0.3 }, flickAt(2), 200, ELITE, undefined)).toBeNull();
  });
});

describe('flick to throw: what a release does', () => {
  const qb = { x: 26, y: 0 };
  const snap = { radiusYds: 3, perYd: 0.1 };
  const dots = [
    { receiverId: 'WR1', at: { x: 30, y: 20 }, open: 1 },
    { receiverId: 'RB', at: { x: 22, y: -3 }, open: 1 },
  ];
  const rel = (lift: { x: number; y: number } | null, o: Partial<FlickRelease> = {}): FlickOutcome =>
    flickRelease({ start: { x: 200, y: 600 }, end: { x: 200, y: 400 }, lift, qb, samples: flickAt(2.5), now: 200, arm: ELITE, flight: undefined, dots, snap, ...o });

  it('a tap or a rest on the throw stick throws nothing; a lift on the QB neither', () => {
    expect(rel({ x: 30, y: 20 }, { end: { x: 205, y: 590 } })).toEqual({ kind: 'none' });
    expect(rel({ x: 26.2, y: 0.3 })).toEqual({ kind: 'none' });
  });

  it('off the field: a hint, no throw', () => {
    expect(rel(null)).toEqual({ kind: 'hint', words: C.words.offField });
  });

  it('forward: a throw to a dot it lands near (not when short), else to the spot', () => {
    const toDot = rel({ x: 30.5, y: 21 });
    expect(toDot.kind === 'throw' && toDot.receiverId).toBe('WR1');
    const open = rel({ x: 10, y: 30 });
    expect(open.kind).toBe('throwAt');
    const short = rel({ x: 30, y: 60 }, { samples: flickAt(0.05), dots: [{ receiverId: 'WR1', at: { x: 30, y: 60 }, open: 1 }] });
    // Slow: it can't reach 60 yd, so the dot there doesn't take it.
    expect(short.kind).toBe('throwAt');
    expect(short.kind === 'throwAt' && short.throw.short).toBe(true);
  });

  it('a little behind the QB pitches back to a dot near the lift; clearly behind with no one there throws it away; a little behind with no one, a hint', () => {
    const pitch = rel({ x: 23, y: -2 });
    expect(pitch).toEqual({ kind: 'throw', receiverId: 'RB', style: 'touch', land: dots[1]!.at, throw: null });
    expect(rel({ x: 40, y: -1.5 })).toEqual({ kind: 'hint', words: C.words.noOneBack });
    expect(rel({ x: 40, y: -C.back.awayYds - 1 })).toEqual({ kind: 'away' });
  });

  it('HIKE: a press that barely moved snaps on the lift, however long, until a long press (which places the control)', () => {
    expect(hikeTapped(100, 0, 600)).toBe(true);
    expect(hikeTapped(400, 3, 600)).toBe(true);
    expect(hikeTapped(599, C.tapMovePx, 600)).toBe(true);
    expect(hikeTapped(600, 0, 600)).toBe(false);
    expect(hikeTapped(100, C.tapMovePx + 1, 600)).toBe(false);
  });

  it('before the snap a receiver under the thumb wins over HIKE when nearer than its centre (a slot or the back inside the throw stick opens his routes)', () => {
    // On the back, 40 px from the throw stick's centre (the QB): his routes.
    expect(presnapPress(3, 40, false)).toBe('receiver');
    // On HIKE's centre with the back 30 px away (inside his pick radius): HIKE.
    expect(presnapPress(30, 2, false)).toBe('hike');
    expect(presnapPress(null, 20, true)).toBe('hike');
    expect(presnapPress(10, null, false)).toBe('receiver');
    expect(presnapPress(null, null, true)).toBe('unpick');
    expect(presnapPress(null, null, false)).toBe('other');
  });
});

describe('flick to throw: where it sits', () => {
  it('HIKE: on a pass in the middle of the throw control only (J, 2026-12-12; the slingshot ring stands in for it); on a run in the middle of all three', () => {
    const at = { moves: { x: 80, y: 740 }, run: { x: 308, y: 740 }, throw: { x: 195, y: 600 }, ring: { x: 190, y: 560 } };
    expect(hikeSpots('run', 'flick', at)).toEqual([
      { id: 'moves', centre: at.moves, r: C.hike.movesR },
      { id: 'run', centre: at.run, r: C.hike.stickR },
      { id: 'throw', centre: at.throw, r: T.startPx },
    ]);
    expect(hikeSpots('pass', 'flick', at)).toEqual([{ id: 'throw', centre: at.throw, r: T.startPx }]);
    expect(hikeSpots('pass', 'sling', at)).toEqual([{ id: 'throw', centre: at.ring, r: C.hike.slingR }]);
    expect(hikeSpots('run', 'sling', at)[2]).toEqual({ id: 'throw', centre: at.throw, r: T.startPx });
    expect(hikeSpots('pass', 'flick', at, C, { ...T, startPx: 120 })[0]!.r).toBe(120);
    expect(within({ x: 308, y: 809 }, at.run, 70)).toBe(true);
    expect(within({ x: 308, y: 811 }, at.run, 70)).toBe(false);
  });

  it('the homepage clip snaps by tapping a see-through HIKE (there is no other Hike button)', () => {
    const clip = JSON.parse(readFileSync('demo/clip.json', 'utf8')) as { steps: { tap?: string }[] };
    const taps = clip.steps.map((s) => s.tap).filter((t): t is string => !!t);
    expect(taps).not.toContain('.hike');
    const at = { moves: { x: 0, y: 0 }, run: { x: 0, y: 0 }, throw: { x: 0, y: 0 }, ring: null };
    const ids = hikeSpots('run', 'flick', at).map((k) => `.hike-spot-${k.id}`);
    expect(taps.some((t) => ids.includes(t))).toBe(true);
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

  it('the waiting hint (also put back after placing the controls in a lesson): the flick, then the controls, then HIKE', () => {
    const W = DEFAULT_TUTORIAL.words;
    expect(lessonHikeWords(0, false, W)).toBe(W.hikeFlick);
    expect(lessonHikeWords(1, false, W)).toBe(W.hikePlace);
    expect(lessonHikeWords(2, false, W)).toBe(W.hike);
    expect(lessonHikeWords(0, true, W)).toBe(W.hike);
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
    const d = demoFor(DEFAULT_THROW_DEMO, 'flick');
    expect(d.phases.hold).toBe(0);
    expect(d.phases.pull).toBeLessThan(DEFAULT_THROW_DEMO.phases.pull);
    expect(d.words.pull).toMatch(/[Ff]lick/);
    expect(d.words.skip).toBe(DEFAULT_THROW_DEMO.words.skip);
    expect(demoFor(DEFAULT_THROW_DEMO, 'sling')).toBe(DEFAULT_THROW_DEMO);
    // Through the flick the thumb goes straight from the start to the dot; it never holds.
    expect(demoFrame(d.phases.place + d.phases.pull - 1, d).phase).toBe('pull');
    expect(demoFrame(d.phases.place + d.phases.pull + 1, d).phase).toBe('fly');
    expect(flickGhost({ x: 0, y: 100 }, { x: 40, y: 0 }, 0.5)).toEqual({ x: 20, y: 50 });
  });
});

describe('the Controls sheet with the flick', () => {
  const words = (c: 'tap' | 'flick' | 'sling') => controlsHelp('touch', undefined, undefined, undefined, { throwControl: c }).flatMap((s) => s.rows.map((r) => `${r.action}: ${r.how}`)).join('\n');
  it('explains the flick by default and the slingshot when chosen', () => {
    expect(words('flick')).toMatch(/[Ff]lick toward the spot/);
    expect(words('flick')).toMatch(/flick from the throw stick/);
    expect(words('flick')).toMatch(/Controls layout/);
    expect(words('flick')).toMatch(/Throw control/);
    expect(words('sling')).toMatch(/Pull back anywhere/);
    expect(controlsHelp('touch').flatMap((s) => s.rows.map((r) => r.how)).join('\n')).toMatch(/Tap the field/);
    expect(words('tap')).toMatch(/[Hh]old your finger down/);
  });
});

describe('flick to throw: its speed is the ball speed (12b)', () => {
  const CFG = resolveConfig(DEFAULT_GAME_CONFIG);
  const arm = (r: number | undefined) => flickArmOf(r === undefined ? undefined : { throwPower: r }, DEFAULT_RATINGS, C, CFG);
  const qb = { x: 26, y: 0 };
  const stone = (r: number) => ({ ratings: { throwPower: r } }) as never;

  it("takes its top from the engine's armTopSpeed, in mph, and never below minMph", () => {
    for (const r of [20, 50, 90]) {
      const a = arm(r);
      expect(a.engine!.topYdsPerS).toBe(armTopSpeed(stone(r), CFG));
      expect(topMph(T, a)).toBeCloseTo(Math.max(T.minMph, (armTopSpeed(stone(r), CFG) * 3600) / 1760), 9);
    }
    // No config known: the older rule, no speed sent.
    expect(flickThrow(qb, { x: 26, y: 20 }, flickAt(3), 200, ELITE, undefined)!.speedYdsPerS).toBeUndefined();
  });

  it('sends the flick mph x 1760/3600, finite; a hard flick is the arm top, which the engine would hold anyway', () => {
    const a = arm(70);
    const hard = flickThrow(qb, { x: 26, y: 20 }, flickAt(10), 200, a, undefined)!;
    expect(hard.speedYdsPerS).toBeCloseTo((hard.mph * 1760) / 3600, 12);
    expect(hard.speedYdsPerS).toBeLessThanOrEqual(a.engine!.topYdsPerS + 1e-9);
    expect(inputBallSpeed(stone(70), hard.speedYdsPerS, CFG)).toBeCloseTo(Math.min(hard.speedYdsPerS!, a.engine!.topYdsPerS), 9);
    const soft = flickThrow(qb, { x: 26, y: 20 }, flickAt(0.1), 200, a, undefined)!;
    expect(soft.speedYdsPerS).toBeLessThan(hard.speedYdsPerS!);
    expect(Number.isFinite(soft.speedYdsPerS)).toBe(true);
  });

  it("reach follows the engine's speedRangeYds: a soft flick falls short, a hard one reaches the arm's range", () => {
    const a = arm(70);
    const far = { x: 26, y: 40 };
    const soft = flickThrow(qb, far, flickAt(0.1), 200, a, undefined)!;
    expect(soft.short).toBe(true);
    expect(soft.landYds).toBeCloseTo(speedRangeYds(a.factor, Math.max(a.engine!.minYdsPerS, soft.speedYdsPerS!), a.engine!.topYdsPerS, a.engine!.rangePower, undefined), 9);
    const hard = flickThrow(qb, far, flickAt(10), 200, a, undefined)!;
    expect(hard.landYds).toBeCloseTo(Math.min(40, FLIGHT_STANDARD.rangeYds * a.factor), 9);
    expect(reachYds(topMph(T, a), undefined, T, a)).toBeCloseTo(FLIGHT_STANDARD.rangeYds * a.factor, 9);
    // The reach the screen shows is what the engine will allow for the speed it is sent.
    expect(soft.landYds).toBeLessThan(hard.landYds);
  });

  it('a release carries the speed on the input it sends; Infinity or NaN is never sent', () => {
    const a = arm(70);
    const rel = (samples: Sample[]): FlickRelease => ({ start: { x: 0, y: 0 }, end: { x: 0, y: -100 }, lift: { x: 26, y: 20 }, qb, samples, now: 200, arm: a, flight: undefined, dots: [], snap: { maxYds: 0, minYds: 0 } as never });
    const out = flickRelease(rel(flickAt(1.5)));
    expect(out.kind).toBe('throwAt');
    const speed = (out as { speedYdsPerS?: number }).speedYdsPerS;
    expect(Number.isFinite(speed)).toBe(true);
    expect(speed).toBeGreaterThan(0);
    // Garbage in the thumb's samples (NaN, Infinity) never becomes a speed.
    for (const bad of [NaN, Infinity, -Infinity]) {
      const samples = flickAt(1.5).map((p, i, all) => (i === all.length - 1 ? { ...p, y: bad } : p));
      const o = flickRelease(rel(samples)) as { speedYdsPerS?: number };
      expect(o.speedYdsPerS === undefined || (Number.isFinite(o.speedYdsPerS) && o.speedYdsPerS > 0)).toBe(true);
    }
  });

  it('the recorded input replays identically: the flick speed survives the play log bit for bit', () => {
    const a = arm(70);
    const ft = flickThrow(qb, { x: 26, y: 20 }, flickAt(1.337), 200, a, undefined)!;
    const input = { type: 'throwAt' as const, x: ft.spot.x, y: ft.spot.y, style: ft.style, speedYdsPerS: ft.speedYdsPerS! };
    const w = new LogWriter();
    w.game({ seed: 0, home: 'h', away: 'a', engine: [{}], schema: PLAY_LOG.schema, engineVersion: PLAY_LOG.engineVersion });
    const row = Object.fromEntries(PLAY_COLUMNS.map((c) => [c.id, 0])) as Record<PlayColumn, number>;
    const k = w.play(row);
    w.input(k, 24, input);
    const back = inputOf(w.wh, w.wh.inputs[w.wh.inputs.length - 1]!);
    expect(back.tick).toBe(24);
    expect(back.input).toEqual(input);
  });
});
