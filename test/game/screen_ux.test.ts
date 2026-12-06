// J (2026-12-06): the first-load warm-up of the real players in slices, the beat before the play menu after a down
// past first, and the cues that a thumb's direction registered (the stick's rim, the flick pad's streak).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { callBeat, canSwapKit, DEFAULT_FLICK_PAD, DEFAULT_SCREEN, DEFAULT_STICK_LOOK, DEFAULT_WARM, padLitAt, runSlice, stickCue } from '../../src/game';

describe('runSlice: the real players warmed a few at a time', () => {
  const clock = (stepMs: number) => {
    let t = 0;
    return { now: () => t, tick: () => (t += stepMs) };
  };
  it('runs jobs until the slice is used, at least one, and consumes them', () => {
    const c = clock(5);
    const ran: number[] = [];
    const jobs = Array.from({ length: 10 }, (_, i) => () => { ran.push(i); c.tick(); });
    expect(runSlice(jobs, c.now, { ...DEFAULT_WARM, sliceMs: 12 })).toBe(3);
    expect(ran).toEqual([0, 1, 2]);
    expect(jobs.length).toBe(7);
  });
  it('one job however long it takes, and nothing when there is nothing left', () => {
    const c = clock(500);
    const jobs = [() => void c.tick(), () => void c.tick()];
    expect(runSlice(jobs, c.now, DEFAULT_WARM)).toBe(1);
    expect(runSlice(jobs, c.now, DEFAULT_WARM)).toBe(1);
    expect(runSlice(jobs, c.now, DEFAULT_WARM)).toBe(0);
  });
  it('swaps the players in only while the play is lined up', () => {
    expect(canSwapKit('presnap')).toBe(true);
    expect(canSwapKit('live')).toBe(false);
    expect(canSwapKit('resolved')).toBe(false);
  });
});

describe('callBeat: a beat before the play menu on downs past first', () => {
  const F = DEFAULT_SCREEN.flow;
  it('2nd, 3rd and 4th down after a whistle: the beat, then the ease', () => {
    for (const down of [2, 3, 4]) expect(callBeat({ down, tryPending: false, afterWhistle: true }, F)).toEqual({ beatMs: F.downBeatMs, easeMs: F.pickerEaseMs });
    expect(F.downBeatMs).toBeGreaterThan(0);
    expect(F.pickerEaseMs).toBeGreaterThan(0);
  });
  it('first downs, tries and anything not after a whistle keep their own flow', () => {
    const none = { beatMs: 0, easeMs: 0 };
    expect(callBeat({ down: 1, tryPending: false, afterWhistle: true }, F)).toEqual(none);
    expect(callBeat({ down: 3, tryPending: true, afterWhistle: true }, F)).toEqual(none);
    expect(callBeat({ down: 3, tryPending: false, afterWhistle: false }, F)).toEqual(none);
  });
});

describe('the thumbs: which way registered', () => {
  const R = 60;
  it('the stick cue points the way the knob is pushed and grows to the rim', () => {
    expect(stickCue(null, R)).toBeNull();
    expect(stickCue({ x: R * DEFAULT_STICK_LOOK.cue.deadShare * 0.9, y: 0 }, R)).toBeNull();
    const right = stickCue({ x: R, y: 0 }, R)!;
    expect(right.angle).toBeCloseTo(0);
    expect(right.strength).toBeCloseTo(1);
    const up = stickCue({ x: 0, y: -R / 2 }, R)!;
    expect(up.angle).toBeCloseTo(-Math.PI / 2);
    expect(up.strength).toBeGreaterThan(0);
    expect(up.strength).toBeLessThan(1);
    expect(stickCue({ x: 0, y: 3 * R }, R)!.strength).toBe(1);
  });
  it('the fired arm fades from 0 to 1 over litMs, then goes', () => {
    const last = { arm: 'left' as const, at: 1000 };
    expect(padLitAt(last, 1000)).toEqual({ arm: 'left', t: 0 });
    expect(padLitAt(last, 1000 + DEFAULT_FLICK_PAD.litMs / 2)!.t).toBeCloseTo(0.5);
    expect(padLitAt(last, 1000 + DEFAULT_FLICK_PAD.litMs)).toBeNull();
    expect(padLitAt(null, 1000)).toBeNull();
  });
  it('the fired arm is drawn bigger with a streak past the pad, in the accent', () => {
    expect(DEFAULT_FLICK_PAD.litScale).toBeGreaterThan(1.3);
    expect(DEFAULT_FLICK_PAD.streakPx).toBeGreaterThan(0);
    const accent = /--c-accent:\s*(#[0-9a-f]{6})/i.exec(readFileSync('src/client/ds/tokens.css', 'utf8'))![1]!.toLowerCase();
    expect(DEFAULT_FLICK_PAD.colors.streak.toLowerCase()).toBe(accent);
    expect(DEFAULT_STICK_LOOK.cue.color.toLowerCase()).toBe(accent);
  });
});
