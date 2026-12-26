import { describe, expect, it } from 'vitest';
import { createPlay, step, threatOf, type MoveKind, type SimEvent } from '../../engine/src';
import { DEFAULT_TUTORIAL as T, lessonBase, lessonPassed, lessonPlay } from '../../src/game';
import { DEFAULT_DIFFICULTY, difficultyLayer, type DifficultyId } from '../../src/game/difficulty';
import { DEFAULT_NEXT_SETTINGS, nextLayers } from '../../src/game/next';
import { BC_NO_DOWNS } from '../../src/game/next/bc';

const RUN = T.lessons.findIndex((l) => l.id === 'run');
const MOVES = ['juke', 'truck', 'spin', 'stiffArm', 'hurdle'] as const satisfies readonly MoveKind[];
/** Press when the man is this close, ms: across the lesson's own window (`SURE_MOVE`, 0 to 900 ms). */
const TIMINGS = [100, 200, 300, 450, 600, 750, 850];

/** The run lesson as the screen plays it with every Next gameplay feature on: `pick(n)` is the move for the nth press. */
function carry(pick: (n: number) => MoveKind, pressMs: number, dir: -1 | 1 = 1, level: DifficultyId | null = null) {
  const L = T.lessons[RUN]!;
  const { config: cfg, setup } = lessonPlay(T, RUN, [...(level ? [difficultyLayer(lessonBase(T, RUN), { run: level, pass: level }, 'run', 'offense')] : []), ...nextLayers(DEFAULT_NEXT_SETTINGS), BC_NO_DOWNS]);
  let s = step(createPlay(cfg, setup), [{ type: 'callPlay', playId: L.playId }, { type: 'snap' }], cfg);
  const events: SimEvent[] = [...s.events];
  let presses = 0;
  for (let k = 0; k < 4000 && s.phase !== 'resolved'; k++) {
    const t = threatOf(s, cfg);
    const press = !!s.yac && !!t && t.contactMs < pressMs;
    s = step(s, press ? [{ type: 'move', move: pick(presses), dir }] : [], cfg);
    if (s.events.some((e) => e.type === 'move')) presses++;
    events.push(...s.events);
  }
  const moves = events.filter((e) => e.type === 'move');
  const beaten = new Set(moves.filter((e) => e.type === 'move' && e.outcome === 'beat').map((e) => (e.type === 'move' ? e.defenderId : null)));
  // The lesson's claim: he scores, every one of the four was beaten by a move, and no move on a man failed.
  const ok = s.result?.outcome === 'touchdown' && lessonPassed(L, s, false) && beaten.size === 4 && !moves.some((e) => e.type === 'move' && e.outcome === 'held');
  return { s, L, ok, said: `${s.result?.outcome} after ${s.result?.yards.toFixed(1)} yd, ${beaten.size} beaten` };
}

describe('the run lesson with every Next gameplay feature on', () => {
  it('has the features on (Ball carrier, Tackling)', () => {
    const { config } = lessonPlay(T, RUN, [...nextLayers(DEFAULT_NEXT_SETTINGS), BC_NO_DOWNS]);
    expect(config.next.bc.enabled).toBe(true);
    expect(config.next.tk.enabled).toBe(true);
  });

  for (const move of MOVES) {
    it(`the same move every time beats all four: ${move}, at every timing`, () => {
      const short: string[] = [];
      for (const ms of TIMINGS) for (const dir of [-1, 1] as const) {
        const r = carry(() => move, ms, dir);
        if (!r.ok) short.push(`${ms} ms out, dir ${dir}: ${r.said}`);
      }
      expect(short).toEqual([]);
    });
  }

  it('mixed moves beat all four too, in any order, at every timing', () => {
    const short: string[] = [];
    for (let from = 0; from < MOVES.length; from++) for (const stride of [1, 2, 3]) for (const ms of TIMINGS) {
      const r = carry((n) => MOVES[(from + n * stride) % MOVES.length]!, ms);
      if (!r.ok) short.push(`from ${MOVES[from]} by ${stride}, ${ms} ms out: ${r.said}`);
    }
    expect(short).toEqual([]);
  });

  it('at every difficulty level too (the screen lays yours over the lesson)', () => {
    const short: string[] = [];
    for (const { id } of DEFAULT_DIFFICULTY.levels) for (const move of MOVES) for (const ms of TIMINGS) {
      const r = carry(() => move, ms, 1, id);
      if (!r.ok) short.push(`${id}, ${move} ${ms} ms out: ${r.said}`);
    }
    expect(short).toEqual([]);
  });

  it('standing still still fails it', () => {
    const L = T.lessons[RUN]!;
    const { config: cfg, setup } = lessonPlay(T, RUN, [...nextLayers(DEFAULT_NEXT_SETTINGS), BC_NO_DOWNS]);
    let s = step(createPlay(cfg, setup), [{ type: 'callPlay', playId: L.playId }, { type: 'snap' }], cfg);
    for (let k = 0; k < 4000 && s.phase !== 'resolved'; k++) s = step(s, [], cfg);
    expect(lessonPassed(L, s, false)).toBe(false);
  });
});
