/**
 * The carrier's moves as drawn: the headless harness (move_anim_harness.ts) runs a real one-on-one snap with the move
 * flicked as the man closes, and draws it frame by frame as the game screen does (Contacts, the motion picker, 3d_engine's
 * motion state). Each move's clip plays when it should, its contact pairs up, and nobody goes through anybody.
 */
import { describe, expect, it } from 'vitest';
import motionsMeta from '../../vendor/3d_engine/kits/football/assets/players/motions.json';
import { soloClip } from '../../src/client/game/kit_contact';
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
  // The engine's `dir` +1 is his right arm (the clip as 3d_engine has it), −1 his left (`stiff_arm_l`, the ball in his right).
  const arms = [1, -1] as const;
  const upperOf = (dir: -1 | 1) => (dir > 0 ? 'stiff_arm' : 'stiff_arm_l');

  it('beaten: the arm he asked for goes out and the man stumbles off it the way he is knocked', () => {
    for (const dir of arms) {
      const r = runUntil('stiffArm', 'beat', { seed: 4, dir });
      expect(r.frames[0]!.carrier.upper).toBe(upperOf(dir));
      expect(kinds(r).has('shoved')).toBe(true);
      // The stumble (off to his right) or its mirror (to his left): the side the knock really takes him.
      const k0 = r.frames.findIndex((f) => f.tackler.action.startsWith('stumble'));
      expect(k0).toBeGreaterThanOrEqual(0);
      const f0 = r.frames[k0]!, f1 = r.frames.find((f) => f.t >= f0.t + 0.35)!;
      const h = f0.tackler.drawn.heading, left = (f1.tackler.drawn.x - f0.tackler.drawn.x) * Math.cos(h) - (f1.tackler.drawn.z - f0.tackler.drawn.z) * Math.sin(h);
      expect(Math.abs(left)).toBeGreaterThan(0.3);
      expect(f0.tackler.action).toBe(left > 0 ? 'stumble_l' : 'stumble');
    }
  });

  it('held: the arm he asked for goes out and the man rips through it (which arm he rips with: soloClip, below)', () => {
    for (const dir of arms) {
      // From seed 5: since momentum on a turn (`sim.turnCost`) seed 4's held stiff-arm is tackled on the spot (the
      // held arm's exposure, `failTackleFactor`), so it draws a tackle, not a rip; this test is about the rip.
      const r = runUntil('stiffArm', 'held', { seed: 5, dir });
      expect(r.frames[0]!.carrier.upper).toBe(upperOf(dir));
      expect(kinds(r).has('ripped')).toBe(true);
      expect(r.frames.some((f) => f.tackler.action === 'rush_rip' || f.tackler.action === 'rush_rip_l')).toBe(true);
    }
  });

  it('the left arm carries the ball in the right while it works, then tucks it back left', () => {
    for (const dir of arms) {
      const r = runMove('stiffArm', { seed: 4, dir });
      const during = r.frames.filter((f) => f.carrier.upper === upperOf(dir)).map((f) => f.carrier.ballSide);
      expect(during.length).toBeGreaterThan(5);
      if (dir > 0) expect(Math.min(...during)).toBeGreaterThan(0.99);
      else expect(Math.min(...during)).toBeLessThan(-0.99);
      const after = r.frames.filter((f) => f.t > 1.2 && f.carrier.action === 'carry');
      if (after.length) expect(after.at(-1)!.carrier.ballSide).toBeGreaterThan(0.99);
    }
  });
});

describe('move animation: spin', () => {
  it('turns the way he asked: his left is the clip as 3d_engine has it, his right its mirror (the ball in his right)', () => {
    for (const dir of [1, -1] as const) {
      const r = runMove('spin', { seed: 5, dir });
      const f0 = r.frames[0]!;
      expect(f0.carrier.clip).toBe(dir > 0 ? 'spin_l' : 'spin');
      const during = r.frames.filter((f) => f.carrier.action === f0.carrier.clip && f.t > 0.2).map((f) => f.carrier.ballSide);
      expect(during.length).toBeGreaterThan(3);
      if (dir < 0) expect(Math.min(...during)).toBeGreaterThan(0.99);
      else expect(Math.max(...during)).toBeLessThan(-0.9);
    }
  });
});

describe('the stiff-armed man\'s reaction picks its side (soloClip)', () => {
  // Roots as three's: heading turns +z toward +x; a body's +x is his left. The carrier runs +z, the man faces him.
  const carrier = { x: 0, z: 0, heading: 0 }, man = (x: number) => ({ x, z: 1, heading: Math.PI });
  it('shoved: off the carrier\'s line to the side he stands on; to his own left plays the mirror', () => {
    // On the carrier's left (+x) he's knocked further +x: facing −z, +x is his right.
    expect(soloClip('shoved', 1, man(0.4), carrier)?.action).toBe('stumble');
    expect(soloClip('shoved', -1, man(-0.4), carrier)?.action).toBe('stumble_l');
  });
  it('ripped: he rips with the arm on the side the stiff-arm comes in at', () => {
    expect(soloClip('ripped', 1, man(0), carrier)?.action).toBe('rush_rip_l');
    expect(soloClip('ripped', undefined, man(0), carrier)?.action).toBe('rush_rip_l');
    expect(soloClip('ripped', -1, man(0), carrier)?.action).toBe('rush_rip');
    expect(soloClip('miss', -1, man(0), carrier)?.action).toBe('tk_miss');
  });
});
