import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, coverageDefense, createPlay, defenseLayer, resolveConfig, runPlay, step, type Assignment, type DeepPartial, type LayeredConfig, type PlayState, type PlayerInput, type ResolvedConfig, type Stone, type Vec } from '../src';
import { reactionDelayOf } from '../src/sim/defenseRoles';
import { lateFactor, lookOf, noteLook, planEyes, sawThrow, seenLook, type Look } from '../src/sim/next/cv_eyes';
import { feed, fullConfig, idle, play } from './helpers';

/** Zone defenders who read the passer's eyes (`next.cv.eyes`, sim/next/cv_eyes.ts). */
const ON: DeepPartial<LayeredConfig> = { next: { cv: { enabled: true } } };
const on = fullConfig(ON);
const person = resolveConfig(DEFAULT_GAME_CONFIG, { qb: { policy: 'player' } }, ON);
const E = on.next.cv.eyes;
const zone = (x: number, y: number, deep = false): Assignment => ({ type: 'zone', landmark: { x, y }, deep });
const live = (cfg: ResolvedConfig, ticks: number): PlayState => idle(feed(play(cfg), [{ type: 'snap' }], cfg), ticks, cfg);
const man = (s: PlayState, id: string): Stone => s.disks.find((d) => d.id === id)!;
const withLooks = (s: PlayState, looks: Look[], extra: Partial<NonNullable<PlayState['defense']['cv']>> = {}): PlayState => ({ ...s, defense: { ...s.defense, cv: { has: {}, carry: [], looks, jump: {}, lean: {}, ...extra } } });

describe('where the passer looks', () => {
  it('the engine: the receiver he is reading, then the one he throws to', () => {
    const s0 = live(on, 4), s = { ...s0, qb: { ...s0.qb, progression: ['o2', 'o3'], read: 1 } };
    expect(lookOf(s, on)).toBe('o3');
    expect(lookOf({ ...s, qb: { ...s.qb, read: 2 } }, on)).toBeNull();
    const w = { targetId: 'o5', aim: { x: 0, y: 0 }, arriveMs: 9e9, releaseAtMs: 9e9 };
    expect(lookOf({ ...s, qb: { ...s.qb, windup: w } }, on)).toBe('o5');
  });
  it('a person: the way he moves in the pocket, and nothing about his plans', () => {
    const s = live(person, 4), move = (x: number): PlayState => ({ ...s, qb: { ...s.qb, move: { x, y: 0 } } });
    expect(lookOf(s, person)).toBeNull();
    expect(lookOf(move(-0.8), person)).toBe(-1);
    expect(lookOf(move(0.8), person)).toBe(1);
    expect(lookOf(move(0.1), person)).toBeNull();
  });
  it('is seen late, sooner by an aware defender', () => {
    const s = live(on, 4), d = man(s, 'd4');
    const sharp = { ...d, ratings: { awareness: 99 } }, slow = { ...d, ratings: { awareness: 1 } };
    const looks: Look[] = [{ sinceMs: 0, at: 'o1' }, { sinceMs: 1000, at: 'o2' }];
    const at = (who: Stone, ms: number) => seenLook(who, looks, { ...s, timeMs: ms }, on)?.at;
    const between = (reactionDelayOf(sharp, on) + reactionDelayOf(slow, on)) / 2;
    expect(at(sharp, 1000 + between)).toBe('o2');
    expect(at(slow, 1000 + between)).toBe('o1');
  });
});

