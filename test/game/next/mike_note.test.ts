/** The line after a play on the linebacker you named the Mike (src/game/next/mike_note.ts), from who really rushed. */
import { describe, expect, it } from 'vitest';
import { createPlay, step, type PlayState } from '../../../engine/src';
import { DEFAULT_TUTORIAL, lessonPlay, NEXT_DRILLS } from '../../../src/game';
import { mikeCall, mikeWords, type MikeCall } from '../../../src/game/next/mike_note';

const who = (id: string) => `#${id}`;
const drill = { ...DEFAULT_TUTORIAL, lessons: NEXT_DRILLS.filter((d) => d.lesson.id === 'mike').map((d) => d.lesson) };
/** The Mike drill's snap, `d2` coming and `d3` staying, with this man named. */
function named(id: string | null): MikeCall | null {
  const { config, setup, lesson } = lessonPlay(drill, 0);
  let s: PlayState = step(createPlay(config, setup), [{ type: 'callPlay', playId: lesson.playId }, ...(id ? [{ type: 'lineCall' as const, call: 'mike' as const, id, dir: 0 as const }] : [])], config);
  expect(mikeCall(s)).toBeNull();
  s = step(s, [{ type: 'snap' }], config);
  for (let i = 0; i < 5; i++) s = step(s, [], config);
  return mikeCall(s);
}

describe('the line after the play', () => {
  it('the man who came: right; the man who stayed: wrong, and who came instead; nobody named: nothing', () => {
    expect(mikeWords(named('d2')!, who)).toEqual({ text: 'You named the right man: #d2 came, and your line was ready', tone: 'good' });
    expect(mikeWords(named('d3')!, who)).toEqual({ text: 'Wrong man: #d3 dropped back and #d2 came', tone: 'bad' });
    expect(named(null)).toBeNull();
  });
  it('no linebacker came: neither right nor wrong', () => {
    expect(mikeWords({ named: 'd4', came: false, others: [] }, who).tone).toBe('plain');
  });
});
