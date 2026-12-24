import type { ResolvedConfig } from '../config/game';
import type { PlaySetup } from '../sim/createPlay';
import { goalLineY, spotBetweenHashes, ballX } from '../sim/field';
import type { PlayState, SimEvent } from '../sim/state';
import type { KickResult } from './specialTeams';
import { matchCustomRule } from '../rules/custom';
import type { FlagCall } from '../config/next/wx_flags';
import { flaggedSeries } from '../sim/next/wx_flag_rules';

/** The two teams, by index. */
export type Team = 0 | 1;

/** The ball and the chains, from the offense's side (it always attacks +y in the engine; a renderer flips team 1). */
export interface DriveState {
  /** Who has the ball. */
  offense: Team;
  down: number;
  /** Yards to the line to gain (equal to `yardsToGoal` when it's goal to go). */
  distance: number;
  /** LOS to the goal line, in yards. */
  yardsToGoal: number;
  /** The ball across the field, between the hashes, in yards from the offense's left sideline. */
  spotX: number;
  /** Plays run on this drive. */
  plays: number;
}

export const SERIES_OUTCOMES = ['continue', 'firstDown', 'touchdown', 'safety', 'turnoverOnDowns', 'interception', 'fumbleLost'] as const;
/** What a play did to the series. */
export type SeriesOutcome = (typeof SERIES_OUTCOMES)[number];

/** A game of drives. Plain JSON. */
export interface SeriesState {
  score: [number, number];
  drive: DriveState;
  /** Plays run in the whole game. */
  plays: number;
  /** What the last scrimmage play did (`null` before the first). */
  last: { outcome: SeriesOutcome; yards: number; houseRule?: number; flag?: FlagCall } | null;
  /** The last kick or conversion try (`series/specialTeams.ts`), if any. */
  lastKick?: KickResult;
}

/** A fresh drive for `offense`, first and ten (or goal) at `yardsToGoal`. */
export function newDrive(offense: Team, yardsToGoal: number, config: ResolvedConfig, spotX = ballX(config.sport)): DriveState {
  const s = config.sport.series;
  return { offense, down: 1, distance: Math.min(s.yardsForFirstDown, yardsToGoal), yardsToGoal, spotX: spotBetweenHashes(config.sport, spotX), plays: 0 };
}

/** A new game: team 0 has the ball at `sport.series.startYardsToGoal`. */
export function startSeries(config: ResolvedConfig): SeriesState {
  return { score: [0, 0], drive: newDrive(0, config.sport.series.startYardsToGoal, config), plays: 0, last: null };
}

/** What `createPlay` needs for the next snap. */
export const playSetupOf = (series: SeriesState, seed: number): PlaySetup => ({
  seed,
  down: series.drive.down,
  distance: series.drive.distance,
  yardsToGoal: series.drive.yardsToGoal,
  spotX: series.drive.spotX,
});

const other = (t: Team): Team => (t === 0 ? 1 : 0);

/** The other team takes over where the ball is (`yardsToGoal` from the old offense's side); in the end zone it was heading for, a touchback. */
function turnover(series: SeriesState, oldYtg: number, spotX: number, config: ResolvedConfig): DriveState {
  const len = config.sport.field.lengthYds;
  const theirs = oldYtg <= 0 ? config.sport.series.touchbackYardsToGoal : len - oldYtg;
  // Their left is the old offense's right.
  return newDrive(other(series.drive.offense), theirs, config, config.sport.field.widthYds - spotX);
}

/**
 * Move the chains after a finished play. The ball is spotted where the play
 * left it (an incomplete pass comes back to the old spot), between the
 * hashes. First down when the line to gain is reached; a touchdown scores and
 * the other team takes over; a turnover (interception, lost fumble, fourth
 * down short) flips the field; a carrier downed in his own end zone is a safety.
 */
