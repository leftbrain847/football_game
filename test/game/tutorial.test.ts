import { describe, expect, it } from 'vitest';
import { createPlay, step, threatOf, type PlayerInput, type PlayState, type ResolvedConfig, type SimEvent } from '../../engine/src';
import { completedPass, DEFAULT_TUTORIAL as T, firstScreen, lessonPassed, lessonPlay, lessonVerdict, markTutorialDone, nextLesson, tutorialDone, type KeyValueStore } from '../../src/game';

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

describe('tutorial lessons', () => {
  it('has three short lessons: throw, read, run', () => {
    expect(T.lessons.map((l) => l.id)).toEqual(['throw', 'read', 'run']);
  });

  it('lesson 1 has no defenders and one receiver; a catch passes, no throw misses', () => {
    const { config, setup } = lessonPlay(T, 0);
    const s = createPlay(config, setup);
    expect(s.disks.filter((d) => d.side === 'defense')).toHaveLength(0);
    expect(s.disks.filter((d) => d.side === 'offense' && d.role !== 'QB').map((d) => d.id)).toEqual([T.lessons[0]!.onlyDot]);
    const hit = playLesson(0, 'o1');
    expect(hit.state.result?.outcome).toBe('catch');
    expect(lessonPassed(T.lessons[0]!, hit.state, false)).toBe(true);
    const none = playLesson(0, null);
    expect(lessonPassed(T.lessons[0]!, none.state, false)).toBe(false);
  });

  it('a throwing drill passes only on a completed forward pass: a QB run is its own verdict, with its words', () => {
    for (const i of [0, 1]) {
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
    expect(T.lessons[2]!.throwDrill).toBe(false);
  });

  it('only the first lesson shows the ghost finger', () => {
    expect(T.lessons.map((l) => l.ghost)).toEqual([true, false, false]);
  });

  it('lesson 2 has one defender on one of two receivers', () => {
    const { config, setup } = lessonPlay(T, 1);
    const s = createPlay(config, setup);
    expect(s.disks.filter((d) => d.side === 'defense')).toHaveLength(1);
    expect(s.disks.filter((d) => d.side === 'offense' && d.role !== 'QB')).toHaveLength(2);
  });

  it('lesson 3 is an 80-yard Oklahoma drill: a defender every 20 yards, any move beats him, standing still does not', () => {
    const L = T.lessons[2]!;
    const { config: cfg, setup } = lessonPlay(T, 2);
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
    expect(playLesson(1, 'o2').state).toEqual(playLesson(1, 'o2').state);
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
