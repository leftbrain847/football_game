// The run lesson's demo: the computer runs the drill with the inputs your stick would send, and beats all four men.
import { describe, expect, it } from 'vitest';
import { createPlay, step, type PlayerInput, type PlayState } from '../../engine/src';
import { DEFAULT_RUN_DEMO, DEFAULT_TUTORIAL, demoMove, lessonPassed, lessonPlay } from '../../src/game';

function runDemo() {
  const i = DEFAULT_TUTORIAL.lessons.findIndex((l) => l.id === 'run');
  const { config, setup, lesson } = lessonPlay(DEFAULT_TUTORIAL, i);
  let s: PlayState = step(createPlay(config, setup), [{ type: 'callPlay', playId: lesson.playId }], config);
  s = step(s, [{ type: 'snap' }], config);
  const done = new Set<string>();
  const made: { tick: number; move: string; defenderId: string }[] = [];
  const events = [...s.events];
  for (let k = 0; k < 2000 && s.phase === 'live'; k++) {
    const m = demoMove(s, config, done);
    const inputs: PlayerInput[] = [];
    if (m) {
      done.add(m.defenderId);
      made.push({ tick: s.tick, move: m.step.move, defenderId: m.defenderId });
      inputs.push(m.input);
    }
    s = step(s, inputs, config);
    events.push(...s.events);
  }
  return { s, made, events, lesson };
}

describe('the run lesson demo', () => {
  it('moves once on each of the four tacklers, in the demo order, and passes the lesson', () => {
    const { s, made, events, lesson } = runDemo();
    expect(made.map((m) => m.move)).toEqual(DEFAULT_RUN_DEMO.steps.map((x) => x.move));
    expect(new Set(made.map((m) => m.defenderId)).size).toBe(4);
    expect(events.filter((e) => e.type === 'move' && e.outcome === 'beat').length).toBe(4);
    expect(lessonPassed(lesson, { result: s.result, events }, true)).toBe(true);
  });

  it('is the same every time (seeded, no clock)', () => {
    expect(runDemo().made).toEqual(runDemo().made);
  });

  it('every step has a label and a gesture, and plays slower than real time', () => {
    for (const st of DEFAULT_RUN_DEMO.steps) {
      expect(st.label.length).toBeGreaterThan(0);
      expect(['up', 'left', 'right', 'circle']).toContain(st.gesture);
    }
    expect(DEFAULT_RUN_DEMO.speed).toBeLessThan(1);
  });
});