export function applyPlay(series: SeriesState, play: PlayState, config: ResolvedConfig, events?: readonly SimEvent[]): SeriesState {
  const flagged = flaggedSeries(series, play, config, events, applyPlay, newDrive);
  if (flagged) return flagged;
  if (config.customRules?.list.length) {
    const ruled = applyHouseRule(series, play, config, events ?? play.events);
    if (ruled) return ruled;
  }
  return applyStandard(series, play, config);
}

/**
 * A house rule (`config.customRules`) that matches this play decides what it did to the series instead (or, for
 * points outcomes, on top of it). `last.houseRule` is the rule's index in the list. `null`: no rule matched.
 */
function applyHouseRule(series: SeriesState, play: PlayState, config: ResolvedConfig, events: readonly SimEvent[]): SeriesState | null {
  const result = play.result;
  if (!result) throw new Error('applyPlay needs a finished play');
  const rule = matchCustomRule(series.drive, play, config, events);
  if (!rule) return null;
  const index = config.customRules.list.indexOf(rule);
  const d = series.drive;
  const s = config.sport.series;
  const len = config.sport.field.lengthYds;
  const goal = goalLineY(config.sport);
  const ball = play.ball.status === 'dead' ? play.ball.pos : { x: d.spotX, y: play.losY };
  const plays = series.plays + 1;
  const n = rule.then.n;
  const mark = (out: SeriesState): SeriesState => ({ ...out, last: out.last ? { ...out.last, houseRule: index } : out.last });
  // Where the play left the ball, in yards to the offense's goal, kept on the field.
  const takeaway = result.kind === 'defenderWins' || result.kind === 'fumbleLost';
  const endYtg = Math.min(len - 1, Math.max(1, takeaway ? goal - ball.y : d.yardsToGoal - (result.kind === 'noContest' || result.kind === 'tipped' ? 0 : result.yards)));
  const endX = spotBetweenHashes(config.sport, ball.x);
  const kickoff = (scorer: Team, points: number, outcome: SeriesOutcome, yards: number): SeriesState => {
    const score: [number, number] = [...series.score];
    score[scorer] += points;
    return { score, plays, drive: newDrive(other(d.offense), s.kickoffYardsToGoal, config), last: { outcome, yards } };
  };
  // The chains moved to `ytg` at `spotX`, using the down unless `keepDown`; a first down when reached (not `noFirst`).
  const chains = (ytg: number, spotX: number, opts: { keepDown?: boolean; noFirst?: boolean } = {}): SeriesState => {
    const gained = d.yardsToGoal - ytg;
    if (!opts.noFirst && !opts.keepDown && gained >= d.distance) {
      return { ...series, plays, drive: { ...newDrive(d.offense, ytg, config, spotX), plays: d.plays + 1 }, last: { outcome: 'firstDown', yards: gained } };
    }
    if (!opts.keepDown && d.down >= s.downsPerSeries) {
      return { ...series, plays, drive: turnover(series, ytg, spotX, config), last: { outcome: 'turnoverOnDowns', yards: gained } };
    }
    const distance = Math.max(1, Math.min(d.distance - gained, ytg));
    return { ...series, plays, drive: { ...d, down: opts.keepDown ? d.down : d.down + 1, distance, yardsToGoal: ytg, spotX, plays: d.plays + 1 }, last: { outcome: 'continue', yards: gained } };
  };
  switch (rule.then.id) {
    case 'incomplete': return mark(chains(d.yardsToGoal, d.spotX));
    case 'deadBall': return mark(chains(endYtg, endX));
    case 'turnover': return mark({ ...series, plays, drive: turnover(series, endYtg, endX, config), last: { outcome: 'turnoverOnDowns', yards: d.yardsToGoal - endYtg } });
    case 'touchback': return mark({ ...series, plays, drive: newDrive(other(d.offense), s.touchbackYardsToGoal, config), last: { outcome: 'turnoverOnDowns', yards: 0 } });
    case 'touchdown': return mark(kickoff(d.offense, config.sport.scoring[config.sport.outcomeMapping.receiverWinsInGoal] ?? 0, 'touchdown', d.yardsToGoal));
    case 'safety': return mark(kickoff(other(d.offense), s.safetyPoints, 'safety', 0));
    case 'firstDown': return mark({ ...series, plays, drive: { ...newDrive(d.offense, endYtg, config, endX), plays: d.plays + 1 }, last: { outcome: 'firstDown', yards: d.yardsToGoal - endYtg } });
    case 'replayDown': return mark({ ...series, plays, drive: { ...d, plays: d.plays + 1 }, last: { outcome: 'continue', yards: 0 } });
    case 'penalty': {
      const back = Math.max(0, typeof n === 'number' && Number.isFinite(n) ? n : 10);
      const ytg = Math.min(len - 1, d.yardsToGoal + back);
      return mark({ ...series, plays, drive: { ...d, distance: Math.min(d.distance + (ytg - d.yardsToGoal), ytg), yardsToGoal: ytg, plays: d.plays + 1 }, last: { outcome: 'continue', yards: d.yardsToGoal - ytg } });
    }
    case 'lossOfDown': return mark(chains(endYtg, endX, { noFirst: true }));
    case 'offensePoints':
    case 'defensePoints': {
      const out = applyStandard(series, play, config);
      const pts = Math.max(0, Math.round(typeof n === 'number' && Number.isFinite(n) ? n : rule.then.id === 'offensePoints' ? 1 : 2));
      const score: [number, number] = [...out.score];
      score[rule.then.id === 'offensePoints' ? d.offense : other(d.offense)] += pts;
      return mark({ ...out, score });
    }
    default: return null;
  }
}

