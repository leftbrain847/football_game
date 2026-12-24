import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, deepMerge, resolveConfig, runPlay } from '../../engine/src';
import { chooseTry, DEFAULT_SCREEN, describePlay, finishPlay, newGame, nextPlay, type GameState, type PlayRecord } from '../../src/game';
import { tryBanner, tryGood, trySituation, TRY_WORDS } from '../../src/game/try_words';

/** A try is told as a try: the screen said "4th & Goal" and then "No gain" for a run that scored one (2026-12-23). */
const xfl = deepMerge(DEFAULT_GAME_CONFIG, { specialTeams: { tries: { mode: 'xfl' } } });
const cfg = resolveConfig(xfl);
const record = (offense: 0 | 1, headline: string): PlayRecord => ({ offense, playId: 'power', outcome: 'continue', yards: 0, headline, detail: '1-point try from the 2' });

/** A game with your touchdown just scored (their kickoff to come), and the try picked: 1 point from the 2. */
function picked(seed: number): GameState {
  const g = newGame(seed, xfl);
  const pending = { ...g, try: { team: 0 as const, after: { ...g.series, score: [6, 0] as [number, number], drive: { ...g.series.drive, offense: 1 as const } }, option: null } };
  return chooseTry(pending, cfg, 0);
}

describe('a try in words', () => {
  it('the score bug names the try in the place of the down', () => {
    const g = newGame(1, xfl);
    expect(trySituation(g)).toBeNull();
    expect(trySituation({ try: { team: 0, after: g.series, option: null } })).toBe(TRY_WORDS.pending);
    expect(trySituation(picked(1))).toBe('1-pt try');
  });

  it('played for real: the banner says good or no good as the score went, never the yards', () => {
    const seen = new Set<boolean>();
    for (let seed = 1; seed <= 24; seed++) {
      const g = picked(seed), n = nextPlay(g, xfl);
      const r = runPlay({ config: n.config, setup: n.setup, inputs: [{ tick: 0, input: { type: 'callPlay', playId: 'power' } }, { tick: 1, input: { type: 'snap' } }], log: false });
      if (!r.state.result) continue;
      const done = finishPlay(g, r.state, 'power', n.config, DEFAULT_SCREEN.flow);
      const scored = done.game.series.score[0] === 7, b = tryBanner(done.record);
      seen.add(scored);
      expect(tryGood(done.record)).toBe(scored);
      expect(b.words.headline).toBe(scored ? 'Try good · +1' : 'Try no good');
      expect([b.good, b.bad]).toEqual([scored, !scored]);
      // What the whistle used to show for it.
      if (scored) expect(describePlay(r.state.result, done.record.outcome, done.record.yards).headline).toBe('No gain');
    }
    expect([...seen].sort()).toEqual([false, true]);
  });

  it('theirs is your bad news when it is good', () => {
    expect(tryBanner(record(1, 'Try good · +2'))).toMatchObject({ good: false, bad: true });
    expect(tryBanner(record(1, 'Try no good'))).toMatchObject({ good: true, bad: false });
  });
});
