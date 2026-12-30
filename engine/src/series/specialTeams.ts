import type { ResolvedConfig } from '../config/game';
import type { Ratings } from '../config/ratings';
import * as det from '../math/det';
import { drawer } from '../math/rng';
import { FLIGHT_STANDARD } from '../config/flight';
import { DEFAULT_WIND_KICK } from '../config/qb';
import { flightTimeFactor, windShare } from '../sim/flight';
import type { ConversionOption } from '../config/sport';
import type { PlaySetup } from '../sim/createPlay';
import { ratingDelta } from '../sim/ratings';
import { struckChance, struckPunt, type StruckPunt } from '../sim/next/ki_kick';
import type { PlayState, SimEvent } from '../sim/state';
import { matchCustomRule } from '../rules/custom';
import { newDrive, type DriveState, type SeriesState, type Team } from './series';

/** The AI's fourth-down call. */
export type FourthDownCall = 'go' | 'punt' | 'fieldGoal';
/** After a touchdown: kick the extra point or go for two. */
export type ConversionCall = 'kick' | 'two';

export const KICK_KINDS = ['kickoff', 'punt', 'fieldGoal', 'extraPoint', 'twoPoint'] as const;
export type KickKind = (typeof KICK_KINDS)[number];

/** What a kick (or a two-point try) did. Plain JSON. */
export interface KickResult {
  kind: KickKind;
  /** The kicking team (the team trying the conversion). */
  team: Team;
  /** Field goal, extra point or two-point try: it's good. Punt or kickoff: not blocked. */
  good: boolean;
  blocked: boolean;
  /** How far the ball was kicked (kick distance for field goals and extra points, gross for punts), in yards. */
  distanceYds: number;
  /** Return yards (punts and kickoffs). */
  returnYds: number;
  touchback: boolean;
  /** Returned for a touchdown. */
  returnTd: boolean;
  /** Points scored on the play, and by whom. */
  points: number;
  scoredBy: Team | null;
  /** A two-point try a house rule ruled on (`applyTwoPoint`): the rule's index in `customRules.list`, as `SeriesResult.houseRule`. */
  houseRule?: number;
}

/**
 * What a house rule's outcome does to a try (one snap, no downs): `touchdown` makes it good; an outcome that takes the
 * play away or ends it short (`TRY_NO_GOOD`) makes it no good; `offensePoints`/`defensePoints` add their points on top
 * of the try as played; the rest (a dead ball, a first down) leave the try as played.
 */
export const TRY_NO_GOOD: readonly string[] = ['incomplete', 'turnover', 'touchback', 'safety', 'replayDown', 'penalty', 'lossOfDown'];

/** What the game clock knows, for the calls that depend on it (`null` = unknown: no clock). */
export interface CallContext {
  /** Seconds left in the game. */
  secondsLeft: number | null;
  /** Overtime: a team that is behind and gives the ball up has lost (`lastBall`). */
  overtime?: true;
}

/** A kicker or punter, by his ratings (missing = neutral). */
export interface Kicker {
  ratings?: Partial<Ratings>;
}

const other = (t: Team): Team => (t === 0 ? 1 : 0);

const NO_CLOCK: CallContext = { secondsLeft: null };

/**
 * A kick of `distanceYds` in the sandbox's air: how long it plays (gravity and drag as for a pass, `sim/flight.ts`,
 * minus the wind's carry along it) and how much wider its spread is (crosswind). Exactly the kick itself with no wind
 * and no flight physics.
 */
