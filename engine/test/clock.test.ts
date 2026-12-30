import { describe, expect, it } from 'vitest';
import {
  afterPlay,
  aiSnapSeconds,
  aiWantsTimeout,
  applyPlay,
  beforeSnap,
  callTimeout,
  clockEventOfKick,
  clockEventOfPlay,
  noTimeToKick,
  createPlay,
  formatClock,
  newDrive,
  scoreboard,
  secondsLeftInGame,
  startClock,
  startSeries,
  type ClockEvent,
  type GameClock,
  type KickResult,
  type PlayResult,
  type PlayState,
  type SeriesState,
} from '../src';
import { simMatch } from '../tune/stats';
import { fullConfig } from './helpers';

const cfg = fullConfig();
const C = cfg.clock;
const series0 = startSeries(cfg);
const clock0 = startClock(series0, cfg);
const at = (quarter: number, secondsLeft: number, over: Partial<GameClock> = {}): GameClock => ({ ...clock0, quarter, secondsLeft, ...over });
const scored = (score: [number, number], offense: 0 | 1 = 0): SeriesState => ({ ...series0, score, drive: newDrive(offense, 75, cfg) });

/** A finished play with this result (the rest neutral), spotted where `yards` leaves it. */
function finished(result: Partial<PlayResult>): PlayState {
  const s = createPlay(cfg, { seed: 1, down: 1, distance: 10, yardsToGoal: 75 });
  const full: PlayResult = { kind: 'run', outcome: 'run', reason: 'tackle', points: 0, timeMs: 5000, yards: 3, yacYards: 0, targetId: null, winnerId: null, tacklerId: null, odds: null, missYds: null, ...result };
  return { ...s, phase: 'resolved', result: full, ball: { status: 'dead', pos: { x: s.spotX, y: s.losY + full.yards } } };
}
const eventOf = (result: Partial<PlayResult>, before = series0): ClockEvent => {
  const play = finished(result);
  return clockEventOfPlay(before, applyPlay(before, play, cfg), play, cfg);
};

