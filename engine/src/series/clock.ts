import type { ResolvedConfig } from '../config/game';
import type { PlayState } from '../sim/state';
import { newDrive, type SeriesState, type Team } from './series';
import { kickoff, type CallContext, type KickResult } from './specialTeams';

/** Why the clock stops after a play (`null` = it keeps running). */
export type ClockStop = 'incomplete' | 'outOfBounds' | 'score' | 'possession' | 'firstDown' | 'untimed' | null;

/** What a play (or a kick) did to the clock. */
export interface ClockEvent {
  /** Game seconds the play took, snap to whistle. */
  playSeconds: number;
  stop: ClockStop;
}

/** `play`: the game is on. `final`: it's over (`winner` `null` = a tie). */
export type ClockPhase = 'play' | 'final';

/** The game clock. Plain JSON. */
export interface GameClock {
  /** 1…`clock.quarters`, then overtime periods. */
  quarter: number;
  /** Seconds left in this quarter (or overtime period). */
  secondsLeft: number;
  /** The clock runs before the next snap (it stopped otherwise, and starts again at the snap). */
  running: boolean;
  /** Seconds left on the play clock. 0 = expired (the next snap is late). */
  playClock: number;
  timeouts: [number, number];
  /** The two-minute warning has come this half. */
  twoMinuteWarned: boolean;
  /** The team that received the opening kickoff (the other receives in the second half; it receives first in overtime). */
  openingReceiver: Team;
  /** Overtime: possessions each team has finished (`null` before overtime). */
  overtime: { possessions: [number, number] } | null;
  phase: ClockPhase;
  winner: Team | null;
}

const other = (t: Team): Team => (t === 0 ? 1 : 0);

/** A new game's clock: the first quarter, full timeouts, the opening receiver from the series. */
export function startClock(series: SeriesState, config: ResolvedConfig): GameClock {
  const c = config.clock;
  return {
    quarter: 1,
    secondsLeft: c.quarterSeconds,
    running: false,
    playClock: c.playClockAfterStopSeconds,
    timeouts: [c.timeoutsPerHalf, c.timeoutsPerHalf],
    twoMinuteWarned: false,
    openingReceiver: series.drive.offense,
    overtime: null,
    phase: 'play',
    winner: null,
  };
}

const halfQuarters = (config: ResolvedConfig): number => Math.ceil(config.clock.quarters / 2);
/** In the second half (or overtime). */
const secondHalf = (clock: GameClock, config: ResolvedConfig): boolean => clock.quarter > halfQuarters(config);
/** The last quarter of a half: where the two-minute warning comes. */
const warningQuarter = (clock: GameClock, config: ResolvedConfig): boolean =>
  clock.quarter === halfQuarters(config) || clock.quarter === config.clock.quarters;

/** Seconds left in this half (overtime: in the period). */
export function secondsLeftInHalf(clock: GameClock, config: ResolvedConfig): number {
  if (clock.quarter > config.clock.quarters) return clock.secondsLeft;
  const end = secondHalf(clock, config) ? config.clock.quarters : halfQuarters(config);
  return clock.secondsLeft + (end - clock.quarter) * config.clock.quarterSeconds;
}

/** Seconds left in regulation (overtime: in the period), for the AI's calls. */
export function secondsLeftInGame(clock: GameClock, config: ResolvedConfig): number {
  if (clock.quarter > config.clock.quarters) return clock.secondsLeft;
  return clock.secondsLeft + (config.clock.quarters - clock.quarter) * config.clock.quarterSeconds;
}

/** The clock as the AI's fourth-down and conversion calls want it. */
export const callContext = (clock: GameClock, config: ResolvedConfig): CallContext => ({ secondsLeft: secondsLeftInGame(clock, config), ...(clock.overtime ? { overtime: true as const } : {}) });

/** What a finished scrimmage play did to the clock (`before` / `after`: the series either side of `applyPlay`). */
export function clockEventOfPlay(before: SeriesState, after: SeriesState, play: PlayState, config: ResolvedConfig): ClockEvent {
  const r = play.result;
  if (!r) throw new Error('clockEventOfPlay needs a finished play');
  const ran = r.timeMs / 1000;
  const out = after.last?.outcome;
  let stop: ClockStop = null;
  if (out === 'touchdown' || out === 'safety') stop = 'score';
  else if (after.drive.offense !== before.drive.offense) stop = 'possession';
  else if (r.kind === 'noContest' || r.kind === 'tipped') stop = 'incomplete';
  else if (r.reason === 'outOfBounds') stop = 'outOfBounds';
  else if (out === 'firstDown' && config.clock.firstDownStops) stop = 'firstDown';
  // A kneel or a spike has a length of its own (`config/clockPlays.ts`).
  if (r.reason === 'kneel' || r.reason === 'spike') return { playSeconds: config.clockPlays.seconds[r.reason], stop };
  // A pass that falls incomplete stops the clock when it lands; any other play runs to the whistle.
  const playSeconds = stop === 'incomplete' ? ran : Math.max(ran, config.clock.minPlaySeconds);
  return { playSeconds, stop };
}