export function kickAir(distanceYds: number, config: ResolvedConfig): { distanceYds: number; spread: number } {
  const f = config.qb.flight, w = config.qb.wind;
  let d = distanceYds;
  const g = f?.gravityYdsPerS2 ?? FLIGHT_STANDARD.gravity;
  if (g !== FLIGHT_STANDARD.gravity) d *= Math.max(FLIGHT_STANDARD.minGravity, g) / FLIGHT_STANDARD.gravity;
  // Drag alone (the time factor at the standard gravity).
  if (f) d *= flightTimeFactor(distanceYds, { ...f, gravityYdsPerS2: FLIGHT_STANDARD.gravity });
  if (!w || !(w.speedYdsPerS > 0)) return { distanceYds: d, spread: 1 };
  const K = w.kick ?? DEFAULT_WIND_KICK, a = (w.towardDeg * Math.PI) / 180, share = windShare(f);
  const along = w.speedYdsPerS * det.cos(a) * share, across = Math.abs(w.speedYdsPerS * det.sin(a)) * share;
  return { distanceYds: d - K.carryPerYdS * along, spread: 1 + K.missPerYdS * across };
}

/** Kick distance of a field goal tried from `yardsToGoal`: the end zone and the snap back included, in yards. */
export const fieldGoalDistance = (yardsToGoal: number, config: ResolvedConfig): number =>
  yardsToGoal + config.sport.field.endZoneYds + config.specialTeams.fieldGoal.snapYds;

/** Chance a kick of `distanceYds` is good (field goal or extra point), from the kicker's power and accuracy (blocks not counted). */
export function kickChance(distanceYds: number, config: ResolvedConfig, kicker: Kicker = {}): number {
  const f = config.specialTeams.fieldGoal;
  const mid = f.midYds + f.perPowerYds * ratingDelta(kicker, 'kickPower', config.ratings);
  const scale = Math.max(0.5, f.scaleYds * (1 - f.perAccuracy * ratingDelta(kicker, 'kickAccuracy', config.ratings)));
  // Physics (`qb.flight`, `qb.wind`): the kick plays as long as it is in this air and gravity, less what the wind carries it; a crosswind widens the spread.
  const air = kickAir(distanceYds, config);
  return 1 / (1 + det.exp((air.distanceYds - mid) / (scale * air.spread)));
}

