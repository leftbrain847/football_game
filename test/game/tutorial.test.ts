import { describe, expect, it } from 'vitest';
import { createPlay, DEFAULT_ROUTES, slotsOf, step, threatOf, type PlayerInput, type PlayState, type ResolvedConfig, type SimEvent } from '../../engine/src';
import { completedPass, DEFAULT_TUTORIAL as T, firstScreen, lessonPassed, lessonPlay, lessonVerdict, manCovered, markTutorialDone, nextLesson, tutorialDone, type KeyValueStore } from '../../src/game';

const RUN = T.lessons.findIndex((l) => l.id === 'run');

/** Snap the lesson's play, throw to `to` after `waitTicks`, send `carry` inputs once he has it, run to the whistle. */
function playLesson(i: number, to: string | null, carry: PlayerInput[] = [], waitTicks = 10, scramble = false): { state: PlayState; juked: boolean; cfg: ResolvedConfig; events: SimEvent[] } {
  const { config: cfg, setup, lesson } = lessonPlay(T, i);
  let s = createPlay(cfg, setup);
  const events: SimEvent[] = [];
  s = step(s, [{ type: 'callPlay', playId: lesson.playId }, { type: 'snap' }], cfg);
  events.push(...s.events);
  for (let k = 0; k < waitTicks; k++) { s = step(s, [], cfg); events.push(...s.events); }
  if (scramble) s = step(s, [{ type: 'scramble' }, { type: 'steer', x: 0, y: 1 }], cfg);
  else if (to) s = step(s, [{ type: 'throw', receiverId: to, style: 'bullet' }], cfg);
  events.push(...s.events);
  let juked = false;
  let sent = false;
  for (let k = 0; k < 600 && s.phase !== 'resolved'; k++) {
    const inputs = s.yac && !sent ? carry : [];
    if (s.yac && !sent) sent = true;
    s = step(s, inputs, cfg);
    events.push(...s.events);
    if (s.events.some((e) => e.type === 'move' && e.move === 'juke')) juked = true;
  }
  return { state: { ...s, events }, juked, cfg, events };
}

/** Throw to `to` after `wait` ticks: where the ball meets him and how far the nearest defender is from that spot then. */
function arrival(i: number, to: string, wait: number, style: 'touch' | 'bullet', seed: number) {
  const { config: cfg, setup, lesson } = lessonPlay(T, i);
  let s = step(createPlay(cfg, { ...setup, seed }), [{ type: 'callPlay', playId: lesson.playId }, { type: 'snap' }], cfg);
  const events: SimEvent[] = [...s.events];
  for (let k = 0; k < wait; k++) { s = step(s, [], cfg); events.push(...s.events); }
  s = step(s, [{ type: 'throw', receiverId: to, style }], cfg);
  events.push(...s.events);
  const thrown = events.find((e) => e.type === 'throw') as Extract<SimEvent, { type: 'throw' }>;
  let defenderToCatch = Infinity;
  for (let k = 0; k < 600 && s.phase !== 'resolved'; k++) {
    const flying = s.ball.status === 'inFlight';
    s = step(s, [], cfg);
    events.push(...s.events);
    if (flying && s.ball.status !== 'inFlight' && defenderToCatch === Infinity) {
      defenderToCatch = Math.min(99, ...s.disks.filter((d) => d.side === 'defense').map((d) => Math.hypot(d.pos.x - thrown.target.x, d.pos.y - thrown.target.y)));
    }
  }
  return { state: { ...s, events }, events, catchAt: thrown.target, defenderToCatch, spotX: s.spotX, losY: s.losY };
}