describe('what the zones do about it', () => {
  const began = live(person, 30), los = began.losY, x = began.spotX;
  const at: Record<string, Assignment> = { d4: zone(x - 6, los + 6), d5: zone(x + 6, los + 6), d9: zone(x + 2, los + 15, true) };
  // Everybody on his spot, the passer behind the ball.
  const s0: PlayState = { ...began, disks: began.disks.map((d) => { const a = at[d.id]; return a?.type === 'zone' ? { ...d, pos: a.landmark } : d.role === 'QB' ? { ...d, pos: { x, y: los - 6 } } : d; }) };
  const seen = (s: PlayState) => ({ timeMs: s.timeMs, offense: [{ id: 'o1', pos: { x: x + 12, y: los + 8 }, vel: { x: 0, y: 0 } }], ball: s.ball });
  const looked = (held: number, look: Look['at']): PlayState => {
    const s = { ...s0, timeMs: 5000, qb: { ...s0.qb, move: { x: typeof look === 'number' ? look : 0, y: 0 } } };
    return withLooks(s, [{ sinceMs: 5000 - reactionDelayOf(man(s, 'd4'), person) - held, at: look }]);
  };

  it('they lean the way he drifts, further the longer he does, and never past the most', () => {
    const lean = (held: number) => planEyes(looked(held, -1), seen(s0), at, person).lean.get('d9')?.x ?? 0;
    expect(lean(0)).toBe(0);
    expect(lean(E.stareMs / 2)).toBeLessThan(-0.5);
    expect(lean(E.stareMs)).toBeLessThan(lean(E.stareMs / 2));
    expect(lean(E.stareMs * 9)).toBeCloseTo(-E.deepLeanYds);
  });
  it('a stare is jumped by the men underneath, not the safety', () => {
    expect(planEyes(looked(E.stareMs - 50, 1), seen(s0), at, person).jump).toEqual({});
    expect(planEyes(looked(E.stareMs, 1), seen(s0), at, person).jump).toEqual({ d4: 1, d5: 1 });
  });
  it('the men already on the side he points to stay home; the far side comes over', () => {
    const lean = planEyes(looked(E.stareMs, 1), seen(s0), at, person).lean;
    expect(lean.get('d4')?.x).toBeCloseTo(E.leanYds);
    expect(lean.has('d5')).toBe(false);
  });
  it('they lean less near the goal, where the zones are packed in', () => {
    const goal = person.sport.field.endZoneYds + person.sport.field.lengthYds - 3;
    const s = looked(E.stareMs, 1);
    expect(planEyes({ ...s, losY: goal }, seen(s0), at, person).lean.get('d4')!.x).toBeLessThan(planEyes(s, seen(s0), at, person).lean.get('d4')!.x / 2);
  });
  it('a man a person plays neither leans nor uses up the jump', () => {
    const s = { ...looked(E.stareMs, 'o1'), qb: { ...s0.qb, move: undefined } } as PlayState;
    const near = planEyes(s, seen(s0), at, on).jump;
    expect(near).toEqual({ d5: 'o1' });
    const other = planEyes(s, seen(s0), at, on, (id) => id === 'd5');
    expect(other.lean.has('d5')).toBe(false);
    expect(other.jump).not.toHaveProperty('d5');
  });
  it('a throw where he looked is seen sooner, one behind the look later', () => {
    const d = man(s0, 'd4'), from = { x, y: los - 6 }, right = { x: x + 9, y: los + 8 }, left = { x: x - 18, y: los + 8 };
    expect(lateFactor(d, 0, undefined, from, right, 'o1', person)).toBe(1);
    expect(lateFactor(d, 0, 1, from, right, 'o1', person)).toBe(E.jumpFactor);
    expect(lateFactor(d, 0, 1, from, left, 'o1', person)).toBe(E.fooledFactor);
    expect(lateFactor(d, 0, 'o1', from, left, 'o1', person)).toBe(E.jumpFactor);
    expect(lateFactor(d, 2, undefined, from, left, 'o1', person)).toBe(E.fooledFactor);
  });
  it('he breaks on his own clock from when the ball leaves the hand, quicker the more aware he is', () => {
    const zoned = at['d4'] as Extract<Assignment, { type: 'zone' }>;
    const thrown = (ms: number): PlayState => ({ ...s0, timeMs: 5000 + ms, ball: { status: 'inFlight', from: { x, y: los - 6 }, to: { x, y: los + 8 }, targetId: 'o1', style: 'touch', lateral: null, launchMs: 5000, arriveMs: 6000 } });
    const when = (awareness: number): number => { let ms = -300; while (!sawThrow({ ...man(s0, 'd4'), ratings: { awareness } }, zoned, thrown(ms), person)) ms += 10; return ms; };
    expect(when(50)).toBe(150);
    expect(when(99)).toBeLessThan(150);
    expect(when(1)).toBeGreaterThan(150);
    expect(when(99)).toBeGreaterThan(0);
  });
  it('what he expected of one throw is not carried into the next, and nobody reads a lateral', () => {
    const zoned = at['d4'] as Extract<Assignment, { type: 'zone' }>;
    const s = withLooks({ ...s0, timeMs: 5200, ball: { status: 'inFlight', from: { x, y: los }, to: { x, y: los + 8 }, targetId: 'o1', style: 'touch', lateral: null, launchMs: 5000, arriveMs: 6000 } }, [], { late: { launchMs: 5000, by: { d4: E.fooledFactor } } });
    expect(sawThrow(man(s, 'd4'), zoned, s, person)).toBe(false);
    const next = { ...s, timeMs: 6200, ball: { ...s.ball, launchMs: 6000 } } as PlayState;
    expect(sawThrow(man(next, 'd4'), zoned, next, person)).toBe(true);
  });
  it('a flickering thumb is one look, not many', () => {
    let s: PlayState = withLooks(s0, []);
    for (let i = 0; i < 40; i++) {
      s = { ...s, timeMs: 3000 + i * 50, qb: { ...s.qb, move: { x: i % 4 === 3 ? 0 : -0.8, y: 0 } } };
      s = withLooks(s, noteLook(s, person));
    }
    const last = s.defense.cv!.looks.filter((l) => l.at === -1).pop()!;
    expect(last.sinceMs).toBe(3000);
    expect(s.defense.cv!.looks.length).toBeLessThanOrEqual(2);
  });
});