describe('the game clock', () => {
  it('starts the first quarter with full timeouts; the opening receiver is the team with the ball', () => {
    expect(clock0).toMatchObject({ quarter: 1, secondsLeft: C.quarterSeconds, timeouts: [C.timeoutsPerHalf, C.timeoutsPerHalf], openingReceiver: 0, phase: 'play', running: false });
  });

  it('a play takes its time off; the clock stops on an incompletion, a score or a change of possession, and runs after a tackle in bounds', () => {
    expect(eventOf({})).toEqual({ playSeconds: 5, stop: null });
    expect(eventOf({ kind: 'noContest', outcome: 'incomplete', reason: 'arrival', yards: 0 }).stop).toBe('incomplete');
    expect(eventOf({ kind: 'run', outcome: 'touchdown', reason: 'touchdown', yards: 75 }).stop).toBe('score');
    expect(eventOf({ kind: 'defenderWins', outcome: 'interception', reason: 'arrival', yards: 0 }).stop).toBe('possession');
    const ran = afterPlay(series0, series0, at(1, 200), { playSeconds: 5, stop: null }, cfg);
    expect(ran).toMatchObject({ secondsLeft: 195, running: true, playClock: C.playClockSeconds });
    const inc = afterPlay(series0, series0, at(1, 200), { playSeconds: 5, stop: 'incomplete' }, cfg);
    expect(inc).toMatchObject({ secondsLeft: 195, running: false, playClock: C.playClockAfterStopSeconds });
  });

  it('a play the carrier ends takes at least minPlaySeconds (snap to whistle); an incompletion only its own time', () => {
    expect(C.minPlaySeconds).toBeGreaterThan(2);
    expect(eventOf({ timeMs: 2000 }).playSeconds).toBe(C.minPlaySeconds);
    expect(eventOf({ timeMs: 9000 }).playSeconds).toBe(9);
    expect(eventOf({ kind: 'noContest', outcome: 'incomplete', reason: 'arrival', yards: 0, timeMs: 2000 }).playSeconds).toBe(2);
  });

  it('out of bounds stops it only late in a half; a first down only if `firstDownStops`', () => {
    expect(eventOf({ reason: 'outOfBounds' }).stop).toBe('outOfBounds');
    const ob = { playSeconds: 4, stop: 'outOfBounds' as const };
    expect(afterPlay(series0, series0, at(1, 200), ob, cfg).running).toBe(true);
    expect(afterPlay(series0, series0, at(2, 100, { twoMinuteWarned: true }), ob, cfg).running).toBe(false);
    expect(afterPlay(series0, series0, at(3, 200), ob, cfg).running).toBe(true);
    expect(afterPlay(series0, series0, at(4, 250), ob, cfg).running).toBe(false);
    const college = fullConfig({ clock: { firstDownStops: true } });
    const play = finished({ yards: 12 });
    const after = applyPlay(series0, play, college);
    expect(clockEventOfPlay(series0, after, play, college).stop).toBe('firstDown');
    expect(eventOf({ yards: 12 }).stop).toBeNull();
  });

  it('between plays the play clock runs, and the game clock with it only while it is running', () => {
    const running = beforeSnap(series0, at(1, 200, { running: true, playClock: 40 }), 30, cfg).clock;
    expect(running).toMatchObject({ secondsLeft: 170, playClock: 10 });
    const stopped = beforeSnap(series0, at(1, 200, { running: false, playClock: 25 }), 20, cfg).clock;
    expect(stopped).toMatchObject({ secondsLeft: 200, playClock: 5 });
    // No more than the play clock holds.
    expect(beforeSnap(series0, at(1, 200, { running: true, playClock: 10 }), 30, cfg).clock.secondsLeft).toBe(190);
  });

  it('the two-minute warning stops the clock once a half, in the last quarter of each half only', () => {
    const W = C.twoMinuteWarningSeconds!;
    const pre = beforeSnap(series0, at(2, W + 10, { running: true, playClock: 40 }), 30, cfg).clock;
    expect(pre).toMatchObject({ secondsLeft: W, running: false, twoMinuteWarned: true });
    const during = afterPlay(series0, series0, at(4, W + 3, { running: true }), { playSeconds: 6, stop: null }, cfg);
    expect(during).toMatchObject({ secondsLeft: W - 3, running: false, twoMinuteWarned: true });
    expect(afterPlay(series0, series0, at(4, W - 3, { twoMinuteWarned: true }), { playSeconds: 6, stop: null }, cfg).running).toBe(true);
    expect(beforeSnap(series0, at(1, W + 10, { running: true, playClock: 40 }), 30, cfg).clock.twoMinuteWarned).toBe(false);
  });

  it('timeouts: three a half, each stops the clock; none left, nothing happens', () => {
    const t = callTimeout(at(4, 100, { running: true }), 1, cfg);
    expect(t).toMatchObject({ timeouts: [3, 2], running: false, playClock: C.playClockAfterStopSeconds });
    const none = at(4, 100, { running: true, timeouts: [0, 0] });
    expect(callTimeout(none, 0, cfg)).toBe(none);
  });

  it('a try is untimed: it takes nothing off, even at 0:00', () => {
    const xp: KickResult = { kind: 'extraPoint', team: 0, good: true, blocked: false, distanceYds: 33, returnYds: 0, touchback: false, returnTd: false, points: 1, scoredBy: 0 };
    expect(clockEventOfKick(xp, cfg)).toEqual({ playSeconds: 0, stop: 'untimed' });
    expect(afterPlay(series0, series0, at(4, 0), clockEventOfKick(xp, cfg), cfg)).toMatchObject({ secondsLeft: 0, phase: 'play' });
    expect(clockEventOfKick({ ...xp, kind: 'punt', good: true }, cfg)).toEqual({ playSeconds: C.kickSeconds.punt, stop: 'possession' });
    expect(clockEventOfKick({ ...xp, kind: 'kickoff', touchback: true }, cfg).playSeconds).toBe(0);
  });
});

