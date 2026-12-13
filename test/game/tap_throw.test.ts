import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { DEFAULT_TAP_THROW as C, dotUnder, tapHold, tapRelease, tapThrowInput, type TapDot } from '../../src/game/tap_throw';
import { groundAt } from '../../src/client/game/ground_at';
import { toWorld } from '../../src/game/frame';
import { DEFAULT_TUTORIAL, lessonHikeWords, lessonWaitsForHike, lessonWords } from '../../src/game/tutorial';
import { demoFor, DEFAULT_THROW_DEMO } from '../../src/game/throw_demo';

describe('the tap gesture', () => {
  it('a hold throws its bullet at the threshold, before any lift; a drift is no tap', () => {
    expect(tapHold(C.holdMs - 1, 0, C)).toBe('wait');
    expect(tapHold(C.holdMs, 0, C)).toBe('bullet');
    expect(tapHold(C.holdMs + 500, C.slopPx, C)).toBe('bullet');
    expect(tapHold(50, C.slopPx + 1, C)).toBe('cancel');
    expect(tapHold(C.holdMs + 50, C.slopPx + 1, C)).toBe('cancel');
  });
  it('a quick lift is a touch pass at once; a drag throws nothing; a bullet already thrown is not thrown again', () => {
    expect(tapRelease(0, 0, false, C)).toBe('touch');
    expect(tapRelease(C.holdMs - 1, C.slopPx, false, C)).toBe('touch');
    expect(tapRelease(C.holdMs, 0, false, C)).toBe('bullet');
    expect(tapRelease(80, C.slopPx + 1, false, C)).toBeNull();
    expect(tapRelease(C.holdMs + 200, 0, true, C)).toBeNull();
  });
  it('the threshold is config, not a constant', () => {
    expect(tapHold(100, 0, { ...C, holdMs: 100 })).toBe('bullet');
    expect(tapRelease(100, 0, false, { ...C, holdMs: 100 })).toBe('bullet');
  });
});

describe('where a tap throws', () => {
  const dots: TapDot[] = [
    { receiverId: 'a', spot: { x: 10, y: 20 }, at: { x: 100, y: 200 } },
    { receiverId: 'b', spot: { x: 30, y: 25 }, at: { x: 300, y: 180 } },
  ];
  const qb = { x: 26, y: 10 };
  it('within the radius of a leading dot it snaps to that dot spot (the nearest); outside it is the tapped spot', () => {
    expect(dotUnder({ x: 100 + C.dotRadiusPx, y: 200 }, dots, C)?.receiverId).toBe('a');
    expect(dotUnder({ x: 100 + C.dotRadiusPx + 1, y: 200 }, dots, C)).toBeNull();
    expect(dotUnder({ x: 200, y: 190 }, [dots[0]!, { ...dots[1]!, at: { x: 230, y: 190 } }], { ...C, dotRadiusPx: 80 })?.receiverId).toBe('b');
    expect(tapThrowInput({ x: 110, y: 205 }, dots, { x: 99, y: 99 }, qb, 'touch', C)).toEqual({ type: 'throwAt', x: 10, y: 20, style: 'touch' });
    expect(tapThrowInput({ x: 200, y: 400 }, dots, { x: 12.5, y: 33 }, qb, 'bullet', C)).toEqual({ type: 'throwAt', x: 12.5, y: 33, style: 'bullet' });
  });
  it('a miss is allowed, but nothing is thrown behind the QB or off the field plane', () => {
    expect(tapThrowInput({ x: 0, y: 0 }, dots, { x: 5, y: 11 }, qb, 'touch', C)).not.toBeNull();
    expect(tapThrowInput({ x: 0, y: 0 }, dots, { x: 5, y: 9 }, qb, 'touch', C)).toBeNull();
    expect(tapThrowInput({ x: 0, y: 0 }, dots, null, qb, 'touch', C)).toBeNull();
  });
});

describe('screen to ground (the inverse of World.screenAt)', () => {
  const size = { widthYds: 53.3, totalYds: 120 };
  const yardM = 0.9144;
  const W = 390, H = 844;
  const camera = new THREE.PerspectiveCamera(30, W / H, 1, 1000);
  camera.position.set(0, 60, -90);
  camera.lookAt(0, 0, 10);
  camera.updateMatrixWorld(true);
  // World.screenAt: project the field spot (drawn 1 yd up) and map NDC to CSS px.
  const screenAt = (at: { x: number; y: number }, offense: 0 | 1) => {
    const q = toWorld(at, 1, offense, size, yardM);
    const v = new THREE.Vector3(q.x, q.y, q.z).project(camera);
    return { x: ((v.x + 1) / 2) * W, y: ((1 - v.y) / 2) * H };
  };
  it('round trips on both offenses, at the drawn height and on the turf', () => {
    for (const offense of [0, 1] as const) {
      for (const at of [{ x: 26.6, y: 40 }, { x: 5, y: 55 }, { x: 48, y: 70.5 }, { x: 20, y: 30 }]) {
        const back = groundAt(camera, screenAt(at, offense), W, H, offense, size, yardM, 1);
        expect(back!.x).toBeCloseTo(at.x, 3);
        expect(back!.y).toBeCloseTo(at.y, 3);
        const q = toWorld(at, 0, offense, size, yardM);
        const v = new THREE.Vector3(q.x, q.y, q.z).project(camera);
        const flat = groundAt(camera, { x: ((v.x + 1) / 2) * W, y: ((1 - v.y) / 2) * H }, W, H, offense, size, yardM);
        expect(flat!.x).toBeCloseTo(at.x, 3);
        expect(flat!.y).toBeCloseTo(at.y, 3);
      }
    }
  });
  it('a point above the horizon is no field spot', () => {
    expect(groundAt(camera, { x: W / 2, y: -2000 }, W, H, 0, size, yardM)).toBeNull();
  });
});

describe('Learn to play and the demo with tap', () => {
  const [throwLesson, , , run] = DEFAULT_TUTORIAL.lessons;
  it('has its own words; throwing lessons wait for HIKE with tap and the flick, not the slingshot', () => {
    expect(lessonWords(throwLesson!, 'tap').hint.touch).toMatch(/Tap the glowing dot/);
    expect(lessonWords(throwLesson!, 'flick').hint.touch).toMatch(/Flick/);
    expect(lessonWords(throwLesson!, 'sling')).toEqual({ hint: throwLesson!.hint, retry: throwLesson!.retry });
    expect(lessonWaitsForHike(throwLesson!, 'tap')).toBe(true);
    expect(lessonWaitsForHike(throwLesson!, 'sling')).toBe(false);
    expect(lessonWaitsForHike(run!, 'tap')).toBe(false);
    const W = DEFAULT_TUTORIAL.words;
    expect(lessonHikeWords(0, false, W, 'tap')).toBe(W.hikeTap);
    expect(lessonHikeWords(0, true, W, 'tap')).toBe(W.hike);
  });
  it('the demo ghost goes straight to the dot (the flick beats) with the tap words', () => {
    const d = demoFor(DEFAULT_THROW_DEMO, 'tap');
    expect(d.phases).toEqual(DEFAULT_THROW_DEMO.flick.phases);
    expect(d.words.pull).toMatch(/Tap/);
  });
});
