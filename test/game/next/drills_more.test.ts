/** The drills for the pump fake, the look-off, the Mike, the hit and the pick (src/game/next_drills.ts): done right they pass on every difficulty, done wrong they don't. */
import { describe, expect, it } from 'vitest';
import { createPlay, step, type PlayerInput, type PlayState, type SimEvent } from '../../../engine/src';
import { duBallCue } from '../../../engine/src/sim/next/du_ball';
import { catchDots, DEFAULT_CONTROLS, DEFAULT_TUTORIAL, DRILL_GROUPS, drillGroups, drillsFor, lessonBase, lessonPlay, lessonVerdict, NEXT_DRILLS, theirLessonThrow } from '../../../src/game';
import { DEFAULT_DIFFICULTY, difficultyLayer } from '../../../src/game/difficulty';
import { DEFAULT_NEXT_SETTINGS, NEXT_NONE, nextLayers } from '../../../src/game/next';

const LEVELS = DEFAULT_DIFFICULTY.levels.map((l) => l.id), allOn = nextLayers({ on: true, off: [] });
type Hand = (s: PlayState, config: ReturnType<typeof lessonPlay>['config']) => PlayerInput[];
/** A drill alone as the screen runs it, their throw in it, with a hand on the controls. */
function play(id: string, hand: Hand, level: (typeof LEVELS)[number], before: PlayerInput[] = [], more = allOn) {
  const t = { ...DEFAULT_TUTORIAL, lessons: NEXT_DRILLS.filter((d) => d.lesson.id === id).map((d) => d.lesson) }, d = t.lessons[0]!;
  const axis = d.playId === 'insideZone' ? 'run' : 'pass';
  const { config, setup, lesson } = lessonPlay(t, 0, [difficultyLayer(lessonBase(t, 0), { run: level, pass: level }, axis, d.defend ? 'defense' : 'offense'), ...more]);
  let s = createPlay(config, setup);
  s = step(s, [{ type: 'callPlay', playId: lesson.playId }, ...(d.defend ? [{ type: 'controlDefender' as const, defenderId: d.defend }] : []), ...before], config);
  s = step(s, [{ type: 'snap' }], config);
  const tape: SimEvent[] = [...s.events];
  while (s.phase !== 'resolved' && s.timeMs < 30000) {
    const theirs = d.defend ? theirLessonThrow(d, s) : null;
    s = step(s, [...(theirs ? [theirs] : []), ...hand(s, config)], config);
    tape.push(...s.events);
  }
  return { s, tape, verdict: lessonVerdict(lesson, s, tape, false) };
}
const each = (f: (level: (typeof LEVELS)[number]) => void) => LEVELS.forEach(f);
const holds = (s: PlayState) => s.ball.status === 'held' && !s.yac && s.phase === 'live';
const throwAt = (s: PlayState, ms: number): PlayerInput[] => (holds(s) && s.timeMs >= ms ? [{ type: 'throw', receiverId: 'o1' }] : []);

describe('pump fake', () => {
  const hand = (fakeAt: number | null, ms: number): Hand => { let faked = false; return (s) => {
    const x = s.disks.find((d) => d.id === 'o1')!;
    if (fakeAt !== null && !faked && s.timeMs >= fakeAt) { faked = true; return [{ type: 'pumpFake', x: x.pos.x, y: x.pos.y + 6 }]; }
    return throwAt(s, ms);
  }; };
  it('a fake, a beat, then the throw: open every time; with no fake the deep man has it', () => each((level) => {
    for (const [f, t] of [[500, 1500], [600, 1800], [900, 2000], [1200, 2600], [1200, 3200]] as const) expect([level, f, t, play('pumpFake', hand(f, t), level).verdict]).toEqual([level, f, t, 'pass']);
    expect([level, play('pumpFake', hand(900, 2000), level, [], []).verdict]).toEqual([level, 'pass']);
    const plain = play('pumpFake', hand(null, 2000), level);
    expect(plain.verdict).toBe('miss');
    // He takes it away.
    expect([level, plain.tape.some((e) => e.type === 'interception')]).toEqual([level, true]);
  }));
});