describe('quarters, halftime, the end, overtime', () => {
  it('a quarter that runs out ends at the next snap: same possession into the second quarter', () => {
    const s = { ...series0, drive: { ...newDrive(0, 40, cfg), down: 3, distance: 4 } };
    const r = beforeSnap(s, at(1, 0), 0, cfg);
    expect(r.clock).toMatchObject({ quarter: 2, secondsLeft: C.quarterSeconds, running: false });
    expect(r.series.drive).toEqual(s.drive);
  });

  it('halftime: timeouts back, the warning resets, and the team that kicked off first receives', () => {
    const r = beforeSnap(scored([7, 3], 0), at(2, 0, { timeouts: [1, 0], twoMinuteWarned: true }), 0, cfg);
    expect(r.clock).toMatchObject({ quarter: 3, timeouts: [3, 3], twoMinuteWarned: false });
    expect(r.series.drive).toMatchObject({ offense: 1, down: 1, yardsToGoal: cfg.specialTeams.kickoff.touchbackYardsToGoal });
    expect(r.series.score).toEqual([7, 3]);
  });

  it('the end of regulation: a lead wins; a tie goes to overtime (the opening receiver gets the ball), or stands with it off', () => {
    expect(beforeSnap(scored([10, 7]), at(4, 0), 0, cfg).clock).toMatchObject({ phase: 'final', winner: 0 });
    const ot = beforeSnap(scored([10, 10], 1), at(4, 0), 0, cfg);
    expect(ot.clock).toMatchObject({ phase: 'play', quarter: 5, secondsLeft: C.overtime.periodSeconds, timeouts: [C.overtime.timeouts, C.overtime.timeouts], overtime: { possessions: [0, 0] } });
    expect(ot.series.drive.offense).toBe(0);
    expect(scoreboard(ot.series, ot.clock, cfg).period).toBe('OT');
    expect(beforeSnap(scored([10, 10]), at(4, 0), 0, fullConfig({ clock: { overtime: { rule: 'none' } } })).clock).toMatchObject({ phase: 'final', winner: null });
    // Still tied after the last overtime period: a tie.
    const otEnd = { ...ot.clock, secondsLeft: 0, overtime: { possessions: [1, 1] as [number, number] } };
    expect(beforeSnap(scored([13, 13]), otEnd, 0, cfg).clock).toMatchObject({ phase: 'final', winner: null });
  });

  it('overtime, both possess: a touchdown on the first drive does not end it; a lead once the trailing team has had the ball does', () => {
    const ot = at(5, 200, { overtime: { possessions: [0, 0] } });
    const ev = { playSeconds: 5, stop: 'score' as const };
    // Team 0 scores and hands the ball over: team 1 still gets its chance.
    const afterTd = afterPlay(scored([10, 10], 0), scored([16, 10], 1), ot, ev, cfg);
    expect(afterTd).toMatchObject({ phase: 'play', overtime: { possessions: [1, 0] } });
    // Team 1 kicks a field goal and gives the ball back still behind: over.
    const fg = afterPlay(scored([17, 10], 1), scored([17, 13], 0), afterTd, { playSeconds: 4, stop: 'score' }, cfg);
    expect(fg).toMatchObject({ phase: 'final', winner: 0 });
    // Sudden death: any lead.
    expect(afterPlay(scored([10, 10], 0), scored([13, 10], 1), ot, ev, fullConfig({ clock: { overtime: { rule: 'suddenDeath' } } }))).toMatchObject({ phase: 'final', winner: 0 });
  });

  it('overtime waits for a try that can still tie or win it, once the switch is on', () => {
    const TRY = { clock: { overtime: { tryDecides: true } } }, cfg = fullConfig(TRY);
    const ot = at(5, 200, { overtime: { possessions: [1, 0] } }), ev = { playSeconds: 5, stop: 'score' as const };
    const touchdown = (score: [number, number]): SeriesState => ({ ...scored(score, 0), last: { outcome: 'touchdown', yards: 5 } });
    // Down seven, team 1 scores: 16-17 with the try to come.
    const td = touchdown([17, 16]), waits = afterPlay(scored([17, 10], 1), td, ot, ev, cfg);
    expect(waits).toMatchObject({ phase: 'play', overtime: { possessions: [1, 1] } });
    const tried = (score: [number, number]) => afterPlay(td, { ...td, score }, waits, { playSeconds: 0, stop: 'untimed' }, cfg);
    expect(tried([17, 17])).toMatchObject({ phase: 'play' });
    expect(tried([17, 18])).toMatchObject({ phase: 'final', winner: 1 });
    expect(tried([17, 16])).toMatchObject({ phase: 'final', winner: 0 });
    // A game that runs no try is over at the next snap.
    expect(beforeSnap(td, waits, 0, cfg).clock).toMatchObject({ phase: 'final', winner: 0 });
    // Nothing a try can do: over at once.
    expect(afterPlay(scored([19, 10], 1), touchdown([19, 16]), ot, ev, cfg)).toMatchObject({ phase: 'final', winner: 0 });
    expect(afterPlay(scored([13, 10], 1), touchdown([13, 16]), ot, ev, cfg)).toMatchObject({ phase: 'final', winner: 1 });
    // A tiered try can be worth three.
    expect(afterPlay(scored([19, 10], 1), touchdown([19, 16]), ot, ev, fullConfig({ ...TRY, specialTeams: { tries: { mode: 'xfl' } } }))).toMatchObject({ phase: 'play' });
    // Three more from a house rule that pays the offense.
    const pays = fullConfig({ ...TRY, customRules: { list: [{ name: 'Pays', when: [{ id: 'touchdown' }], then: { id: 'offensePoints', n: 3 } }] } });
    expect(afterPlay(scored([19, 10], 1), touchdown([19, 16]), ot, ev, pays)).toMatchObject({ phase: 'play' });
    // The switch off: over before the try.
    expect(afterPlay(scored([17, 10], 1), td, ot, ev, fullConfig({ clock: { overtime: { tryDecides: false } } }))).toMatchObject({ phase: 'final', winner: 0 });
    // A kick run back for the touchdown waits too.
    const kick: KickResult = { kind: 'kickoff', team: 0, good: true, blocked: false, distanceYds: 63, returnYds: 98, touchback: false, returnTd: true, points: 6, scoredBy: 1 };
    expect(afterPlay(scored([17, 10], 1), { ...scored([17, 16], 0), lastKick: kick }, ot, ev, cfg)).toMatchObject({ phase: 'play' });
  });
});

