/** The drills for the pump fake, the look-off, the Mike, the hit and the pick (src/game/next_drills.ts): done right they pass on every difficulty, done wrong they don't. */
import { describe, expect, it } from 'vitest';
import { createPlay, step, type PlayerInput, type PlayState, type SimEvent } from '../../../engine/src';
import { duBallCue } from '../../../engine/src/sim/next/du_ball';
import { DEFAULT_TUTORIAL, DRILL_GROUPS, drillGroups, drillsFor, lessonBase, lessonPlay, lessonVerdict, NEXT_DRILLS, theirLessonThrow } from '../../../src/game';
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
    const plain = play('pumpFake', hand(null, 2000), level);
    expect(plain.verdict).toBe('miss');
    // He takes it away.
    expect([level, plain.tape.some((e) => e.type === 'interception')]).toEqual([level, true]);
  }));
});

describe('look off', () => {
  const hand = (way: -1 | 0 | 1, forMs: number, ms: number): Hand => (s) => [...(holds(s) ? [{ type: 'qbMove' as const, x: s.timeMs >= 300 && s.timeMs < 300 + forMs ? way : 0, y: 0 }] : []), ...throwAt(s, ms)];
  it('drift right, throw left: he is out of it; stand still, or drift to the throw, and it is no pass', () => each((level) => {
    for (const [f, t] of [[700, 1500], [700, 1700], [900, 2000], [1500, 2300]] as const) expect([level, f, t, play('lookOff', hand(1, f, t), level).verdict]).toEqual([level, f, t, 'pass']);
    const still = play('lookOff', hand(0, 0, 2200), level);
    expect(still.verdict).toBe('miss');
    expect([level, still.tape.some((e) => e.type === 'interception')]).toEqual([level, true]);
    expect(play('lookOff', hand(-1, 900, 2000), level).verdict).toBe('miss');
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

describe('the groups', () => {
  it('hold every drill once, in order; defense is beat a block, hit, pick', () => {
    const g = drillGroups(DEFAULT_NEXT_SETTINGS, true);
    expect(g.map((x) => x.title)).toEqual(DRILL_GROUPS.map((x) => x.title));
    expect(g.flatMap((x) => x.tutorial.lessons.map((l) => l.id)).sort()).toEqual(drillsFor(DEFAULT_NEXT_SETTINGS, true)!.lessons.map((l) => l.id).sort());
    expect(g.find((x) => x.title === 'On defense')!.tutorial.lessons.map((l) => l.id)).toEqual(['rush', 'hit', 'pick']);
    expect(drillGroups(NEXT_NONE)).toEqual([]);
  });
});
