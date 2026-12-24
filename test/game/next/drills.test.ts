import { describe, expect, it } from 'vitest';
import { createPlay, step, type PlayState, type SimEvent } from '../../../engine/src';
import { DEFAULT_TUTORIAL, drillsFor, drillsTile, lessonPlay, lessonVerdict, NEXT_DRILLS } from '../../../src/game';
import { DEFAULT_NEXT_SETTINGS, NEXT_FEATURES } from '../../../src/game/next';

const ON = { on: true, off: [] };
/** A drill alone, as the screen runs it, with a hand on the stick. */
function play(id: string, stick: (s: PlayState) => { x: number; y: number } | null, seed?: number) {
  const t = { ...DEFAULT_TUTORIAL, lessons: NEXT_DRILLS.filter((d) => d.lesson.id === id).map((d) => d.lesson) };
  const { config, setup, lesson } = lessonPlay(t, 0);
  let s = createPlay(config, seed === undefined ? setup : { ...setup, seed });
  s = step(s, [{ type: 'callPlay', playId: lesson.playId }, { type: 'snap' }], config);
  const tape: SimEvent[] = [...s.events];
  while (s.phase !== 'resolved' && s.timeMs < 30000) {
    s = step(s, [{ type: 'steer', ...(stick(s) ?? { x: 0, y: 0 }) }], config);
    tape.push(...s.events.filter((e) => !tape.includes(e)));
  }
  return { s, tape, verdict: lessonVerdict(lesson, s, tape, false) };
}
const up = () => ({ x: 0, y: 1 });
const SEEDS = [undefined, 1, 2, 3, 4, 5, 6, 8, 9, 10];

describe('the Next gameplay drills', () => {
  it('none while Next gameplay is off, or with their feature switched off', () => {
    expect(drillsFor(DEFAULT_NEXT_SETTINGS)).toBeNull();
    expect(drillsFor({ on: true, off: NEXT_DRILLS.map((d) => d.feature) })).toBeNull();
    expect(drillsFor(ON)!.lessons.length).toBeGreaterThan(0);
    expect(drillsTile({ lessons: [DEFAULT_TUTORIAL.lessons[0]!] })).toBe('One quick drill');
  });

  it('each belongs to a real feature and has its own words, and the first tutorial is untouched', () => {
    for (const d of NEXT_DRILLS) {
      expect(NEXT_FEATURES.map((f) => f.id)).toContain(d.feature);
      expect(DEFAULT_TUTORIAL.lessons.map((l) => l.id)).not.toContain(d.lesson.id);
      expect(d.lesson.hint.touch).not.toMatch(/key/i);
    }
    expect(drillsFor(ON)!.storageKey).not.toBe(DEFAULT_TUTORIAL.storageKey);
  });

  it('stumble: following the arrow saves him; running straight on or letting go does not', () => {
    for (const seed of SEEDS) {
      const good = play('stumble', (s) => (s.stumble && s.stumble.graceUntilMs === undefined ? s.stumble.lean : up()), seed);
      expect(good.tape.some((e) => e.type === 'stumble' && e.phase === 'start')).toBe(true);
      expect(good.verdict).toBe('pass');
      expect(good.s.timeMs).toBeLessThan(15000);
      expect(play('stumble', up, seed).verdict).toBe('miss');
      expect(play('stumble', (s) => (s.stumble ? null : up()), seed).verdict).toBe('miss');
    }
  });
});
