import { describe, expect, it } from 'vitest';
import { aiSnapSeconds, beforeSnap, callTimeout, DEFAULT_GAME_CONFIG, resolveConfig, runPlay, type GameClock, type SeriesState } from '../../engine/src';
import {
  betweenSnaps,
  canCallTimeout,
  canHurry,
  clockWords,
  controlsHelp,
  DEFAULT_SCREEN,
  DEFAULT_YOUR_CLOCK,
  finishPlay,
  hurrySnapSeconds,
  newGame,
  nextPlay,
  quickCalls,
  setHurry,
  theirCall,
  timeoutLabel,
  yourTimeout,
  type GameState,
  type PlayRecord,
} from '../../src/game';

const base = DEFAULT_GAME_CONFIG;
const cfg = resolveConfig(base);
const flow = { ...DEFAULT_SCREEN.flow, clocked: true };

const at = (score: [number, number], offense: 0 | 1): SeriesState => ({ score, drive: { offense, down: 2, distance: 6, yardsToGoal: 50, spotX: 26.65, plays: 3 }, plays: 20, last: null });
const clockAt = (over: Partial<GameClock> = {}): GameClock => ({ ...newGame(1, base, true).clock!, quarter: 2, secondsLeft: 250, running: true, playClock: 40, ...over });
/** A gap the rule ran: you lead early in the second quarter, so nobody's rule calls a timeout and the clock runs off. */
const gapped = (offense: 0 | 1 = 0, clock = clockAt()): { before: GameState; after: GameState } => {
  const before: GameState = { ...newGame(3, base, true), series: at([7, 3], offense), clock };
  return { before, after: betweenSnaps(before, cfg) };
};

describe('your timeout', () => {
  it('stops the clock exactly as the AI timeout does, and counts yours down', () => {
    const { before, after } = gapped(0);
    expect(after.clock!.secondsLeft).toBe(250 - aiSnapSeconds(before.series, before.clock!, cfg));
    expect(canCallTimeout(after)).toBe(true);
    const t = yourTimeout(after, cfg);
    // The same engine rules the AI timeouts run through: callTimeout, then the snap off a stopped clock.
    const stopped = callTimeout(before.clock!, 0, cfg);
    expect(t.clock).toEqual(beforeSnap(before.series, stopped, aiSnapSeconds(before.series, stopped, cfg), cfg).clock);
    expect(t.clock!.secondsLeft).toBe(250);
    expect(t.clock!.running).toBe(false);
    expect(t.clock!.timeouts).toEqual([2, 3]);
    expect(t.clockNote).toEqual({ timeouts: [0], ended: null });
    expect(t.series).toEqual(after.series);
    // One a gap: a second press changes nothing.
    expect(canCallTimeout(t)).toBe(false);
    expect(yourTimeout(t, cfg)).toBe(t);
  });

  it('works on defense too, and not with none left', () => {
    const { after } = gapped(1);
    const t = yourTimeout(after, cfg);
    expect(t.clock!.timeouts).toEqual([2, 3]);
    expect(t.clock!.secondsLeft).toBe(250);
    const none = gapped(1, clockAt({ timeouts: [0, 3] })).after;
    expect(canCallTimeout(none)).toBe(false);
    expect(yourTimeout(none, cfg)).toBe(none);
  });

  it('three timeouts count down one by one over three gaps', () => {
    let g = gapped(0).after;
    for (const left of [2, 1, 0]) {
      g = yourTimeout(g, cfg);
      expect(g.clock!.timeouts[0]).toBe(left);
      // The next gap, with the clock running again after a play.
      g = betweenSnaps({ ...g, clock: { ...g.clock!, running: true, playClock: 40 } }, cfg);
    }
    expect(canCallTimeout(g)).toBe(false);
  });

  it('before the game first gap it is taken on the clock as it stands', () => {
    const g = newGame(2, base, true);
    const t = yourTimeout(g, cfg);
    expect(t.clock!.timeouts).toEqual([2, 3]);
    expect(t.clockNote!.timeouts).toEqual([0]);
  });

  it('is not on offer once the gap ended a period, while a try waits, or in a drive-count game', () => {
    const ended = gapped(0, clockAt({ secondsLeft: 5, twoMinuteWarned: true, timeouts: [3, 0] })).after;
    expect(ended.clockNote!.ended).toBe('half');
    expect(canCallTimeout(ended)).toBe(false);
    expect(canCallTimeout({ ...gapped(0).after, try: { team: 0, after: at([7, 3], 0), option: null } })).toBe(false);
    expect(canCallTimeout(newGame(1, base))).toBe(false);
  });
});