describe('look off', () => {
  /** Drift `way` for `forMs` from `from`, then tap his dot `after` later: what a finger on the screen sends. */
  const hand = (way: number, from: number, forMs: number, after: number, style: 'touch' | 'bullet'): Hand => (s, c) => {
    if (!holds(s)) return [];
    const dot = s.timeMs >= from + forMs + after ? catchDots(s, c, DEFAULT_CONTROLS.dots).find((d) => d.receiverId === 'o1') : undefined;
    return [{ type: 'qbMove', x: s.timeMs >= from && s.timeMs < from + forMs ? way : 0, y: 0 }, ...(dot ? [{ type: 'throwAt' as const, x: dot.at.x, y: dot.at.y, style }] : [])];
  };
  it('push right, throw left when he has gone: touch or bullet, soon or a second late, it is there', () => each((level) => {
    for (const style of ['touch', 'bullet'] as const) for (const from of [300, 700]) for (const forMs of [700, 1000]) for (const after of [0, 200, 500])
      expect([level, style, from, forMs, after, play('lookOff', hand(0.65, from, forMs, after, style), level).verdict]).toEqual([level, style, from, forMs, after, 'pass']);
    // A full push too, short or long, with the stick let go before the throw.
    for (const forMs of [500, 1000, 1300]) expect([level, forMs, play('lookOff', hand(1, 300, forMs, 300, 'touch'), level).verdict]).toEqual([level, forMs, 'pass']);
    // ...and with nothing but its own feature on.
    expect([level, play('lookOff', hand(0.65, 300, 900, 200, 'touch'), level, [], []).verdict]).toEqual([level, 'pass']);
  }));
  it('stand still, or drift to the throw, and it is no pass; standing still, a bullet is his on every level', () => each((level) => {
    const still = play('lookOff', hand(0, 300, 0, 1500, 'bullet'), level);
    expect(still.verdict).toBe('miss');
    expect([level, still.tape.some((e) => e.type === 'interception')]).toEqual([level, true]);
    expect(play('lookOff', hand(-0.65, 300, 900, 200, 'touch'), level).verdict).toBe('miss');
  }));
});

describe('name the Mike', () => {
  const mike = (id: string): PlayerInput[] => [{ type: 'lineCall', call: 'mike', id, dir: 0 }];
  it('the man who comes, named: time to throw; the other man named, or nobody: no pass', () => each((level) => {
    for (const ms of [1500, 2000, 2600]) expect([level, ms, play('mike', (s) => throwAt(s, ms), level, mike('d2')).verdict]).toEqual([level, ms, 'pass']);
    expect(play('mike', (s) => throwAt(s, 2000), level, mike('d3')).verdict).toBe('miss');
    expect(play('mike', (s) => throwAt(s, 2000), level).verdict).toBe('miss');
  }));
});

describe.each([['hit', 'hit'], ['pick', 'jump']] as const)('%s', (id, kind) => {
  const move = id === 'hit' ? 'hit' as const : 'pick' as const;
  const at = (ms: number | null): Hand => { let done = false; return (s, c) => {
    const cue = duBallCue(s, c);
    if (ms === null || done || cue?.kind !== kind || cue.bestInMs > ms) return [];
    done = true;
    return [{ type: 'defMove', move }];
  }; };
  it('as the ring closes it lands; far too soon, or never, it does not', () => each((level) => {
    for (const ms of [200, 100, 50, 0, -50, -100]) expect([level, ms, play(id, at(ms), level).verdict]).toEqual([level, ms, 'pass']);
    expect([level, 'soon', play(id, at(100000), level).verdict]).toEqual([level, 'soon', 'miss']);
    expect([level, 'never', play(id, at(null), level).verdict]).toEqual([level, 'never', 'miss']);
  }));
  it('the ring is up long enough to see it close', () => {
    const cues: number[] = [];
    play(id, (s, c) => { const cue = duBallCue(s, c); if (cue?.kind === kind) cues.push(cue.bestInMs); return []; }, 'pro');
    expect(cues[0]).toBeGreaterThanOrEqual(350);
  });
});

it('each works with only its own feature on, too', () => each((level) => {
  const alone = (id: string, hand: Hand, before: PlayerInput[] = []) => play(id, hand, level, before, []).verdict;
  expect(alone('mike', (s) => throwAt(s, 2000), [{ type: 'lineCall', call: 'mike', id: 'd2', dir: 0 }])).toBe('pass');
  for (const [id, kind] of [['hit', 'hit'], ['pick', 'jump']] as const) {
    let done = false;
    expect([level, id, alone(id, (s, c) => {
      const cue = duBallCue(s, c);
      if (done || cue?.kind !== kind || cue.bestInMs > 0) return [];
      done = true;
      return [{ type: 'defMove', move: id }];
    })]).toEqual([level, id, 'pass']);
  }
}));

describe('the groups', () => {
  it('hold every drill once, in order; defense is beat a block, hit, pick', () => {
    const g = drillGroups(DEFAULT_NEXT_SETTINGS, true);
    expect(g.map((x) => x.title)).toEqual(DRILL_GROUPS.map((x) => x.title));
    expect(g.flatMap((x) => x.tutorial.lessons.map((l) => l.id)).sort()).toEqual(drillsFor(DEFAULT_NEXT_SETTINGS, true)!.lessons.map((l) => l.id).sort());
    expect(g.find((x) => x.title === 'On defense')!.tutorial.lessons.map((l) => l.id)).toEqual(['rush', 'hit', 'pick']);
    expect(drillGroups(NEXT_NONE)).toEqual([]);
  });
});
