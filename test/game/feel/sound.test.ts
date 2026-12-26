import { describe, expect, it } from 'vitest';
import type { PlayResult, SimEvent, Situation, Stone } from '../../../engine/src';
import { DEFAULT_NEXT_SETTINGS, NEXT_NONE } from '../../../src/game/next';
import { DEFAULT_SOUND } from '../../../src/game/sound';
import { chanting, crowdMix, crowdStanding, crowdStep, crowdTarget, DEFAULT_CROWD, kickHeard, kickReaction, QUIET_CROWD, reactionTo, withReaction, type CrowdScene } from '../../../src/game/feel/crowd';
import { cadenceCues, DEFAULT_FEEL_CUES, gameDayCues, padsFor } from '../../../src/game/feel/cues';
import { DEFAULT_HITS, hitsOf, strengthOf, type Hit } from '../../../src/game/feel/hits';
import { FEEL_FEATURES, feelOn } from '../../../src/game/feel/settings';
import { RECIPES, SAMPLE_IDS } from '../../../src/game/feel/synth';
import { snapStates } from './hits_fixture';

const man = (x: number, vx: number, weightLb = 225): Stone => ({ pos: { x, y: 0 }, vel: { x: vx, y: 0 }, body: { heightIn: 72, weightLb } }) as Stone;
const sit = (down: number, distance = 10, yardsToGoal = 60): Situation => ({ down, distance, yardsToGoal });
const scene = (o: Partial<CrowdScene> = {}): CrowdScene => ({ atTheLine: true, live: false, homeBall: false, situation: sit(1), lead: 0, secondsLeft: null, airYds: null, runYds: null, ...o });
const result = (o: Partial<PlayResult>): PlayResult => ({ kind: 'receiverWins', outcome: 'x', reason: 'tackle', points: 0, timeMs: 0, yards: 0, yacYards: 0, targetId: null, winnerId: null, tacklerId: null, odds: null, missYds: null, ...o });
const ctx = { bigPlayYds: 15, speed: 1, yours: true };

describe('switches', () => {
  it('every part is on by default, off with the master switch off, and each goes off alone under it', () => {
    for (const f of FEEL_FEATURES) {
      expect(feelOn(DEFAULT_NEXT_SETTINGS, f.id)).toBe(true);
      expect(feelOn(NEXT_NONE, f.id)).toBe(false);
      expect(feelOn({ on: false, off: [] }, f.id)).toBe(false);
      expect(feelOn({ on: true, off: [f.id] }, f.id)).toBe(false);
      expect(f.layer).toEqual({});
    }
    expect(feelOn({ on: true, off: [] }, 'feel-sound')).toBe(true);
  });
});

describe('how hard a hit is', () => {
  it('grows with the closing speed and the size of the men, between 0 and 1', () => {
    const s = (v: number, lb?: number) => strengthOf('tackle', man(0, v, lb), man(1, -v, lb)).strength;
    expect(s(0)).toBe(DEFAULT_HITS.least.tackle);
    expect(s(8)).toBeGreaterThan(s(4));
    expect(s(6, 300)).toBeGreaterThan(s(6, 190));
    expect(s(40)).toBe(1);
    expect(strengthOf('tackle', man(0, 8), man(1, 0)).dir).toEqual({ x: 1, y: 0 });
  });
  it('a man caught from behind at the same speed is a wrap-up', () => expect(strengthOf('tackle', man(0, 9), man(1, 8)).strength).toBe(DEFAULT_HITS.least.tackle));
  it('finds the contacts of real snaps, all in range, and changes nothing', () => {
    let seen = 0;
    for (let seed = 1; seed <= 4; seed++) {
      const states = snapStates(seed, seed % 2 ? 'insideZone' : 'slants'), before = JSON.stringify(states);
      for (let i = 1; i < states.length; i++) for (const h of hitsOf(states[i - 1]!, states[i]!.events)) {
        seen++;
        expect(h.strength).toBeGreaterThanOrEqual(0);
        expect(h.strength).toBeLessThanOrEqual(1);
      }
      expect(JSON.stringify(states)).toBe(before);
    }
    expect(seen).toBeGreaterThan(8);
  });
});