/** A punt's gross in the sandbox's air: a kick that plays as `still` yards in the standard air goes this far here. */
function puntInAir(still: number, config: ResolvedConfig): number {
  // kickAir maps real yards to standard-air yards; invert it by bisection (it only grows with distance).
  let lo = 0, hi = Math.max(1, still) * 64;
  for (let i = 0; i < 48; i++) { const mid = (lo + hi) / 2; if (kickAir(mid, config).distanceYds < still) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}

/** The offense's points minus the defense's. */
const margin = (series: SeriesState, team: Team): number => series.score[team] - series.score[other(team)];

/** Behind in overtime with the ball: the game is over once this possession ends without the points, whatever the clock says. */
export const lastBall = (series: SeriesState, ctx: CallContext): boolean => !!ctx.overtime && margin(series, series.drive.offense) < 0;

/** With `fourthDown.overtimeLastBall` on, whether a call can still save the game on the last ball (`lastBall`): never a punt, and a field goal only if its points tie or win. */
export const savesGame = (call: FourthDownCall, series: SeriesState, config: ResolvedConfig, ctx: CallContext): boolean =>
  !config.specialTeams.fourthDown.overtimeLastBall || !lastBall(series, ctx) || call === 'go' || (call === 'fieldGoal' && -margin(series, series.drive.offense) <= config.specialTeams.fieldGoal.points);

/**
 * The AI's fourth down: go for it when the distance is short enough for the
 * field position (`fourthDown.goChart`), or when trailing late; otherwise a
 * field goal when it's likely enough (and enough to matter late), else a
 * punt, unless it's too close to punt (then go for it). Behind in overtime it
 * never gives the ball up without a chance to tie or win, with that switch on (`savesGame`).
 */
/** `risk`: a staff's appetite for going for it (the sandbox's coaches): the go chart's distances times this (1, the standard). */
export function fourthDownCall(series: SeriesState, config: ResolvedConfig, ctx: CallContext = NO_CLOCK, kicker: Kicker = {}, risk = 1): FourthDownCall {
  const d = series.drive;
  const F = config.specialTeams.fourthDown;
  if (d.down < config.sport.series.downsPerSeries) return 'go';
  const can = (call: FourthDownCall): FourthDownCall => (savesGame(call, series, config, ctx) ? call : 'go');
  const lead = margin(series, d.offense);
  const late = ctx.secondsLeft !== null && ctx.secondsLeft <= F.desperation.secondsLeft;
  if (late && -lead > F.desperation.trailingBy && d.distance <= F.desperation.maxDistance) {
    // A field goal that ties or wins it is still the call in range.
    const fgEnough = -lead <= F.fieldGoalOnlyWithin && kickChance(fieldGoalDistance(d.yardsToGoal, config), config, kicker) >= F.fieldGoalMinChance;
    return fgEnough ? 'fieldGoal' : 'go';
  }
  const zone = F.goChart.find((z) => d.yardsToGoal <= z.upToYardsToGoal);
  if (zone && d.distance <= zone.maxDistance * risk) return 'go';
  const fgOk = kickChance(fieldGoalDistance(d.yardsToGoal, config), config, kicker) >= F.fieldGoalMinChance;
  if (fgOk && !(late && -lead > F.fieldGoalOnlyWithin)) return can('fieldGoal');
  return d.yardsToGoal >= F.puntMinYardsToGoal ? can('punt') : 'go';
}

/** The receiving team takes over `theirYardsToGoal` from the goal it attacks. */
function changeOfPossession(series: SeriesState, theirYardsToGoal: number, config: ResolvedConfig, kick: KickResult, score: [number, number] = series.score): SeriesState {
  return { ...series, score, plays: series.plays + 1, drive: newDrive(other(series.drive.offense), theirYardsToGoal, config), lastKick: kick };
}

/** A touchdown on a return: the returning team scores and kicks off (a touchback for the other side). */
export function returnTouchdown(series: SeriesState, returner: Team, kick: KickResult, config: ResolvedConfig): SeriesState {
  const score: [number, number] = [...series.score];
  score[returner] += config.sport.scoring[config.sport.outcomeMapping.receiverWinsInGoal] ?? 0;
  return { ...series, score, plays: series.plays + 1, drive: newDrive(other(returner), config.specialTeams.kickoff.touchbackYardsToGoal, config), lastKick: kick };
}

/**
 * A punt from the line of scrimmage (seeded): gross distance by the punter's
 * power, a touchback in the end zone, no return when it's downed deep,
 * otherwise a fair catch or a return; rarely blocked (the other team takes
 * over at the line). `struck`: how a punt struck by hand (`next.ki`) came down, for drawing it.
 */
export function punt(series: SeriesState, config: ResolvedConfig, seed: number, punter: Kicker = {}): { series: SeriesState; kick: KickResult; struck?: StruckPunt } {
  const P = config.specialTeams.punt;
  const d = series.drive;
  const team = d.offense;
  const len = config.sport.field.lengthYds;
  const rand = drawer(seed);
  const base: KickResult = { kind: 'punt', team, good: true, blocked: false, distanceYds: 0, returnYds: 0, touchback: false, returnTd: false, points: 0, scoredBy: null };
  if (rand() < P.blockChance) {
    const kick = { ...base, good: false, blocked: true };
    return { series: changeOfPossession(series, len - d.yardsToGoal, config, kick), kick };
  }
  const still = Math.max(0, P.grossYds + P.perPowerYds * ratingDelta(punter, 'kickPower', config.ratings) + P.spreadYds * (2 * rand() - 1));
  // Physics: as far as this kick goes in this air and gravity, plus the wind's carry (`kickAir` turned around).
  const flown = config.qb.flight || config.qb.wind ? Math.max(0, puntInAir(still, config)) : still;
  // Struck by hand (`next.ki`): the press's leg and aim; null, and the punter's own, otherwise.
  const struck = struckPunt(flown, d.spotX, config);
  const gross = struck ? struck.grossYds : flown;
  const how = struck ? { struck } : {};
  const landing = d.yardsToGoal - gross;
  if (landing <= 0) {
    const kick = { ...base, distanceYds: d.yardsToGoal, touchback: true };
    return { series: changeOfPossession(series, config.sport.series.touchbackYardsToGoal, config, kick), kick, ...how };
  }
  const fair = struck?.outOfBounds || landing <= P.noReturnInsideYds || rand() < P.fairCatchChance;
  const ret = fair || (config.next.ki.enabled && config.next.ki.returns.fielded) ? 0 : Math.max(0, P.returnYds + P.returnSpreadYds * (2 * rand() - 1)) * (struck?.returnShare ?? 1);
  const theirs = len - landing - ret;
  if (theirs <= 0) {
    const kick = { ...base, distanceYds: gross, returnYds: len - landing, returnTd: true, points: config.sport.scoring[config.sport.outcomeMapping.receiverWinsInGoal] ?? 0, scoredBy: other(team) };
    return { series: returnTouchdown(series, other(team), kick, config), kick, ...how };
  }
  const kick = { ...base, distanceYds: gross, returnYds: ret };
  return { series: changeOfPossession(series, theirs, config, kick), kick, ...how };
}

/**
 * A field goal try (seeded): good with `kickChance` of its distance; a miss
 * gives the defense the ball at the spot of the kick (never closer to its own
 * goal than `missFloorYds`), a block at the line of scrimmage. Good: three
 * points and a kickoff.
 */
export function fieldGoal(series: SeriesState, config: ResolvedConfig, seed: number, kicker: Kicker = {}): { series: SeriesState; kick: KickResult } {
  const F = config.specialTeams.fieldGoal;
  const d = series.drive;
  const team = d.offense;
  const len = config.sport.field.lengthYds;
  const rand = drawer(seed);
  const distanceYds = fieldGoalDistance(d.yardsToGoal, config);
  const base: KickResult = { kind: 'fieldGoal', team, good: false, blocked: false, distanceYds, returnYds: 0, touchback: false, returnTd: false, points: 0, scoredBy: null };
  if (rand() < F.blockChance) {
    const kick = { ...base, blocked: true };
    return { series: changeOfPossession(series, len - d.yardsToGoal, config, kick), kick };
  }
  if (rand() < struckChance(kickChance(distanceYds, config, kicker), distanceYds, config)) {
    const score: [number, number] = [...series.score];
    score[team] += F.points;
    const kick = { ...base, good: true, points: F.points, scoredBy: team };
    return { series: changeOfPossession(series, config.specialTeams.kickoff.touchbackYardsToGoal, config, kick, score), kick };
  }
  const kick = base;
  return { series: changeOfPossession(series, Math.min(F.missFloorYds, len - (d.yardsToGoal + F.snapYds)), config, kick), kick };
}

/** The team that just scored a touchdown (`applyPlay` has already handed the ball to the other side). */
export const scorerOf = (series: SeriesState): Team => other(series.drive.offense);

/** After a touchdown, the AI kicks the extra point unless the score says go for two (`twoPoint.trailingBy`, late or with no clock). */
export function conversionCall(series: SeriesState, config: ResolvedConfig, ctx: CallContext = NO_CLOCK): ConversionCall {
  const T = config.specialTeams.twoPoint;
  const behind = -margin(series, scorerOf(series));
  const late = ctx.secondsLeft === null || ctx.secondsLeft <= T.lateSeconds;
  return late && T.trailingBy.includes(behind) ? 'two' : 'kick';
}

/** The extra-point kick after a touchdown (seeded): good with `kickChance` of `extraPoint.distanceYds`, blocked like a field goal. */
export function extraPoint(series: SeriesState, config: ResolvedConfig, seed: number, kicker: Kicker = {}): { series: SeriesState; kick: KickResult } {
  const team = scorerOf(series);
  const X = config.specialTeams.extraPoint;
  const rand = drawer(seed);
  const blocked = rand() < config.specialTeams.fieldGoal.blockChance;
  const good = !blocked && rand() < struckChance(kickChance(X.distanceYds, config, kicker), X.distanceYds, config);
  const score: [number, number] = [...series.score];
  if (good) score[team] += X.points;
  const kick: KickResult = { kind: 'extraPoint', team, good, blocked, distanceYds: X.distanceYds, returnYds: 0, touchback: false, returnTd: false, points: good ? X.points : 0, scoredBy: good ? team : null };
  return { series: { ...series, score, plays: series.plays + 1, lastKick: kick }, kick };
}

/** The XFL try's options (`specialTeams.tries.mode` = `xfl`): points and where the snap is, in order. */
export const tryOptions = (config: ResolvedConfig): readonly ConversionOption[] => config.sport.conversion.tiered;

/**
 * The AI's XFL try (an index into `tryOptions`): late in the game (or with no clock) and behind, the fewest points
 * that tie or lead (the most there are when none does); otherwise `tries.defaultOption`.
 */
export function xflTryCall(series: SeriesState, config: ResolvedConfig, ctx: CallContext = NO_CLOCK): number {
  const opts = tryOptions(config);
  if (!opts.length) return 0;
  const behind = -margin(series, scorerOf(series));
  const late = ctx.secondsLeft === null || ctx.secondsLeft <= config.specialTeams.twoPoint.lateSeconds;
  if (late && behind > 0) {
    let best = -1;
    opts.forEach((o, i) => { if (o.points >= behind && (best < 0 || o.points < opts[best]!.points)) best = i; });
    if (best >= 0) return best;
    return opts.reduce((m, o, i) => (o.points > opts[m]!.points ? i : m), 0);
  }
  return Math.max(0, Math.min(opts.length - 1, Math.floor(config.specialTeams.tries.defaultOption)));
}

/**
 * What marks a try's setup as one (`Situation.tryPoints`): its points, by where it is snapped from (an XFL option's, else
 * `twoPoint.points`). Only with `next.du.ai` on, the one reader (a defender weighing the ball in the air), so that off
 * the setup is what it always was. `points`: the option's own, when the caller has it.
 */
export const tryMark = (config: { next: { du: { ai: { enabled: boolean } } }; sport: ResolvedConfig['sport']; specialTeams: ResolvedConfig['specialTeams'] }, yardsToGoal: number, points?: number): { tryPoints?: number } =>
  config.next.du.ai.enabled
    ? { tryPoints: points ?? (config.specialTeams.tries.mode === 'xfl' ? config.sport.conversion.tiered.find((o) => o.yardsToGoal === yardsToGoal)?.points : undefined) ?? config.specialTeams.twoPoint.points }
    : {};

/**
 * A scrimmage try: one snap from `yardsToGoal` (default `twoPoint.yardsToGoal`; an XFL try passes its option's), the
 * scoring team on offense (run it with `createPlay` / `runPlay`).
 */
export const twoPointSetup = (series: SeriesState, config: ResolvedConfig, seed: number, yardsToGoal = config.specialTeams.twoPoint.yardsToGoal): PlaySetup => ({
  seed,
  down: config.sport.series.downsPerSeries,
  distance: yardsToGoal,
  yardsToGoal,
  spotX: series.drive.spotX,
  ...tryMark(config, yardsToGoal),
});

/**
 * Score the two-point try: good if the play ended in the end zone. The ball stays with the team about to receive the
 * kickoff. House rules (`customRules`) rule on the try's snap as on any other (`TRY_NO_GOOD`): `drive` is the try's own
 * (its spot, for conditions that read it; absent: the series' drive) and `events` the play's full events.
 */
export function applyTwoPoint(series: SeriesState, play: PlayState, config: ResolvedConfig, points = config.specialTeams.twoPoint.points, ruled: { drive?: DriveState; events?: readonly SimEvent[] } = {}): { series: SeriesState; kick: KickResult } {
  const result = play.result;
  if (!result) throw new Error('applyTwoPoint needs a finished play');
  const team = scorerOf(series);
  let good = result.outcome === config.sport.outcomeMapping.receiverWinsInGoal;
  const score: [number, number] = [...series.score];
  const rule = config.customRules?.list.length ? matchCustomRule(ruled.drive ?? series.drive, play, config, ruled.events ?? play.events) : null;
  if (rule) {
    const id = rule.then.id, n = rule.then.n;
    // Points as `applyPlay` counts them: whole, never negative, its default when unset.
    const pts = Math.max(0, Math.round(typeof n === 'number' && Number.isFinite(n) ? n : id === 'offensePoints' ? 1 : 2));
    if (id === 'touchdown') good = true;
    else if (TRY_NO_GOOD.includes(id)) good = false;
    else if (id === 'offensePoints') score[team] += pts;
    else if (id === 'defensePoints') score[team === 0 ? 1 : 0] += pts;
  }
  if (good) score[team] += points;
  const kick: KickResult = { kind: 'twoPoint', team, good, blocked: false, distanceYds: 0, returnYds: 0, touchback: false, returnTd: false, points: good ? points : 0, scoredBy: good ? team : null, ...(rule ? { houseRule: config.customRules.list.indexOf(rule) } : {}) };
  return { series: { ...series, score, plays: series.plays + 1, lastKick: kick }, kick };
}

/** An onside kick (`next.ki.onside`, seeded): short, and now and then the kicking team falls on it; else the receivers have a short field. `good`: recovered. */
function onsideKick(series: SeriesState, base: KickResult, config: ResolvedConfig, seed: number): { series: SeriesState; kick: KickResult } {
  const O = config.next.ki.onsideKick, rand = drawer(seed), receiver = series.drive.offense, len = config.sport.field.lengthYds;
  const goes = O.goesYds[0] + (O.goesYds[1] - O.goesYds[0]) * rand(), recovered = rand() < O.recoverChance;
  const kick: KickResult = { ...base, touchback: false, good: recovered, distanceYds: goes };
  const spot = O.fromYds + goes;
  return { series: { ...series, drive: newDrive(recovered ? other(receiver) : receiver, recovered ? len - spot : spot, config), lastKick: kick }, kick };
}

/**
 * The kickoff after a score (`applyPlay`, `fieldGoal` and the conversion
 * leave the receiving team on offense): a touchback by default; with
 * `kickoff.mode: 'return'` the receiving team starts where a seeded return
 * leaves it (rarely all the way back).
 */
export function kickoff(series: SeriesState, config: ResolvedConfig, seed: number): { series: SeriesState; kick: KickResult } {
  const K = config.specialTeams.kickoff;
  const receiver = series.drive.offense;
  const base: KickResult = { kind: 'kickoff', team: other(receiver), good: true, blocked: false, distanceYds: 0, returnYds: 0, touchback: K.mode !== 'return', returnTd: false, points: 0, scoredBy: null };
  const len = config.sport.field.lengthYds;
  if (config.next.ki.enabled && config.next.ki.onside) return onsideKick(series, base, config, seed);
  if (K.mode !== 'return') return { series: { ...series, drive: newDrive(receiver, K.touchbackYardsToGoal, config), lastKick: base }, kick: base };
  const rand = drawer(seed);
  if (rand() < K.returnTdChance) {
    const kick = { ...base, returnYds: len, returnTd: true, points: config.sport.scoring[config.sport.outcomeMapping.receiverWinsInGoal] ?? 0, scoredBy: receiver };
    return { series: returnTouchdown({ ...series, plays: series.plays - 1 }, receiver, kick, config), kick };
  }
  const start = Math.max(1, K.returnStartYds + K.spreadYds * (2 * rand() - 1));
  const kick = { ...base, returnYds: start };
  return { series: { ...series, drive: newDrive(receiver, len - start, config), lastKick: kick }, kick };
}