describe('a kickoff with no time left', () => {
  it('means nothing at the end of a half or the game; between other periods it is kicked as the next one starts', () => {
    const cfg = fullConfig({ clock: { noKickAfterTime: true } }), s = scored([7, 3], 1), level = scored([7, 7], 1), ot = (left: number) => at(5, left, { overtime: { possessions: [1, 0] } });
    expect([noTimeToKick(s, at(2, 0), cfg), noTimeToKick(s, at(4, 0), cfg), noTimeToKick(level, at(4, 0), cfg)]).toEqual([true, true, true]);
    expect([noTimeToKick(s, at(1, 0), cfg), noTimeToKick(s, at(3, 0), cfg), noTimeToKick(s, at(4, 1), cfg)]).toEqual([false, false, false]);
    // Overtime: over when somebody leads or it was the last period; level with a period to come, it is kicked.
    const more = fullConfig({ clock: { noKickAfterTime: true, overtime: { maxPeriods: 3 } } });
    expect([noTimeToKick(s, ot(0), more), noTimeToKick(level, ot(0), more), noTimeToKick(level, ot(0), cfg)]).toEqual([true, false, true]);
    expect(noTimeToKick(s, at(4, 0), fullConfig({ clock: { noKickAfterTime: false } }))).toBe(false);
  });
});

describe('the AI and the clock', () => {
  it('milks the play clock when ahead late, hurries when behind late, and otherwise takes its normal time', () => {
    const late = at(4, 60, { running: true, playClock: 40 });
    expect(aiSnapSeconds(scored([14, 7], 0), late, cfg)).toBe(Math.min(C.ai.milkSeconds, 39));
    expect(aiSnapSeconds(scored([7, 14], 0), late, cfg)).toBe(C.ai.hurrySeconds);
    expect(aiSnapSeconds(scored([7, 14], 0), at(1, 200, { playClock: 40 }), cfg)).toBe(C.ai.normalSeconds);
    expect(aiSnapSeconds(scored([7, 14], 0), at(1, 200, { playClock: 25 }), cfg)).toBe(24);
  });

  it('calls a timeout when behind with the clock running late in a half', () => {
    const late = at(4, 90, { running: true });
    expect(aiWantsTimeout(scored([7, 14], 0), late, 0, cfg)).toBe(true);
    expect(aiWantsTimeout(scored([14, 7], 0), late, 0, cfg)).toBe(false);
    expect(aiWantsTimeout(scored([7, 14], 0), { ...late, running: false }, 0, cfg)).toBe(false);
    expect(aiWantsTimeout(scored([7, 14], 0), at(4, 250, { running: true }), 0, cfg)).toBe(false);
    expect(secondsLeftInGame(at(2, 30), cfg)).toBe(30 + 2 * C.quarterSeconds);
  });
});

describe('the scoreboard', () => {
  it('shows period, clocks, score, possession, down and distance and timeouts', () => {
    const s = { ...scored([7, 3], 1), drive: { ...newDrive(1, 8, cfg), down: 2, distance: 8 } };
    const b = scoreboard(s, at(3, 65.2, { playClock: 12, timeouts: [2, 1] }), cfg);
    expect(b).toMatchObject({ period: 'Q3', clock: '1:06', playClock: 12, score: [7, 3], possession: 1, down: 2, distance: 8, yardsToGoal: 8, goalToGo: true, timeouts: [2, 1], final: false });
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(300)).toBe('5:00');
  });
});

describe('a whole AI game', () => {
  it('runs to the final whistle, and the same seed plays the same game', () => {
    const a = simMatch({ seed: 7 });
    expect(a.clock.phase).toBe('final');
    expect(a.clock.quarter).toBeGreaterThanOrEqual(C.quarters);
    expect(a.plays).toBeGreaterThan(30);
    expect(a.winner === null ? a.score[0] === a.score[1] : a.score[a.winner] > a.score[a.winner === 0 ? 1 : 0]).toBe(true);
    expect(simMatch({ seed: 7 })).toEqual(a);
    // Two full games: allow time on loaded CI runners (it hit the 5 s default once).
  }, 30_000);
});