describe('what a tick sounds like', () => {
  const hit = (strength: number): Hit => ({ kind: 'tackle', byId: 'a', onId: 'b', strength, dir: { x: 1, y: 0 } });
  const tackle: SimEvent = { type: 'tackle', tacklerId: 'a', carrierId: 'b', timeMs: 0, yards: 3 };
  it('harder hits are louder and bigger, and two in a row are different takes', () => {
    const one = (s: number) => gameDayCues([tackle], [hit(s)], 0, ctx).samples[0]!;
    expect([one(0.1).id, one(0.45).id, one(0.9).id]).toEqual(['padsLight1', 'padsMid1', 'padsBig1']);
    expect(one(0.9).gain).toBeGreaterThan(one(0.1).gain * 3);
    expect(padsFor(0.9, 0)).not.toBe(padsFor(0.9, 1));
  });
  it('the lines meeting is a few collisions, not eight', () => {
    const { samples } = gameDayCues([], Array.from({ length: 8 }, (_, i) => hit(i / 10)), 0, ctx);
    expect(samples).toHaveLength(DEFAULT_FEEL_CUES.padsPerTick);
    expect(samples[0]!.gain).toBeGreaterThan(samples[1]!.gain);
  });
  it('a man who falls from a stumble was not hit again: no pads for the man who tripped him', () => {
    const s = snapStates(1, 'insideZone')[0]!, [a, b] = s.disks;
    const hitIt: SimEvent = { type: 'tackle', tacklerId: a!.id, carrierId: b!.id, timeMs: 0, yards: 2 };
    expect(hitsOf(s, [hitIt])).toHaveLength(1);
    expect(hitsOf(s, [{ type: 'stumble', phase: 'fall', carrierId: b!.id, defenderId: a!.id, side: 1, timeMs: 0 }, hitIt])).toEqual([]);
  });
  it('a stumble is a scuff; a fall is heard as its tackle, and getting his feet back is silent', () => {
    const s = (phase: 'start' | 'recover' | 'fall') => gameDayCues([{ type: 'stumble', phase, carrierId: 'b', defenderId: 'a', side: 1, timeMs: 0 }], [], 0, ctx).samples;
    expect(s('start').map((x) => x.id)).toEqual(['turf']);
    expect(s('fall')).toEqual([]);
    expect(s('recover')).toEqual([]);
  });
  it('a hit is heard where it happens, and so is the man landing', () => {
    const at = { x: 3, y: 40 };
    expect(gameDayCues([tackle], [{ ...hit(0.5), at }], 0, ctx).samples.map((s) => s.at)).toEqual([at, at]);
    expect(gameDayCues([{ type: 'snap', timeMs: 0 }], [], 0, ctx).samples.every((s) => s.at === undefined)).toBe(true);
  });
  it('the plain tones go; the whoosh and the touchdown notes stay, with no plain crowd swell', () => {
    const end: SimEvent = { type: 'ball_down', timeMs: 0, result: result({ reason: 'touchdown', outcome: 'touchdown', yards: 40 }) };
    const { samples, kept } = gameDayCues([{ type: 'snap', timeMs: 0 }, tackle, { type: 'touchdown', scorerId: 'b', timeMs: 0 }, end], [], 0, ctx);
    expect(kept.map((k) => k.kind)).toEqual(Array(DEFAULT_SOUND.touchdown.notes).fill('note'));
    expect(samples.map((s) => s.id)).toEqual(expect.arrayContaining(['hut', 'turf', 'whistle']));
  });
  it('the AI\'s snaps are quieter, the cadence too', () => {
    expect(gameDayCues([], [hit(1)], 0, { ...ctx, yours: false }).samples[0]!.gain).toBeCloseTo(DEFAULT_FEEL_CUES.hardGain * DEFAULT_SOUND.theirGain);
    expect(cadenceCues(false)[0]!.gain).toBeLessThan(cadenceCues(true)[0]!.gain);
    expect(cadenceCues(true).map((c) => c.id)).toEqual(['down', 'set']);
    expect(cadenceCues(true, 'changed').map((c) => c.id)).toEqual(['kill', 'set']);
  });
});