describe('tutorial lessons', () => {
  it('an easy ramp: a hitch, a 5-yard in, a two-hitch read, then the run', () => {
    expect(T.lessons.map((l) => l.id)).toEqual(['throw', 'in', 'read', 'run']);
    // The welcome card lists one line per lesson.
    expect(T.lessons.every((l) => l.step.length > 0)).toBe(true);
  });

  it('lessons 1 and 2 have no defenders and one receiver; a catch passes, no throw misses', () => {
    for (const i of [0, 1]) {
      const { config, setup } = lessonPlay(T, i);
      const s = createPlay(config, setup);
      expect(s.disks.filter((d) => d.side === 'defense')).toHaveLength(0);
      expect(s.disks.filter((d) => d.side === 'offense' && d.role !== 'QB').map((d) => d.id)).toEqual([T.lessons[i]!.onlyDot]);
      const hit = playLesson(i, 'o1');
      expect(hit.state.result?.outcome).toBe('catch');
      expect(lessonPassed(T.lessons[i]!, hit.state, false)).toBe(true);
      const none = playLesson(i, null);
      expect(lessonPassed(T.lessons[i]!, none.state, false)).toBe(false);
    }
  });

  it('lesson 1 is a hitch and lesson 2 a 5-yard in from the left, across to the right (the library unchanged)', () => {
    const routeOf = (i: number) => {
      const { config, lesson } = lessonPlay(T, i);
      const play = config.plays.entries.find((p) => p.id === lesson.playId);
      if (play?.type !== 'pass') throw new Error('not a pass');
      return { play, route: config.routes.entries.find((r) => r.id === play.routes.X)! };
    };
    // The engine's own routes, as they are (the lessons only add a play that calls them).
    expect(routeOf(0).route).toEqual(DEFAULT_ROUTES.entries.find((r) => r.id === 'hitch'));
    expect(routeOf(1).route).toEqual(DEFAULT_ROUTES.entries.find((r) => r.id === 'in'));
    const { config, setup, lesson } = lessonPlay(T, 1);
    let s = step(createPlay(config, setup), [{ type: 'callPlay', playId: lesson.playId }], config);
    const start = s.disks.find((d) => d.id === 'o1')!.pos;
    expect(slotsOf(s)).toEqual({ o1: 'X' });
    expect(start.x).toBeLessThan(s.spotX);
    s = step(s, [{ type: 'snap' }], config);
    for (let k = 0; k < 45; k++) s = step(s, [], config);
    const at = s.disks.find((d) => d.id === 'o1')!.pos;
    expect(at.x - start.x).toBeGreaterThan(6);
    expect(at.y - s.losY).toBeGreaterThan(4);
    expect(at.y - s.losY).toBeLessThan(6.5);
  });

  it('a throwing drill passes only on a completed forward pass: a QB run is its own verdict, with its words', () => {
    for (const i of [0, 1, 2]) {
      const L = T.lessons[i]!;
      expect(L.throwDrill).toBe(true);
      const ran = playLesson(i, null, [], 10, true);
      expect(ran.events.some((e) => e.type === 'scramble')).toBe(true);
      expect(ran.events.some((e) => e.type === 'throw')).toBe(false);
      expect(completedPass(ran.events)).toBe(false);
      expect(lessonVerdict(L, ran.state, ran.events, false)).toBe('qbRun');
      expect(lessonPassed(L, ran.state, false)).toBe(false);
    }
    const hit = playLesson(0, 'o1');
    expect(completedPass(hit.events)).toBe(true);
    expect(lessonVerdict(T.lessons[0]!, hit.state, hit.events, false)).toBe('pass');
    // Only the last tick's events (what the screen used to pass) are not enough to prove a pass.
    expect(lessonVerdict(T.lessons[0]!, hit.state, hit.state.events.slice(-1), false)).not.toBe('pass');
    expect(T.words.qbRun).toMatch(/run.*throw/);
    expect(T.lessons[RUN]!.throwDrill).toBe(false);
  });

  it('only the first lesson plays the demo throws and the ghost thumb', () => {
    expect(T.lessons.map((l) => l.ghost)).toEqual([true, false, false, false]);
  });

  it('lesson 3 is two hitches, one each side, and one corner sitting on the left man; a catch by him is covered', () => {
    const { config, setup, lesson } = lessonPlay(T, 2);
    const s0 = createPlay(config, setup);
    const d = s0.disks.filter((x) => x.side === 'defense');
    expect(d).toHaveLength(1);
    const rx = s0.disks.filter((x) => x.side === 'offense' && x.role !== 'QB');
    expect(rx.map((x) => x.id)).toEqual(['o1', 'o2']);
    // One each side of the ball; the corner over the left man, 3 yards off.
    expect(rx[0]!.pos.x).toBeLessThan(s0.spotX);
    expect(rx[1]!.pos.x).toBeGreaterThan(s0.spotX);
    expect(d[0]!.pos.x).toBeCloseTo(rx[0]!.pos.x, 5);
    expect(d[0]!.pos.y - s0.losY).toBeCloseTo(3, 5);
    const called = step(s0, [{ type: 'callPlay', playId: lesson.playId }], config);
    const play = config.plays.entries.find((p) => p.id === lesson.playId);
    if (play?.type !== 'pass') throw new Error('not a pass');
    expect(Object.values(slotsOf(called)).map((slot) => play.routes[slot])).toEqual(['hitch', 'hitch']);
    // The engine's hitch as it is (the lesson only adds a play that calls it).
    expect(config.routes.entries.find((r) => r.id === 'hitch')).toEqual(DEFAULT_ROUTES.entries.find((r) => r.id === 'hitch'));
    const covered = playLesson(2, 'o1', [], 12);
    expect([...manCovered(covered.state)]).toEqual(['o1']);
    expect(lessonVerdict(lesson, covered.state, covered.events, false)).not.toBe('pass');
    expect(T.words.covered).toBeTruthy();
  });

  it('lesson 3 reads plainly at any throw time: the covered man is covered, the open man open, close to the line and inside the numbers', () => {
    const L = T.lessons[2]!;
    // A throw at every tick from 0.3 s to 3 s after the snap (0.6-6 s at the tutorial's 0.5x), touch and bullet, on 6 seeds.
    const seeds = [1, 2, 3, 7, 11, 19];
    const waits = Array.from({ length: 28 }, (_, k) => 6 + 2 * k);
    const coveredGap: number[] = [];
    let open = 0, openTries = 0, openMinGap = Infinity, maxWide = 0, maxDeep = 0;
    // The numbers: 12 yards in from each sideline.
    const numbersFromMiddle = (w: number) => w / 2 - 12;
    for (const seed of seeds) for (const style of ['touch', 'bullet'] as const) for (const wait of waits) {
      for (const to of ['o1', 'o2']) {
        const r = arrival(2, to, wait, style, seed);
        maxWide = Math.max(maxWide, Math.abs(r.catchAt.x - r.spotX));
        maxDeep = Math.max(maxDeep, r.catchAt.y - r.losY);
        if (to === 'o1') coveredGap.push(r.defenderToCatch);
        else {
          openTries++;
          openMinGap = Math.min(openMinGap, r.defenderToCatch);
          if (lessonVerdict(L, r.state, r.events, false) === 'pass') open++;
        }
      }
    }
    const sorted = coveredGap.slice().sort((a, b) => a - b);
    const q = (f: number) => sorted[Math.floor(f * (sorted.length - 1))]!;
    // Covered: the corner is on the catch point when the ball gets there (median under a yard, 3 in 4 within 2). Bodies
    // (2026-12-06, `body.collision`): he can't stand on the receiver and gives way to him on his route, so the tail is
    // longer than with disks (9 in 10 within 1.7 then; now 0.87 median, 76% within 2, p90 2.46).
    expect(q(0.5)).toBeLessThan(1.2);
    expect(q(0.9)).toBeLessThan(2.7);
    expect(coveredGap.filter((g) => g <= 2).length / coveredGap.length).toBeGreaterThan(0.7);
    // Open: nobody within 8 yards of his catch, and a plain throw to him always completes.
    expect(openMinGap).toBeGreaterThan(8);
    expect(open / openTries).toBe(1);
    // Short and inside: every catch point within 7 yards of the line and inside the numbers.
    const { config } = lessonPlay(T, 2);
    expect(maxDeep).toBeLessThanOrEqual(7);
    expect(maxWide).toBeLessThan(numbersFromMiddle(config.sport.field.widthYds));
  });

  it('every throwing lesson is passed by a plain throw to the right man, whenever it comes', () => {
    for (const [i, L] of T.lessons.entries()) {
      if (!L.throwDrill) continue;
      // The right man: the glowing dot's, or (the read) the one nobody covers.
      const to = L.onlyDot ?? 'o2';
      for (const wait of [4, 8, 12, 16, 24]) {
        const r = playLesson(i, to, [], wait);
        if (L.leaveCovered) expect(manCovered(r.state).has(to)).toBe(false);
        expect(lessonVerdict(L, r.state, r.events, false), `${L.id} after ${wait} ticks`).toBe('pass');
      }
    }
  });

  it('the run lesson is an 80-yard Oklahoma drill: a defender every 20 yards, any move beats him, standing still does not', () => {
    const L = T.lessons[RUN]!;
    const { config: cfg, setup } = lessonPlay(T, RUN);
    const run = (move: 'juke' | 'truck' | 'spin' | null) => {
      let s = createPlay(cfg, setup);
      const los = s.losY;
      const depths = s.disks.filter((d) => d.side === 'defense').map((d) => d.pos.y - los);
      s = step(s, [{ type: 'callPlay', playId: L.playId }, { type: 'snap' }], cfg);
      const beatAt: number[] = [];
      for (let k = 0; k < 3000 && s.phase !== 'resolved'; k++) {
        const t = threatOf(s, cfg);
        const n = s.events.length;
        s = step(s, move && t && t.contactMs < 300 ? [{ type: 'move', move, dir: 1 }] : [], cfg);
        for (const e of s.events.slice(n)) if (e.type === 'move' && e.outcome === 'beat') beatAt.push(s.disks.find((d) => d.id === s.yac?.carrierId)!.pos.y - los);
      }
      return { s, depths, beatAt };
    };
    const still = run(null);
    expect(still.depths.slice().sort((a, b) => a - b)).toEqual([15, 35, 55, 75]);
    expect(lessonPassed(L, still.s, false)).toBe(false);
    for (const move of ['juke', 'truck', 'spin'] as const) {
      const r = run(move);
      expect(r.beatAt).toHaveLength(4);
      // One man at a time: each is met about 20 yards after the last.
      r.beatAt.slice(1).forEach((y, i) => expect(y - r.beatAt[i]!).toBeGreaterThan(15));
      expect(r.s.result?.outcome).toBe('touchdown');
      expect(lessonPassed(L, r.s, false)).toBe(true);
    }
  });

  it('is deterministic: same lesson, same inputs, same play', () => {
    expect(playLesson(2, 'o2').state).toEqual(playLesson(2, 'o2').state);
  });

  it('a miss repeats the lesson; a pass moves on; the last pass ends it', () => {
    expect(nextLesson(T, 0, false)).toBe(0);
    expect(nextLesson(T, 0, true)).toBe(1);
    expect(nextLesson(T, T.lessons.length - 1, true)).toBe('done');
  });
});

describe('the done flag and the first screen', () => {
  const memory = (): KeyValueStore & { data: Map<string, string> } => {
    const data = new Map<string, string>();
    return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
  };

  it('a first open goes to the tutorial; once done, the menu', () => {
    const s = memory();
    expect(tutorialDone(s)).toBe(false);
    expect(firstScreen(s)).toBe('tutorial');
    markTutorialDone(s);
    expect(s.data.get(T.storageKey)).toBe('1');
    expect(firstScreen(s)).toBe('menu');
  });

  it('blocked storage never traps you in the tutorial', () => {
    const throwing: KeyValueStore = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };
    expect(firstScreen(throwing)).toBe('menu');
    expect(firstScreen(null)).toBe('menu');
    expect(() => markTutorialDone(throwing)).not.toThrow();
  });
});