describe('your hurry-up', () => {
  it('snaps with the fewest play-clock seconds the rules allow, and holds while the clock runs', () => {
    const { before, after } = gapped(0);
    expect(canHurry(after)).toBe(true);
    const h = setHurry(after, cfg, true);
    expect(h.hurry).toBe(true);
    expect(hurrySnapSeconds(before.clock!, cfg)).toBe(cfg.clock.ai.hurrySeconds);
    expect(h.clock!.secondsLeft).toBe(250 - cfg.clock.ai.hurrySeconds);
    expect(h.clock!.secondsLeft).toBeGreaterThan(after.clock!.secondsLeft);
    // The next gap with the clock running: still hurrying.
    const next = betweenSnaps({ ...h, clock: { ...h.clock!, running: true, playClock: 40 } }, cfg);
    expect(next.hurry).toBe(true);
    expect(next.clock!.secondsLeft).toBe(h.clock!.secondsLeft - cfg.clock.ai.hurrySeconds);
    // A gap that starts with the clock stopped (an incompletion): it ends, and the coach's tempo is back.
    const stop = betweenSnaps({ ...next, clock: { ...next.clock!, running: false, playClock: 25 } }, cfg);
    expect(stop.hurry).toBe(false);
  });

  it('off keeps this snap time and ends it from the next gap', () => {
    const h = setHurry(gapped(0).after, cfg, true);
    const off = setHurry(h, cfg, false);
    expect(off.hurry).toBe(false);
    expect(off.clock).toEqual(h.clock);
    const next = betweenSnaps({ ...off, clock: { ...off.clock!, running: true, playClock: 40 } }, cfg);
    expect(next.clock!.secondsLeft).toBe(off.clock!.secondsLeft - aiSnapSeconds(off.series, { ...off.clock!, running: true, playClock: 40 }, cfg));
  });

  it('only on your ball; a timeout after it keeps it on', () => {
    expect(canHurry(gapped(1).after)).toBe(false);
    expect(setHurry(gapped(1).after, cfg, true).hurry).toBeUndefined();
    const t = yourTimeout(setHurry(gapped(0).after, cfg, true), cfg);
    expect(t.hurry).toBe(true);
    expect(t.clock!.timeouts[0]).toBe(2);
  });

  it('the situation line says so', () => {
    const g = setHurry(gapped(0).after, cfg, true);
    expect(clockWords(g.series, g.clock!, cfg, DEFAULT_YOUR_CLOCK.words.hurryLine)).toMatch(/· Hurry-up$/);
    expect(clockWords(g.series, g.clock!, cfg)).not.toMatch(/Hurry/);
  });

  it('quick calls: your recent plays, newest first, each once, only ones you can call', () => {
    const r = (offense: 0 | 1, playId: string): PlayRecord => ({ offense, playId, outcome: 'continue', yards: 0, headline: '', detail: '' });
    const log = [r(0, 'a'), r(1, 'x'), r(0, 'b'), r(0, 'a'), r(0, 'gone'), r(1, 'y'), r(0, 'c')];
    expect(quickCalls(log, (id) => id !== 'gone', 3)).toEqual(['c', 'a', 'b']);
    expect(quickCalls([], () => true)).toEqual([]);
    expect(timeoutLabel(2)).toBe('Timeout (2)');
  });
});

describe('nobody pressing: the clock as before', () => {
  it('a whole AI-run clocked game carries no hurry flag, and its timeouts are the rule', () => {
    let g = newGame(4, base, true);
    for (let i = 0; i < 400 && !g.over; i++) {
      const n = nextPlay(g, base, null, null, [{ qb: { policy: base.qb.policy }, yac: { carrier: { control: base.yac.carrier.control } } }]);
      const id = theirCall(g, base);
      const r = runPlay({ config: n.config, setup: n.setup, inputs: [{ tick: 0, input: { type: 'callPlay', playId: id } }, { tick: 1, input: { type: 'snap' } }], log: false });
      g = finishPlay(g, r.state, id, n.config, flow).game;
      expect('hurry' in g).toBe(false);
      expect(g.gap?.you ?? {}).toEqual({});
    }
    expect(g.over).toBe(true);
  });

  it('the Controls sheet lists Timeout and Hurry-up only for clocked games', () => {
    const rows = (clocked: boolean, mode: 'touch' | 'keys' = 'touch') => controlsHelp(mode, undefined, undefined, undefined, { clocked }).find((s) => s.title === 'Between plays')!.rows.map((x) => `${x.action}: ${x.how}`);
    expect(rows(false).some((x) => /Timeout|Hurry/.test(x))).toBe(false);
    expect(rows(true).some((x) => x.startsWith('Timeout'))).toBe(true);
    expect(rows(true).some((x) => x.startsWith('Hurry-up'))).toBe(true);
    expect(rows(true, 'keys').join(' ')).toMatch(/O: the clock stops/);
  });
});