describe('the crowd', () => {
  it('rises with the down, short yardage, the goal line near and a close finish', () => {
    const t = (o: Partial<CrowdScene>) => crowdTarget(scene(o));
    expect(t({ situation: sit(3) })).toBeGreaterThan(t({ situation: sit(2) }));
    expect(t({ situation: sit(4) })).toBeGreaterThan(t({ situation: sit(3) }));
    expect(t({ situation: sit(3, 1) })).toBeGreaterThan(t({ situation: sit(3) }));
    expect(t({ situation: sit(1, 10, 12) })).toBeGreaterThan(t({}));
    expect(t({ secondsLeft: 30, lead: -4 })).toBeGreaterThan(t({ secondsLeft: 280, lead: -4 }));
    expect(t({ secondsLeft: 30, lead: 21 })).toBe(t({}));
  });
  it('hushes for its own quarterback and settles between plays', () => {
    expect(crowdTarget(scene({ situation: sit(3), homeBall: true }))).toBeLessThan(crowdTarget(scene({ situation: sit(3) })));
    expect(crowdTarget(scene({ situation: sit(4), atTheLine: false }))).toBe(DEFAULT_CROWD.settled);
  });
  it('gets up for a deep ball and a breakaway, more for its own', () => {
    const run = (homeBall: boolean, runYds: number) => crowdTarget(scene({ live: true, homeBall, runYds }));
    expect(run(true, 35)).toBeGreaterThan(run(true, 12));
    expect(run(true, 35)).toBeGreaterThan(run(false, 35));
    expect(crowdTarget(scene({ live: true, homeBall: true, airYds: 40 }))).toBeGreaterThan(crowdTarget(scene({ live: true, homeBall: true, airYds: 5 })));
  });
  it('answers the big plays, glad or groaning, and nothing for two yards on first down', () => {
    expect(reactionTo(result({ reason: 'touchdown', yards: 30 }), sit(1), true)).toEqual({ level: 1, mood: 1, groan: false });
    expect(reactionTo(result({ reason: 'touchdown', yards: 30 }), sit(1), false)).toMatchObject({ mood: -1, groan: true });
    expect(reactionTo(result({ kind: 'defenderWins' }), sit(1), false)).toMatchObject({ mood: 1 });
    expect(reactionTo(result({ kind: 'fumbleLost', yards: 12 }), sit(1), true)).toMatchObject({ mood: -1, groan: true });
    expect(reactionTo(result({ yards: 3 }), sit(4, 5), false)).toMatchObject({ mood: 1 });
    expect(reactionTo(result({ yards: 11 }), sit(3), true)).toMatchObject({ mood: 1, level: DEFAULT_CROWD.react.conversion });
    expect(reactionTo(result({ yards: -6 }), sit(1, 10, 95), false)).toMatchObject({ mood: 1, level: DEFAULT_CROWD.react.takeaway });
    expect(reactionTo(result({ yards: 2 }), sit(1), true)).toBeNull();
  });
  it('chants for its defense on a big down, only before the snap', () => {
    const third = { situation: sit(3) };
    expect(chanting(scene(third))).toBe(true);
    expect(chanting(scene({ situation: sit(2) }))).toBe(false);
    expect(chanting(scene({ ...third, homeBall: true }))).toBe(false);
    expect(chanting(scene({ ...third, live: true }))).toBe(false);
    expect(chanting(scene({ ...third, atTheLine: false }))).toBe(false);
  });
  it('answers kicks: a miss by the visitors is worth a roar, a good one of theirs a groan, an extra point little', () => {
    const miss = kickReaction(false, false, false), made = kickReaction(true, true, false), pat = kickReaction(true, true, true);
    expect(miss).toMatchObject({ mood: 1, groan: false });
    expect(miss.level).toBeGreaterThan(made.level);
    expect(made.level).toBeGreaterThan(pat.level);
    expect(kickReaction(true, false, false)).toMatchObject({ mood: -1, groan: true });
    expect(kickReaction(true, false, true).groan).toBe(false);
  });
  it('hears a kick from the game log\'s own words, whoever kicked', () => {
    const k = (playId: string, headline: string, detail = '', offense: 0 | 1 = 1) => kickHeard({ playId, headline, detail, offense }, 0);
    expect(k('fieldGoal', 'Field goal good').reaction).toMatchObject({ mood: -1, groan: true });
    expect(k('fieldGoal', 'Field goal no good').reaction).toMatchObject({ mood: 1 });
    expect(k('fieldGoal', 'Field goal blocked').reaction).toMatchObject({ mood: 1 });
    expect(k('extraPoint', 'Extra point good', '', 0).reaction).toMatchObject({ mood: 1 });
    expect(k('punt', 'Punt', '44 yards')).toEqual({ kick: true, reaction: null });
    expect(k('punt', 'Punt blocked').reaction).toMatchObject({ mood: 1 });
    expect(k('punt', 'Punt', '44 yards, returned for a touchdown', 0).reaction).toMatchObject({ mood: -1, groan: true });
    expect(k('kickoff', 'Kickoff').kick).toBe(false);
    expect(kickHeard(undefined, 0).kick).toBe(false);
  });
  it('an extra point does not cut a touchdown\'s roar short, bad news does', () => {
    const td = withReaction(QUIET_CROWD, { level: 1, mood: 1, groan: false });
    expect(withReaction(td, kickReaction(true, true, true))).toBe(td);
    expect(withReaction(td, kickReaction(false, true, true)).react?.mood).toBe(-1);
  });
  it('is on its feet for a big moment, in its seats when it settles or it hurts', () => {
    const at = (level: number, mood: number) => crowdStanding({ level, mood, react: null });
    expect(at(DEFAULT_CROWD.settled, 0)).toBe(0);
    expect(at(0.6, 0)).toBeGreaterThan(0.4);
    expect(at(1, 1)).toBe(1);
    expect(at(0.6, -1)).toBe(0);
  });
  it('swells, holds and dies away, the same at any frame rate', () => {
    const run = (dt: number, ms: number) => {
      let s = withReaction(QUIET_CROWD, { level: 1, mood: 1, groan: false });
      for (let t = 0; t < ms; t += dt) s = crowdStep(s, DEFAULT_CROWD.settled, dt);
      return s;
    };
    expect(run(16, 1200).level).toBeGreaterThan(0.95);
    expect(run(16, 1200).level).toBeCloseTo(run(32, 1200).level, 1);
    expect(run(16, 12000).level).toBeCloseTo(DEFAULT_CROWD.settled, 1);
    expect(crowdMix(run(16, 1200)).cheer).toBeGreaterThan(0.8);
    expect(crowdMix({ level: 0.3, mood: -1, react: null }).cheer).toBe(0);
  });
});

describe('the samples', () => {
  it('are the same every time, clean, and never clip', () => {
    for (const id of SAMPLE_IDS) {
      const a = RECIPES[id]().data, b = RECIPES[id]().data;
      expect(a).toEqual(b);
      let top = 0;
      for (const v of a) { if (!Number.isFinite(v)) throw new Error(id); top = Math.max(top, Math.abs(v)); }
      expect(top).toBeGreaterThan(0.5);
      expect(top).toBeLessThanOrEqual(1);
    }
  });
  it('one-shots start and end silent, and the crowd loops close on themselves', () => {
    for (const id of SAMPLE_IDS) {
      const d = RECIPES[id]().data;
      if (!['murmur', 'roar', 'cheer'].includes(id)) { expect(Math.abs(d[0]!)).toBeLessThan(0.02); expect(Math.abs(d.at(-1)!)).toBeLessThan(0.02); continue; }
      let step = 0;
      for (let i = 1; i < d.length; i++) step = Math.max(step, Math.abs(d[i]! - d[i - 1]!));
      expect(Math.abs(d[0]! - d.at(-1)!)).toBeLessThanOrEqual(step);
    }
  });
});
