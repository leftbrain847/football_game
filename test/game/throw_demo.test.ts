import { describe, expect, it } from 'vitest';
import { createPlay, step } from '../../engine/src';
import { catchDots, DEFAULT_CONTROLS, DEFAULT_THROW_DEMO as D, DEFAULT_TUTORIAL as T, demoFrame, demoLengthMs, demoStart, demoThrowMs, lessonPlay, pullFor, pullFraction, pullYards, slingSpot, snapToDot, throwFor } from '../../src/game';

const TOUCH = DEFAULT_CONTROLS.touch;

describe('the demo throws', () => {
  it('play 2-3 throws before the first throw lesson, each: thumb on the QB, pull back, let go, the ball to the dot', () => {
    expect(T.demo).toBe(D);
    expect(D.loops).toBeGreaterThanOrEqual(2);
    expect(D.loops).toBeLessThanOrEqual(3);
    expect(demoLengthMs(D)).toBe(D.loops * demoThrowMs(D));
    const beats = (loop: number) => {
      const seen: string[] = [];
      for (let ms = loop * demoThrowMs(D); ms < (loop + 1) * demoThrowMs(D); ms += 25) {
        const f = demoFrame(ms, D);
        expect(f.loop).toBe(loop);
        if (seen[seen.length - 1] !== f.phase) seen.push(f.phase);
      }
      return seen;
    };
    for (let i = 0; i < D.loops; i++) expect(beats(i)).toEqual(['place', 'pull', 'hold', 'fly', 'rest']);
    // The thumb goes down on the ring, pulls all the way, holds (a touch ball), then lifts as the ball flies.
    const at = (phase: string, into: number) => {
      let ms = 0;
      for (const p of ['place', 'pull', 'hold', 'fly', 'rest'] as const) {
        if (p === phase) return demoFrame(ms + D.phases[p] * into, D);
        ms += D.phases[p];
      }
      throw new Error(phase);
    };
    expect(at('place', 0.5)).toMatchObject({ down: true, pull: 0, ball: null, caption: D.words.place });
    expect(at('pull', 0.5).pull).toBeGreaterThan(0);
    expect(at('pull', 0.5).caption).toBe(D.words.pull);
    expect(at('hold', 0.5)).toMatchObject({ down: true, pull: 1 });
    expect(at('fly', 0.5)).toMatchObject({ down: false, caption: D.words.release });
    expect(at('fly', 0.99).ball).toBeGreaterThan(0.99);
    expect(demoFrame(demoLengthMs(D), D).done).toBe(true);
    // The live ghost repeats the throw for as long as it shows.
    expect(demoFrame(demoLengthMs(D) * 3 + 10, D, true).done).toBe(false);
    // Plain words.
    expect(Object.values(D.words).every((w) => w.length <= 40)).toBe(true);
  });

  it('draws the real slingshot: the ghost pull is the one `slingSpot` turns into the dot, back and away from it', () => {
    const qb = { x: 26.7, y: 35 };
    for (const target of [{ x: 19, y: 45.5 }, { x: 34, y: 41 }, { x: 26.7, y: 75 }, { x: 10, y: 37 }]) {
      const pull = pullFor(qb, target, TOUCH)!;
      const spot = slingSpot(qb, pull, TOUCH)!;
      expect(spot.x).toBeCloseTo(target.x, 6);
      expect(spot.y).toBeCloseTo(target.y, 6);
      // Back (down the screen for a ball downfield) and to the other side from the target.
      expect(pull.y).toBeGreaterThan(0);
      expect(Math.sign(pull.x)).toBe(-Math.sign(target.x - qb.x));
      expect(pullYards(pullFraction(Math.hypot(target.x - qb.x, target.y - qb.y), TOUCH)!, TOUCH.sling.curve)).toBeCloseTo(Math.hypot(target.x - qb.x, target.y - qb.y), 6);
    }
    // Past a full pull there is no such gesture.
    expect(pullFor(qb, { x: qb.x, y: qb.y + TOUCH.sling.curve.maxYds + 1 }, TOUCH)).toBeNull();
  });

  it('on the first lesson, the demo holds on a glowing dot the shown pull reaches, and that pull completes the lesson', () => {
    const { config, setup, lesson } = lessonPlay(T, 0);
    let s = step(createPlay(config, setup), [{ type: 'callPlay', playId: lesson.playId }, { type: 'snap' }], config);
    while (s.timeMs < D.atMs) s = step(s, [], config);
    const dots = catchDots(s, config, DEFAULT_CONTROLS.dots);
    const dot = dots.find((d) => d.receiverId === lesson.onlyDot)!;
    expect(dot).toBeTruthy();
    const qb = s.disks.find((d) => d.role === 'QB')!.pos;
    const pull = pullFor(qb, dot.at, TOUCH)!;
    // A comfortable pull on a phone: well under the full pull, well past the dead zone.
    expect(Math.hypot(pull.x, pull.y)).toBeGreaterThan(TOUCH.sling.fullPullPx * 0.2);
    expect(Math.hypot(pull.x, pull.y)).toBeLessThan(TOUCH.sling.fullPullPx * 0.75);
    // The same pull from the QB, let go: it snaps to his dot and is caught (the screen's own path: snapToDot, throwFor).
    const spot = slingSpot(qb, pull, TOUCH)!;
    const snapped = snapToDot(spot, qb, dots, DEFAULT_CONTROLS.touch.snap);
    expect(snapped?.receiverId).toBe(lesson.onlyDot);
    s = step(s, [throwFor(spot, qb, 'touch', dots, DEFAULT_CONTROLS.touch.snap)], config);
    for (let k = 0; k < 400 && s.phase !== 'resolved'; k++) s = step(s, [], config);
    expect(s.result?.outcome).toBe('catch');
  });

  it('the thumb starts on the QB, unless the QB is on the dial (a touch there would scramble)', () => {
    const dial = { x: 195, y: 752 };
    expect(demoStart({ x: 195, y: 490 }, dial, TOUCH.dial.grabRadiusPx, D)).toEqual({ x: 195, y: 490 });
    const moved = demoStart({ x: 190, y: 700 }, dial, TOUCH.dial.grabRadiusPx, D);
    expect(Math.hypot(moved.x - dial.x, moved.y - dial.y)).toBeGreaterThanOrEqual(TOUCH.dial.grabRadiusPx);
    expect(moved.y).toBeLessThan(dial.y);
    expect(demoStart({ x: 190, y: 700 }, null, TOUCH.dial.grabRadiusPx, D)).toEqual({ x: 190, y: 700 });
  });
});