/** What a kick or a try did to the clock: punts and field goals take `kickSeconds` and stop it; tries are untimed; a touchback kickoff takes none. */
export function clockEventOfKick(kick: KickResult, config: ResolvedConfig): ClockEvent {
  const k = config.clock.kickSeconds;
  switch (kick.kind) {
    case 'punt':
      return { playSeconds: k.punt, stop: kick.returnTd ? 'score' : 'possession' };
    case 'fieldGoal':
      return { playSeconds: k.fieldGoal, stop: kick.good ? 'score' : 'possession' };
    case 'kickoff':
      return { playSeconds: kick.touchback ? 0 : k.kickoffReturn, stop: kick.returnTd ? 'score' : 'possession' };
    case 'extraPoint':
    case 'twoPoint':
      return { playSeconds: 0, stop: 'untimed' };
  }
}

/** Overtime: is it over? Sudden death: any lead. Both possess: a lead once the trailing team has had the ball. */
function overtimeDone(clock: GameClock, series: SeriesState, config: ResolvedConfig): boolean {
  if (!clock.overtime) return false;
  const [a, b] = series.score;
  if (a === b) return false;
  if (config.clock.overtime.rule === 'suddenDeath') return true;
  const trailing: Team = a < b ? 0 : 1;
  return clock.overtime.possessions[trailing] >= 1;
}

/** The most points a try can add under these rules, a house rule's bonus for the offense included. */
const mostFromTry = (config: ResolvedConfig): number => {
  const S = config.specialTeams, tiers = S.tries.mode === 'xfl' ? config.sport.conversion.tiered : [];
  const bonus = config.customRules.list.map((r) => (r.then.id !== 'offensePoints' ? 0 : typeof r.then.n === 'number' && Number.isFinite(r.then.n) ? Math.round(r.then.n) : 1));
  return (tiers.length ? Math.max(...tiers.map((o) => o.points)) : Math.max(S.extraPoint.points, S.twoPoint.points)) + Math.max(0, ...bonus);
};

/**
 * A touchdown (a play's, or a kick run back) whose try can still tie or win it: overtime waits for the try. A game that
 * runs none ends at the next `beforeSnap`.
 */
const tryDecides = (before: SeriesState, after: SeriesState, config: ResolvedConfig): boolean => {
  if (!config.clock.overtime.tryDecides) return false;
  const k = after.lastKick;
  const scorer = after.last !== before.last && after.last?.outcome === 'touchdown' ? before.drive.offense : k && k !== before.lastKick && k.returnTd ? k.scoredBy : null;
  if (scorer === null) return false;
  const behind = after.score[other(scorer)] - after.score[scorer];
  return behind > 0 && behind <= mostFromTry(config);
};

const finish = (clock: GameClock, series: SeriesState): GameClock => {
  const [a, b] = series.score;
  return { ...clock, phase: 'final', running: false, winner: a === b ? null : a > b ? 0 : 1 };
};

/**
 * After a play or a kick: the play's time comes off the clock (never below
 * 0), the clock stops for an incompletion, a score, a change of possession,
 * a run out of bounds late in a half (`outOfBoundsStopsWithin`), a first
 * down if `firstDownStops`, or the two-minute warning if the play ran through
 * it, and keeps running otherwise. The play clock resets. In overtime, a
 * finished possession counts and the game may end (not before a try that can
 * still tie or win it). A quarter that has run out
 * ends at the next `beforeSnap` (so a try after a touchdown at 0:00 still happens).
 */
