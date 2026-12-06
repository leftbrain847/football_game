import { describe, expect, it } from 'vitest';
import { aiSnapSeconds, aiWantsTimeout, beforeSnap, callTimeout, DEFAULT_GAME_CONFIG, resolveConfig, runPlay, type GameClock, type SeriesState } from '../../engine/src';
import { betweenSnaps, clockNoteWords, clockWords, DEFAULT_SCREEN, finishPlay, newGame, nextPlay, theirCall, type GameState } from '../../src/game';

const base = DEFAULT_GAME_CONFIG;
const cfg = resolveConfig(base);
const flow = { ...DEFAULT_SCREEN.flow, clocked: true };
const ENGINE_RUNS_YOURS = [{ qb: { policy: DEFAULT_GAME_CONFIG.qb.policy }, yac: { carrier: { control: DEFAULT_GAME_CONFIG.yac.carrier.control } } }];

/** A whole clocked game headless: the AI calls both sides, every snap through the screen's own session functions. */
function playClocked(seed: number, max = 400): GameState {
  let g = newGame(seed, base, true);
  for (let i = 0; i < max && !g.over; i++) {
    const n = nextPlay(g, base, null, null, ENGINE_RUNS_YOURS);
    const id = theirCall(g, base);
    const r = runPlay({ config: n.config, setup: n.setup, inputs: [{ tick: 0, input: { type: 'callPlay', playId: id } }, { tick: 1, input: { type: 'snap' } }], log: false });
    g = finishPlay(g, r.state, id, n.config, flow).game;
  }
  return g;
}

const at = (score: [number, number], offense: 0 | 1): SeriesState => ({ score, drive: { offense, down: 1, distance: 10, yardsToGoal: 60, spotX: 26.65, plays: 3 }, plays: 20, last: null });
const late = (over: Partial<GameClock> = {}): GameClock => ({ ...newGame(1, base, true).clock!, quarter: 4, secondsLeft: 100, running: true, playClock: 40, twoMinuteWarned: true, ...over });

describe('the clock on the game screen (league rules)', () => {
  it('a drive-count game has no clock, as before', () => {
    const g = newGame(5, base);
    expect(g.clock).toBeUndefined();
    expect(betweenSnaps(g, cfg)).toBe(g);
  });

  it('the team behind late calls a timeout, the one ahead milks the play clock: the engine rules the league plays by', () => {
    const series = at([7, 3], 0), clock = late();
    const g: GameState = { ...newGame(1, base, true), series, clock };
    const out = betweenSnaps(g, cfg);
    // Team 1 (defending, behind) stops it; team 0 has the ball and the lead, so it uses the play clock.
    expect(aiWantsTimeout(series, clock, 1, cfg)).toBe(true);
    const want = beforeSnap(series, callTimeout(clock, 1, cfg), aiSnapSeconds(series, callTimeout(clock, 1, cfg), cfg), cfg);
    expect(out.clock).toEqual(want.clock);
    expect(out.clock!.timeouts).toEqual([3, 2]);
    expect(out.clockNote).toEqual({ timeouts: [1], ended: null });
    expect(clockNoteWords(out.clockNote, ['HOM', 'AWY'])).toBe('Timeout, AWY');
  });

  it('ahead late with the clock running, the offense milks it: the clock runs down by the AI tempo', () => {
    const series = at([3, 10], 1), clock = late({ timeouts: [0, 3] });
    const out = betweenSnaps({ ...newGame(1, base, true), series, clock }, cfg);
    expect(out.clock!.secondsLeft).toBe(100 - Math.min(cfg.clock.ai.milkSeconds, 39));
    expect(out.clockNote!.timeouts).toEqual([]);
  });

  it('only managed teams call timeouts', () => {
    const series = at([7, 3], 0), clock = late();
    const out = betweenSnaps({ ...newGame(1, base, true), series, clock }, cfg, [0]);
    expect(out.clock!.timeouts).toEqual([3, 3]);
  });

  it('time running out ends the game at the final whistle', () => {
    const series = at([7, 3], 0), clock = late({ secondsLeft: 20, timeouts: [3, 0] });
    const out = betweenSnaps({ ...newGame(1, base, true), series, clock }, cfg);
    expect(out.over).toBe(true);
    expect(out.clock!.phase).toBe('final');
    expect(out.clockNote!.ended).toBe('game');
  });

  it('a whole clocked game plays four quarters to a final whistle, with halftime and AI timeouts along the way', () => {
    let timeouts = 0, halves = 0, games = 0;
    for (const seed of [1, 2, 3, 4]) {
      const g = playClocked(seed);
      expect(g.over).toBe(true);
      expect(g.clock!.phase).toBe('final');
      expect(g.clock!.quarter).toBeGreaterThanOrEqual(4);
      timeouts += 6 - g.clock!.timeouts[0] - g.clock!.timeouts[1];
      halves += g.clock!.quarter >= 3 ? 1 : 0;
      games++;
      expect(g.log.length).toBeGreaterThan(20);
    }
    expect(halves).toBe(games);
    // Timeouts reset at the half, so the second half's left over counts here: some were called in these games.
    expect(timeouts).toBeGreaterThan(0);
  });

  it('the situation line reads the clock', () => {
    const g = newGame(1, base, true);
    expect(clockWords(g.series, g.clock!, cfg)).toBe('Q1 5:00 · TO 3–3');
  });
});