/** A person's snap, scripted: drift one way, set, throw to the man on the right (or don't). */
function snapTo(tick: number, throwIt: boolean): PlayState {
  const cfg = resolveConfig(DEFAULT_GAME_CONFIG, { qb: { policy: 'player' } }, ON, defenseLayer({ packageId: 'nickel', coverage: 'zone', blitzers: 0 }));
  let s = createPlay(cfg, { seed: 11, down: 1, distance: 10, yardsToGoal: 60 });
  s = step(step(s, [{ type: 'callPlay', playId: 'curlFlat' }], cfg), [{ type: 'snap' }], cfg);
  for (let i = 0; i < tick; i++) s = step(s, i < 20 ? [] : i < 40 ? [{ type: 'qbMove', x: -0.7, y: 0 }] : i === 40 && throwIt ? [{ type: 'throw', receiverId: 'o2' }] : [{ type: 'qbMove', x: -0.7, y: 0 }], cfg);
  return s;
}
it('nobody gets a tell from the throw: until the ball leaves his hand the zones move just as if he had kept it', () => {
  const spots = (s: PlayState) => s.disks.filter((d) => d.side === 'defense' && s.defense.assignments?.[d.id]?.type === 'zone').map((d) => [d.id, d.pos]);
  const thrown = snapTo(41, true), kept = snapTo(41, false);
  expect(thrown.ball.status).toBe('inFlight');
  expect(kept.ball.status).toBe('held');
  expect(spots(thrown)).toEqual(spots(kept));
});

/** A person drifts `drift` from 1.0 to 2.0 s, sets, and at 2.4 s throws to the man on the right; how far the nearest defender is when it comes down. */
function gap(drift: number, eyes: boolean, seeds: number): number {
  const cfg = resolveConfig(DEFAULT_GAME_CONFIG, { qb: { policy: 'player' }, next: { cv: { enabled: true, eyes: { enabled: eyes } } } }, defenseLayer({ packageId: 'nickel', coverage: 'zone', blitzers: 0 }));
  let sum = 0, n = 0;
  for (const playId of ['curlFlat', 'smash', 'drive', 'mesh']) for (let i = 1; i <= seeds; i++) {
    let s = createPlay(cfg, { seed: Math.imul(i, 2654435761) >>> 0, down: 1, distance: 10, yardsToGoal: 60 });
    s = step(step(s, [{ type: 'callPlay', playId }], cfg), [{ type: 'snap' }], cfg);
    let thrown = false;
    while (s.phase !== 'resolved') {
      const t = s.timeMs - s.snapTimeMs!, input: PlayerInput[] = [];
      if (!thrown && t >= 1000) input.push({ type: 'qbMove', x: t < 2000 ? drift : 0, y: 0 });
      if (!thrown && t >= 2400) { input.push({ type: 'throw', receiverId: 'o2' }); thrown = true; }
      const was = s;
      s = step(s, input, cfg);
      if (was.ball.status === 'inFlight' && s.ball.status !== 'inFlight') {
        const to = was.ball.to;
        sum += Math.min(...was.disks.filter((d) => d.side === 'defense').map((d) => Math.hypot(d.pos.x - to.x, d.pos.y - to.y)));
        n++;
      }
    }
  }
  return sum / n;
}

describe('in play', () => {
  it('looking them off opens the throw back the other way; pointing at it closes it', { timeout: 120_000 }, () => {
    const away = gap(-0.7, true, 25);
    expect(away).toBeGreaterThan(gap(-0.7, false, 25) * 1.2);
    expect(away).toBeGreaterThan(gap(0.7, true, 25) * 1.2);
  });
  it('off with the slot: the looks are never kept, and turning only the eyes off leaves the matching', () => {
    const snap = (layer: DeepPartial<LayeredConfig>): PlayState => {
      const config = resolveConfig(DEFAULT_GAME_CONFIG, layer, defenseLayer({ packageId: 'nickel', coverage: 'zone', blitzers: 0 }));
      return runPlay({ config, setup: { seed: 9, down: 1, distance: 10, yardsToGoal: 60 }, inputs: [{ tick: 0, input: { type: 'callPlay', playId: 'mesh' } }, { tick: 1, input: { type: 'snap' } }], maxTicks: 40, log: false }).state;
    };
    expect(snap({}).defense.cv).toBeUndefined();
    const s = snap({ next: { cv: { enabled: true, eyes: { enabled: false } } } });
    expect(s.defense.cv!.looks).toEqual([]);
    expect(Object.keys(s.defense.cv!.has).length).toBeGreaterThan(0);
    expect(coverageDefense.commands(s, on).memory.cv).toBeDefined();
  });
});