export function afterPlay(before: SeriesState, after: SeriesState, clock: GameClock, event: ClockEvent, config: ResolvedConfig): GameClock {
  if (clock.phase === 'final') return clock;
  const C = config.clock;
  const W = C.twoMinuteWarningSeconds;
  const timed = event.stop !== 'untimed';
  const left = timed ? Math.max(0, clock.secondsLeft - event.playSeconds) : clock.secondsLeft;
  const warning = timed && W !== null && !clock.overtime && !clock.twoMinuteWarned && warningQuarter(clock, config) && clock.secondsLeft > W && left <= W && left > 0;
  let stopped = event.stop !== null;
  if (event.stop === 'outOfBounds') {
    const window = secondHalf(clock, config) ? C.outOfBoundsStopsWithin.secondHalf : C.outOfBoundsStopsWithin.firstHalf;
    stopped = secondsLeftInHalf({ ...clock, secondsLeft: left }, config) <= window;
  }
  if (event.stop === 'untimed') stopped = !clock.running;
  const running = !stopped && !warning;
  let next: GameClock = {
    ...clock,
    secondsLeft: left,
    running,
    playClock: running ? C.playClockSeconds : C.playClockAfterStopSeconds,
    twoMinuteWarned: clock.twoMinuteWarned || warning,
  };
  if (next.overtime && after.drive.offense !== before.drive.offense) {
    const possessions: [number, number] = [...next.overtime.possessions];
    possessions[before.drive.offense] += 1;
    next = { ...next, overtime: { possessions } };
  }
  return overtimeDone(next, after, config) && !tryDecides(before, after, config) ? finish(next, after) : next;
}

/**
 * The time before the next snap: `seconds` of the play clock are used, and
 * while the clock runs they come off the game clock too (stopping at the
 * two-minute warning if it comes). Then, if the quarter has run out, it ends:
 * the next quarter; halftime (timeouts back, the other team receives the
 * second-half kickoff); or the end of regulation (a winner, a tie with
 * overtime off, or overtime: the opening receiver gets the ball). Returns the
 * series too, since halftime and overtime give someone the ball.
 */
export function beforeSnap(series: SeriesState, clock: GameClock, seconds: number, config: ResolvedConfig): { series: SeriesState; clock: GameClock } {
  if (clock.phase === 'final') return { series, clock };
  // A touchdown overtime waited on that got no try (a game without them): it is over.
  if (overtimeDone(clock, series, config)) return { series, clock: finish(clock, series) };
  const C = config.clock;
  const W = C.twoMinuteWarningSeconds;
  const used = Math.max(0, Math.min(seconds, clock.playClock));
  let c: GameClock = { ...clock, playClock: clock.playClock - used };
  if (c.running) {
    const left = Math.max(0, c.secondsLeft - used);
    if (W !== null && !c.overtime && !c.twoMinuteWarned && warningQuarter(c, config) && c.secondsLeft > W && left <= W) {
      c = { ...c, secondsLeft: W, running: false, twoMinuteWarned: true, playClock: C.playClockAfterStopSeconds };
    } else c = { ...c, secondsLeft: left };
  }
  if (c.secondsLeft > 0) return { series, clock: c };
  return endPeriod(series, c, config);
}

/**
 * A kickoff now would mean nothing: the time is gone and what comes next (a half, overtime, the final) starts with its own or
 * not at all. A score at the end of any other period is kicked off as the next one starts.
 */
export function noTimeToKick(series: SeriesState, clock: GameClock, config: ResolvedConfig): boolean {
  const C = config.clock;
  if (!C.noKickAfterTime || clock.secondsLeft > 0) return false;
  if (clock.quarter <= C.quarters) return clock.quarter === halfQuarters(config) || clock.quarter === C.quarters;
  return series.score[0] !== series.score[1] || clock.quarter - C.quarters >= C.overtime.maxPeriods;
}

/** The period has run out: on to the next quarter, halftime, overtime or the final. */
function endPeriod(series: SeriesState, clock: GameClock, config: ResolvedConfig): { series: SeriesState; clock: GameClock } {
  const C = config.clock;
  const fresh = { running: false, playClock: C.playClockAfterStopSeconds };
  const receive = (team: Team): SeriesState => kickoff({ ...series, drive: newDrive(team, series.drive.yardsToGoal, config) }, config, series.plays + 1).series;
  if (clock.quarter < C.quarters) {
    const next = clock.quarter + 1;
    if (clock.quarter === halfQuarters(config)) {
      const timeouts: [number, number] = [C.timeoutsPerHalf, C.timeoutsPerHalf];
      return { series: receive(other(clock.openingReceiver)), clock: { ...clock, ...fresh, quarter: next, secondsLeft: C.quarterSeconds, timeouts, twoMinuteWarned: false } };
    }
    return { series, clock: { ...clock, ...fresh, quarter: next, secondsLeft: C.quarterSeconds } };
  }
  const O = C.overtime;
  const tied = series.score[0] === series.score[1];
  const periodsPlayed = clock.quarter - C.quarters;
  if (!tied || O.rule === 'none' || periodsPlayed >= O.maxPeriods) return { series, clock: finish(clock, series) };
  const timeouts: [number, number] = [O.timeouts, O.timeouts];
  if (!clock.overtime) {
    // Overtime starts with a kickoff to the opening receiver.
    return { series: receive(clock.openingReceiver), clock: { ...clock, ...fresh, quarter: clock.quarter + 1, secondsLeft: O.periodSeconds, timeouts, overtime: { possessions: [0, 0] } } };
  }
  return { series, clock: { ...clock, ...fresh, quarter: clock.quarter + 1, secondsLeft: O.periodSeconds, timeouts } };
}

