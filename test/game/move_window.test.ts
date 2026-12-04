// Move timing windows: wider in the tutorial and on the Rookie running game, Pro as built; the coaching notes judge
// early and late against whichever window the snap played under.
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, deepMerge, resolveConfig, type SimEvent } from '../../engine/src';
import { DEFAULT_DIFFICULTY, difficultyLayer, scaleWindow } from '../../src/game/difficulty';
import { coachNote, DEFAULT_COACH as C, DEFAULT_TUTORIAL, lessonPlay, TUTORIAL_MOVE_WINDOW, type CoachInput } from '../../src/game';

const base = deepMerge(DEFAULT_GAME_CONFIG, {});
const pro = resolveConfig(base).moves;
const at = (run: 'rookie' | 'pro' | 'allPro' | 'legend') => resolveConfig(base, difficultyLayer(base, { run, pass: 'pro' }, 'run', 'offense')).moves;
const mv = (outcome: 'held' | 'whiff', timeMs: number): SimEvent => ({ type: 'move', carrierId: 'o1', move: 'juke', dir: -1, outcome, defenderId: outcome === 'whiff' ? null : 'd1', timing: 1, timeMs });
const fact = (timeMs: number, contactMs: number): CoachInput => ({ kind: 'move', move: 'juke', timeMs, contactMs, ydsAt: 3 });

describe('move windows', () => {
  it('scaleWindow widens about the middle, never before contact, slack with it', () => {
    expect(scaleWindow({ fromMs: 150, toMs: 500, slackMs: 300 }, 2)).toEqual({ fromMs: 0, toMs: 675, slackMs: 600 });
    expect(scaleWindow({ fromMs: 150, toMs: 500, slackMs: 300 }, 1)).toEqual({ fromMs: 150, toMs: 500, slackMs: 300 });
  });

  it('Rookie running game: every move window wider; Pro, All-Pro and Legend as built; the passing game never touches them', () => {
    const rookie = at('rookie');
    for (const [id, spec] of Object.entries(pro.moves)) {
      const w = spec.window;
      const r = rookie.moves[id as keyof typeof pro.moves].window;
      if (!w) {
        expect(r).toBeNull();
        continue;
      }
      expect(r!.toMs - r!.fromMs).toBeGreaterThan(w.toMs - w.fromMs);
      expect(r!.slackMs).toBeGreaterThan(w.slackMs);
      for (const lvl of ['pro', 'allPro', 'legend'] as const) expect(at(lvl).moves[id as keyof typeof pro.moves].window).toEqual(w);
    }
    expect(DEFAULT_DIFFICULTY.knobs.pass.moveWindow).toBe(0);
    expect(resolveConfig(base, difficultyLayer(base, { run: 'pro', pass: 'rookie' }, 'pass', 'offense')).moves.moves.juke.window).toEqual(pro.moves.juke.window);
  });

  it('the tutorial drill uses its wide window on every move', () => {
    const i = DEFAULT_TUTORIAL.lessons.findIndex((l) => l.id === 'run');
    const m = lessonPlay(DEFAULT_TUTORIAL, i).config.moves.moves;
    for (const k of ['juke', 'spin', 'truck', 'stiffArm', 'hurdle'] as const) expect(m[k].window).toEqual(TUTORIAL_MOVE_WINDOW);
    expect(TUTORIAL_MOVE_WINDOW.toMs - TUTORIAL_MOVE_WINDOW.fromMs).toBeGreaterThan(pro.moves.juke.window!.toMs - pro.moves.juke.window!.fromMs);
  });

  it('coaching notes: early and late against the widened window, not the engine\'s', () => {
    const w = pro.moves.juke.window!;
    const r = at('rookie').moves.juke.window!;
    // Just past Pro's far edge: early at Pro, inside the window on Rookie (held: he won anyway).
    const justEarly = w.toMs + 40;
    expect(justEarly).toBeLessThan(r.toMs);
    expect(coachNote([mv('held', 2000)], [fact(2000, justEarly)], pro)?.text).toBe(C.words.early);
    expect(coachNote([mv('held', 2000)], [fact(2000, justEarly)], at('rookie'))?.text).toBe(C.words.wonAnyway);
    // Past Rookie's far edge it is early on Rookie too.
    expect(coachNote([mv('held', 2000)], [fact(2000, r.toMs + 40)], at('rookie'))?.text).toBe(C.words.early);
    const t = TUTORIAL_MOVE_WINDOW;
    const tut = { moves: { ...pro.moves, juke: { ...pro.moves.juke, window: t } } };
    expect(coachNote([mv('held', 2000)], [fact(2000, t.toMs - 50)], tut)?.text).toBe(C.words.wonAnyway);
    expect(coachNote([mv('held', 2000)], [fact(2000, t.toMs + 50)], tut)?.text).toBe(C.words.early);
  });
});