function applyStandard(series: SeriesState, play: PlayState, config: ResolvedConfig): SeriesState {
  const result = play.result;
  if (!result) throw new Error('applyPlay needs a finished play');
  const d = series.drive;
  const s = config.sport.series;
  const goal = goalLineY(config.sport);
  const ball = play.ball.status === 'dead' ? play.ball.pos : { x: d.spotX, y: play.losY };
  const plays = series.plays + 1;
  const kickoff = (scorer: Team, points: number, outcome: SeriesOutcome): SeriesState => {
    const score: [number, number] = [...series.score];
    score[scorer] += points;
    return { score, plays, drive: newDrive(other(d.offense), s.kickoffYardsToGoal, config), last: { outcome, yards: result.yards } };
  };

  if (result.outcome === config.sport.outcomeMapping.receiverWinsInGoal) return kickoff(d.offense, config.sport.scoring[result.outcome] ?? 0, 'touchdown');
  if (result.kind === 'defenderWins' || result.kind === 'fumbleLost') {
    const ytg = goal - ball.y;
    return { ...series, plays, drive: turnover(series, ytg, ball.x, config), last: { outcome: result.kind === 'defenderWins' ? 'interception' : 'fumbleLost', yards: result.yards } };
  }
  // Incomplete (or thrown away): back to the old spot.
  const dead = result.kind === 'noContest' || result.kind === 'tipped';
  const gained = dead ? 0 : result.yards;
  const ytg = d.yardsToGoal - gained;
  if (ytg >= config.sport.field.lengthYds) return kickoff(other(d.offense), s.safetyPoints, 'safety');
  const spotX = dead ? d.spotX : spotBetweenHashes(config.sport, ball.x);
  if (gained >= d.distance) {
    return { ...series, plays, drive: { ...newDrive(d.offense, ytg, config, spotX), plays: d.plays + 1 }, last: { outcome: 'firstDown', yards: gained } };
  }
  if (d.down >= s.downsPerSeries) {
    return { ...series, plays, drive: turnover(series, ytg, spotX, config), last: { outcome: 'turnoverOnDowns', yards: gained } };
  }
  return {
    ...series,
    plays,
    drive: { ...d, down: d.down + 1, distance: d.distance - gained, yardsToGoal: ytg, spotX, plays: d.plays + 1 },
    last: { outcome: 'continue', yards: gained },
  };
}