/** A timeout: the clock stops and the play clock resets; ignored with none left or after the final. */
export function callTimeout(clock: GameClock, team: Team, config: ResolvedConfig): GameClock {
  if (clock.phase === 'final' || clock.timeouts[team] <= 0) return clock;
  const timeouts: [number, number] = [...clock.timeouts];
  timeouts[team] -= 1;
  return { ...clock, timeouts, running: false, playClock: config.clock.playClockAfterStopSeconds };
}

/** The offense's points minus the defense's. */
const lead = (series: SeriesState, team: Team): number => series.score[team] - series.score[other(team)];

/**
 * How much of the play clock the AI offense uses: it milks it when ahead
 * late, hurries when behind or level late (and at the end of the first half),
 * and otherwise takes `ai.normalSeconds`. Never more than is on the play clock.
 */
export function aiSnapSeconds(series: SeriesState, clock: GameClock, config: ResolvedConfig): number {
  const A = config.clock.ai;
  const late = secondsLeftInGame(clock, config) <= A.lateSeconds;
  const halfEnding = !secondHalf(clock, config) && secondsLeftInHalf(clock, config) <= A.timeoutsWithinSeconds;
  const l = lead(series, series.drive.offense);
  const want = late ? (l > 0 ? A.milkSeconds : A.hurrySeconds) : halfEnding ? A.hurrySeconds : A.normalSeconds;
  return Math.max(0, Math.min(want, clock.playClock - 1));
}

/** The AI calls a timeout to save time: the clock is running late in a half and `team` is behind (or level, with the ball). */
export function aiWantsTimeout(series: SeriesState, clock: GameClock, team: Team, config: ResolvedConfig): boolean {
  if (clock.phase === 'final' || !clock.running || clock.timeouts[team] <= 0) return false;
  if (secondsLeftInHalf(clock, config) > config.clock.ai.timeoutsWithinSeconds) return false;
  const l = lead(series, team);
  return l < 0 || (l === 0 && series.drive.offense === team);
}

/** What a scoreboard shows. */
export interface Scoreboard {
  /** `Q1`…`Q4`, `OT` (`OT2`…), `Final`. */
  period: string;
  quarter: number;
  /** Game clock as `M:SS`. */
  clock: string;
  secondsLeft: number;
  playClock: number;
  running: boolean;
  score: [number, number];
  /** Who has the ball. */
  possession: Team;
  down: number;
  distance: number;
  yardsToGoal: number;
  goalToGo: boolean;
  timeouts: [number, number];
  final: boolean;
  winner: Team | null;
}

/** `M:SS` for a number of seconds (rounded up, so 0:00 means it's gone). */
export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  const m = Math.floor(s / 60);
  const r = s - m * 60;
  return `${m}:${r < 10 ? '0' : ''}${r}`;
}

/** The HUD's view of the game: period, clocks, score, possession, down and distance, timeouts. */
export function scoreboard(series: SeriesState, clock: GameClock, config: ResolvedConfig): Scoreboard {
  const ot = clock.quarter - config.clock.quarters;
  const period = clock.phase === 'final' ? 'Final' : ot > 0 ? (ot === 1 ? 'OT' : `OT${ot}`) : `Q${clock.quarter}`;
  const d = series.drive;
  return {
    period,
    quarter: clock.quarter,
    clock: formatClock(clock.secondsLeft),
    secondsLeft: clock.secondsLeft,
    playClock: clock.playClock,
    running: clock.running,
    score: [...series.score],
    possession: d.offense,
    down: d.down,
    distance: d.distance,
    yardsToGoal: d.yardsToGoal,
    goalToGo: d.distance >= d.yardsToGoal,
    timeouts: [...clock.timeouts],
    final: clock.phase === 'final',
    winner: clock.winner,
  };
}
