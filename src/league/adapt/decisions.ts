/**
 * The situational decisions of an adaptive staff, through the one chooser (`choose.ts`): fourth down (go, punt, field
 * goal) and the try (kick or two; with XFL tries 1, 2 or 3). Today's rule is the prior (the engine's go chart with the
 * staff's `risk`, its trailing-by list, its XFL pick); the film of each decision in its situation moves it.
 *
 * The film is the league's (all of it public), keyed `<decision>@<situation>|<option>` (`decisionKey`), on the tape
 * (`Tape.decisions`) and in each staff's `decisions`, faded and studied like plays: fourth down by the EPA of what
 * came of it (the snap's on a go, the kick's on a punt or field goal: `kickEpa`), the try by the points it scored.
 * Without staffs (a standard league, the game screen) the engine's rules decide as ever. Pure and seeded.
 */
import {
  conversionCall,
  fieldGoalDistance,
  fourthDownCall,
  kickChance,
  tryOptions,
  xflTryCall,
  type CallContext,
  type FourthDownCall,
  type KickResult,
  type ResolvedConfig,
  type SeriesState,
} from '../../../engine/src';
import { DEFAULT_EPA_CONFIG, epAt, type EpaConfig, type EpModel, type Spot } from './epa';
import { decide, rulePriors } from './choose';
import { chooserOf, DEFAULT_CALLER_CONFIG, unit, type CallerConfig, type TeamStaff } from './staff';

export const FOURTH_DECISION = 'fourth';
export const TRY_DECISION = 'try';

export interface DecisionsConfig {
  /** Fourth down's situations: distance to gain (upper bounds) and yards to goal (upper bounds). */
  fourth: { distanceEdges: number[]; fieldEdges: number[] };
  /** A field goal is on the menu only with at least this chance to be good (the chart's own minimum is the prior's). */
  minFieldGoalChance: number;
}

export const DEFAULT_DECISIONS_CONFIG: DecisionsConfig = { fourth: { distanceEdges: [1, 3, 6], fieldEdges: [10, 25, 40, 60] }, minFieldGoalChance: 0.05 };

const bucket = (v: number, edges: readonly number[]): number => { const i = edges.findIndex((e) => v <= e); return i === -1 ? edges.length : i; };
const marginOf = (series: SeriesState, team: 0 | 1): number => series.score[team] - series.score[team === 0 ? 1 : 0];

/** Fourth down's situation: field zone × distance, and `late` when it's late and the offense is behind. */
export function fourthSituation(series: SeriesState, config: ResolvedConfig, ctx: CallContext, cfg: DecisionsConfig = DEFAULT_DECISIONS_CONFIG): string {
  const d = series.drive, F = config.specialTeams.fourthDown;
  const late = ctx.secondsLeft !== null && ctx.secondsLeft <= F.desperation.secondsLeft && marginOf(series, d.offense) < 0;
  return `f${bucket(d.yardsToGoal, cfg.fourth.fieldEdges)}-d${bucket(d.distance, cfg.fourth.distanceEdges)}${late ? '-late' : ''}`;
}

const FOURTH_OPTIONS: readonly FourthDownCall[] = ['go', 'punt', 'fieldGoal'];

/**
 * The staff's fourth-down call: the engine's chart (with the staff's `risk`) is the prior, the film of each call in
 * this situation moves it. A punt needs room (`puntMinYardsToGoal`), a field goal a chance (`minFieldGoalChance`).
 */
export function callFourth(staff: TeamStaff, series: SeriesState, config: ResolvedConfig, ctx: CallContext, seed: number, cfg: CallerConfig = DEFAULT_CALLER_CONFIG, dcfg: DecisionsConfig = DEFAULT_DECISIONS_CONFIG): { call: FourthDownCall; sit: string } {
  const rule = fourthDownCall(series, config, ctx, undefined, staff.style.risk);
  const d = series.drive, F = config.specialTeams.fourthDown;
  const allowed = (o: string): boolean => o === 'go' || (o === 'punt' ? d.yardsToGoal >= F.puntMinYardsToGoal : kickChance(fieldGoalDistance(d.yardsToGoal, config), config) >= dcfg.minFieldGoalChance);
  const sit = fourthSituation(series, config, ctx, dcfg);
  const a = cfg.adaptive;
  const call = decide(staff.decisions, FOURTH_DECISION, sit, FOURTH_OPTIONS, rulePriors(FOURTH_OPTIONS, rule, a, allowed), chooserOf(staff.style), unit(seed, 5), a) as FourthDownCall;
  return { call, sit };
}

/**
 * A kick's EPA for the team that kicked it (`before` is its spot): points it scored less what the spot was worth;
 * otherwise the other team's expected points at its new spot, against.
 */
export function kickEpa(model: EpModel, before: Spot, offense: 0 | 1, k: { series: SeriesState; kick: KickResult }, cfg: EpaConfig = DEFAULT_EPA_CONFIG): number {
  const ep0 = epAt(model, before, cfg);
  if (k.kick.returnTd) return -cfg.touchdown - ep0;
  if (k.kick.scoredBy === offense) return k.kick.points - ep0;
  const nd = k.series.drive, ep1 = epAt(model, { down: nd.down, distance: nd.distance, yardsToGoal: nd.yardsToGoal }, cfg);
  return (nd.offense === offense ? ep1 : -ep1) - ep0;
}

/** The try's options: `kick`/`two`, or with XFL tries each option's points (`tryOptions` order). */
export const tryOptionsOf = (config: ResolvedConfig): string[] => (config.specialTeams.tries.mode === 'xfl' ? tryOptions(config).map((o) => String(o.points)) : ['kick', 'two']);

/**
 * The staff's try: the engine's call (the trailing-by list; with XFL tries its pick) is the prior, the points each
 * option has scored in this situation move it. The situation is the rule's own pick, late or not: the cases the rule
 * tells apart. With XFL tries the answer is an index into `tryOptions`.
 */
export function callTry(staff: TeamStaff, series: SeriesState, config: ResolvedConfig, ctx: CallContext, seed: number, cfg: CallerConfig = DEFAULT_CALLER_CONFIG): { option: string; index: number; sit: string } {
  const opts = tryOptionsOf(config), xfl = config.specialTeams.tries.mode === 'xfl';
  const rule = xfl ? opts[xflTryCall(series, config, ctx)] ?? opts[0]! : conversionCall(series, config, ctx);
  const late = ctx.secondsLeft === null || ctx.secondsLeft <= config.specialTeams.twoPoint.lateSeconds;
  const sit = `${rule}${late ? '-late' : ''}`;
  const a = cfg.adaptive;
  const option = decide(staff.decisions, TRY_DECISION, sit, opts, rulePriors(opts, rule, a), chooserOf(staff.style), unit(seed, 6), a);
  return { option, index: opts.indexOf(option), sit };
}
