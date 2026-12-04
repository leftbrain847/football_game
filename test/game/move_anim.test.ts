/**
 * The carrier's moves as drawn: the headless harness (move_anim_harness.ts) runs a real one-on-one snap with the move
 * flicked as the man closes, and draws it frame by frame as the game screen does (Contacts, the motion picker, 3d_engine's
 * motion state). Each move's clip plays when it should, its contact pairs up, and nobody goes through anybody.
 */
import { describe, expect, it } from 'vitest';
import motionsMeta from '../../vendor/3d_engine/kits/football/assets/players/motions.json';
import { CLIP_SEC, HARNESS_CFG, PICK_CFG, runMove, runUntil, type Frame, type MoveRun } from './move_anim_harness';

const gap = (f: Frame) => Math.hypot(f.carrier.drawn.x - f.tackler.drawn.x, f.carrier.drawn.z - f.tackler.drawn.z);
const kinds = (r: MoveRun) => new Set(r.frames.flatMap((f) => f.pairs.map((p) => p.kind)));
/** The runs of one value in order: [a, a, b, a] → [a, b, a]. */
const runsOf = (xs: string[]) => xs.filter((x, i) => i === 0 || x !== xs[i - 1]);

describe('move animation: truck', () => {
  const won = [1, 2, 3].map((k) => runUntil('truck', 'beat', { seed: k * 20, afterS: 3, maxS: 6 }));

  it('the carrier lowers his shoulder at its own pace as the move goes in', () => {
    for (const r of won) {
      expect(r.frames[0]!.carrier.clip).toBe('truck');
      expect(r.frames[0]!.carrier.rate).toBeCloseTo(PICK_CFG.moveRate.truck!, 5);
    }
  });

  it('the beaten man is knocked off the line: the carrier passes beside him, never through him', () => {
    for (const r of won) {
      expect(kinds(r).has('truck')).toBe(true);
      // From the hit until the carrier is well past him (the live part of the play).
      const hit = r.frames.findIndex((f) => f.pairs.some((p) => p.kind === 'truck'));
      const live = r.frames.slice(hit).filter((f) => f.phase === 'live' && f.t < r.frames[hit]!.t + 1.5);
      expect(Math.min(...live.map(gap))).toBeGreaterThan(0.55);
    }
  });

  it('he goes down on his back, stays down, and gets up from his back', () => {
    for (const r of won) {
      const acts = runsOf(r.frames.map((f) => f.tackler.action));
      const back = acts.indexOf('knocked_back'), up = acts.indexOf('get_up_back');
      expect(back).toBeGreaterThanOrEqual(0);
      expect(up).toBeGreaterThan(back);
      // Down for at least the knock's clip, then the get-up, before he runs again.
      const tBack = r.frames.find((f) => f.tackler.action === 'knocked_back')!.t, tUp = r.frames.find((f) => f.tackler.action === 'get_up_back')!.t;
      expect(tUp - tBack).toBeGreaterThanOrEqual(CLIP_SEC.knocked_back! - 0.05);
    }
  });
});

describe('move animation: juke', () => {
  it('the cut goes the way the sim steps (the mirror for a step right), from the plant, not squeezed', () => {
    for (const dir of [-1, 1] as const) {
      const r = runMove('juke', { seed: 5, dir });
      const f0 = r.frames[0]!;
      expect(f0.carrier.clip).toBe(dir > 0 ? 'juke_r' : 'juke');
      expect(f0.carrier.clipTime).toBeGreaterThanOrEqual(PICK_CFG.moveFrom.juke_r! - 1e-6);
      expect(f0.carrier.rate).toBeCloseTo(PICK_CFG.moveRate.juke!, 5);
      // The carrier's drawn root moves the way of the step.
      const later = r.frames.find((f) => f.t >= 0.4)!;
      expect(Math.sign(later.carrier.sim.x - f0.carrier.sim.x)).toBe(Math.sign(later.carrier.drawn.x - f0.carrier.drawn.x));
    }
  });

  it('reads as a lateral hop: about 1.75 yd sideways in a quarter second, mostly while the clip has neither foot down', () => {
    const hop = HARNESS_CFG.moves.moves.juke;
    const YARD_M = 0.9144;
    for (const dir of [-1, 1] as const) {
      const r = runMove('juke', { seed: 5, dir });
      const f0 = r.frames[0]!;
      const by = (f: Frame) => Math.abs(f.carrier.drawn.x - f0.carrier.drawn.x) / YARD_M;
      const landed = r.frames.find((f) => f.t >= (hop.hopFromMs + hop.hopMs) / 1000 - 0.05 + 1e-9)!;
      // Running straight up the field, the hop is all of his sideways travel by the landing (the stick holds straight on).
      expect(by(landed)).toBeGreaterThan(1.5);
      expect(by(landed)).toBeLessThan(2.05);
      // The clip's flight: off the plant foot, onto the other (its contact marks; juke_r is the mirror).
      const c = (motionsMeta as unknown as { clips: Record<string, { contact: { left: number[][]; right: number[][] } }> }).clips[dir > 0 ? 'juke_r' : 'juke']!.contact;
      const plant = dir > 0 ? c.left : c.right, land = dir > 0 ? c.right : c.left;
      const off = plant[0]![1]!, on = land[0]![0]!;
      let flying = 0, total = 0;
      const live = r.frames.filter((f) => f.t <= landed.t);
      for (let k = 1; k < live.length; k++) {
        const d = Math.abs(live[k]!.carrier.drawn.x - live[k - 1]!.carrier.drawn.x);
        total += d;
        if (live[k]!.carrier.clip.startsWith('juke') && live[k]!.carrier.clipTime > off - 0.03 && live[k]!.carrier.clipTime < on + 0.03) flying += d;
      }
      expect(flying / total).toBeGreaterThan(0.6);
    }
  });

  it('the beaten man lunges and misses', () => {
    const r = runUntil('juke', 'beat', { seed: 3 });
    expect(kinds(r).has('miss')).toBe(true);
    expect(r.frames.some((f) => f.tackler.action === 'tk_miss')).toBe(true);
  });
});

describe('move animation: slide', () => {
  it('one feet-first slide that ends the play and holds: never replayed after the whistle', () => {
    for (const seed of [1, 7, 13]) {
      const r = runMove('slide', { seed, atContactMs: 600, afterS: 3 });
      expect(r.events.some((e) => e.type === 'ball_down')).toBe(true);
      const clips = runsOf(r.frames.map((f) => f.carrier.clip));
      expect(clips[0]).toBe('slide');
      expect(clips.filter((c) => c === 'slide')).toHaveLength(1);
      // Its clip time only moves forward while it plays.
      const times = r.frames.filter((f) => f.carrier.clip === 'slide').map((f) => f.carrier.clipTime);
      for (let k = 1; k < times.length; k++) expect(times[k]!).toBeGreaterThanOrEqual(times[k - 1]! - 1e-9);
    }
  });
});

describe('move animation: stiff-arm', () => {
  it('beaten: the arm goes out and he is shoved off it', () => {
    const r = runUntil('stiffArm', 'beat', { seed: 4 });
    expect(r.frames[0]!.carrier.upper).toBe('stiff_arm');
    expect(kinds(r).has('shoved')).toBe(true);
    expect(r.frames.some((f) => f.tackler.action === 'stumble')).toBe(true);
  });

  it('held: he rips through the arm', () => {
    const r = runUntil('stiffArm', 'held', { seed: 4 });
    expect(r.frames[0]!.carrier.upper).toBe('stiff_arm');
    expect(kinds(r).has('ripped')).toBe(true);
  });
});
