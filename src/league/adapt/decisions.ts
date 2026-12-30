/**
 * The situational decisions of an adaptive staff, through the one chooser (`choose.ts`): fourth down (go, punt, field
 * goal) and the try (kick or two; with XFL tries 1, 2 or 3). Today's rule is the prior (the engine's go chart with the
 * staff's `risk`, its trailing-by list, its XFL pick); the film of each decision in its situation moves it.
 *
 * The film is the league's (all of it public), keyed `<decision>@<situation>|<option>` (`decisionKey`), on the tape
 * (`Tape.decisions`) and in each staff's `decisions`, faded and studied like plays: fourth down by the EPA of what
 * came of it (the snap's on a go, the kick's on a punt or field goal: `kickEpa`), the try by the points it scored.
 * Without staffs (a standard league, the game screen) the engine's rules decide as ever. Pure and seeded.
 *
 * Fourth down by win probability (J, 2026-12-06: "how does this compare to the every down playcall"; the method of the
 * 4th_down repo, adaptive): once the league's own win-probability model is fitted (`wp.ts`, `wpReady`), each option
 * is valued by its expected change in win probability (`fourthDownView`: go = the conversion chance × WP with a first
 * down (or the score) + the rest × WP after a turnover on downs; punt = WP with the other team at the expected net
 * punt; field goal = the kick's chance × WP three points up + the rest × WP after the miss), and the film of each call
 * is the ΔWP that came of it (`FOURTH_WP_DECISION`), shrunk toward the model's estimate. ΔWP is scored × `pointsPerWp`
 * so the chooser reads it on its usual scale. The chooser is unchanged (the chart × `Style.risk` the prior, the film
 * moving it); before the model is ready the values are EPA, as before. A toss-up (the best two allowed options within
 * `tossUpWp`) is flagged for screens and the almanac.
 */
import {
  conversionCall,
  fieldGoalDistance,
  fourthDownCall,
  kickChance,
  tryOptions,
  xflTryCall,
  savesGame,
  scorerOf,
  type CallContext,
  type FourthDownCall,
  type KickResult,
  type ResolvedConfig,
  type SeriesState,
} from '../../../engine/src';
import { DEFAULT_EPA_CONFIG, epAt, type EpaConfig, type EpModel, type Spot } from './epa';
import { chooseWeights, decide, decisionKey, pickIndex, rulePriors, shrink, type DecisionFilm } from './choose';
import { DEFAULT_WP_CONFIG, wpOf, wpReady, type WpConfig, type WpModel } from './wp';
import { chooserOf, DEFAULT_CALLER_CONFIG, unit, type CallerConfig, type TeamStaff } from './staff';

export const FOURTH_DECISION = 'fourth';
export const TRY_DECISION = 'try';
export const LATERAL_DECISION = 'lat';
/** Fourth down's film in win probability (ΔWP × `pointsPerWp`), kept apart from the EPA film (`FOURTH_DECISION`). */
export const FOURTH_WP_DECISION = 'fourthWp';

/** Fourth down by win probability (`fourthDownView`). */
export interface FourthWpConfig {
  /** ΔWP is scored as points × this (film and values), so the chooser's `perEpa` reads it on its usual scale. */
  pointsPerWp: number;
  /** The best two allowed options within this much expected WP: a toss-up (the 4th_down page: 1 WP point). */
  tossUpWp: number;
  /** Seconds of game clock each option uses (the 4th_down page: 6 each). */
  seconds: Record<FourthDownCall, number>;
  /** A conversion's prior chance at a distance: `base` − `perYard` × (distance − 1), within [`min`, `max`]. */
  convert: { base: number; perYard: number; min: number; max: number; priorTries: number };
  /** Yards past the line to gain a conversion reaches, on average. */
  gainPastSticks: number;
  /** What a try adds to a touchdown, before it's kicked (the EPA model's touchdown less the six). */
  tryPoints: number;
}

export const DEFAULT_FOURTH_WP_CONFIG: FourthWpConfig = {
  pointsPerWp: 20,
  tossUpWp: 0.01,
  seconds: { go: 6, punt: 6, fieldGoal: 6 },
  convert: { base: 0.7, perYard: 0.05, min: 0.1, max: 0.9, priorTries: 20 },
  gainPastSticks: 1,
  tryPoints: 0.95,
};

export interface DecisionsConfig {
  /** Fourth down's situations: distance to gain (upper bounds) and yards to goal (upper bounds). */
  fourth: { distanceEdges: number[]; fieldEdges: number[] };
  /** A field goal is on the menu only with at least this chance to be good (the chart's own minimum is the prior's). */
  minFieldGoalChance: number;
  /** Fourth down by win probability. */
  wp: FourthWpConfig;
  /**
   * How often the staff's engine-run carriers lateral on a snap (J, 2026-12-07: "the AI decides how often they lateral
   * the way they do anything else; it just defaults to off"): each option a chance a tick (`yac.lateral.aiChancePerTick`,
   * `rates` in `options` order). The prior is the league's own dial (the sandbox's AI laterals, 0 = off): the option
   * nearest it, played at the dial's exact value; the others are novel. Situations: `lateBehind` (the offense trailing
   * with `lateSeconds` or less left) and `normal`. Film: the snap's EPA. A player's own record moves the chance on top.
   */
  lateral: { options: string[]; rates: number[]; lateSeconds: number };
}

export const DEFAULT_DECISIONS_CONFIG: DecisionsConfig = {
  fourth: { distanceEdges: [1, 3, 6], fieldEdges: [10, 25, 40, 60] },
  minFieldGoalChance: 0.05,
  wp: DEFAULT_FOURTH_WP_CONFIG,
  lateral: { options: ['off', 'rare', 'often'], rates: [0, 0.002, 0.01], lateSeconds: 120 },
};

const bucket = (v: number, edges: readonly number[]): number => { const i = edges.findIndex((e) => v <= e); return i === -1 ? edges.length : i; };
const marginOf = (series: SeriesState, team: 0 | 1): number => series.score[team] - series.score[team === 0 ? 1 : 0];

/** Fourth down's situation: field zone × distance, and `late` when it's late and the offense is behind. */
export function fourthSituation(series: SeriesState, config: ResolvedConfig, ctx: CallContext, cfg: DecisionsConfig = DEFAULT_DECISIONS_CONFIG): string {
  const d = series.drive, F = config.specialTeams.fourthDown;
  const late = ctx.secondsLeft !== null && ctx.secondsLeft <= F.desperation.secondsLeft && marginOf(series, d.offense) < 0;
  return `f${bucket(d.yardsToGoal, cfg.fourth.fieldEdges)}-d${bucket(d.distance, cfg.fourth.distanceEdges)}${late ? '-late' : ''}`;
}

const FOURTH_OPTIONS: readonly FourthDownCall[] = ['go', 'punt', 'fieldGoal'];

/** What fourth down's win-probability view needs besides the series: the league's models, and each side's timeouts. */
export interface WpContext {
  model: WpModel;
  ep: EpModel;
  /** Timeouts left: the offense's, the defense's (absent: not counted). */
  timeouts?: readonly [number, number];
}

/** One fourth-down option as the win-probability view sees it. */
export interface FourthOption {
  option: FourthDownCall;
  /** On the menu (a punt needs room, a field goal a chance). */
  allowed: boolean;
  /** The offense's expected win probability after it, and the change from before the snap. */
  wp: number;
  dwp: number;
  /** The same outcomes read in expected points (the every-down view): EPA. */
  epa: number;
}

export interface FourthView {
  /** The offense's win probability before the call. */
  before: number;
  options: FourthOption[];
  /** The allowed option with the best expected WP, and whether the next best is within `tossUpWp` of it. */
  best: FourthDownCall;
  tossUp: boolean;
}

/** A conversion's chance at `distance`: the league's fourth-down tries in its band, shrunk toward the prior. */
export function convertChance(model: WpModel | undefined, distance: number, dcfg: DecisionsConfig = DEFAULT_DECISIONS_CONFIG): number {
  const C = dcfg.wp.convert;
  const prior = Math.max(C.min, Math.min(C.max, C.base - C.perYard * (Math.max(1, distance) - 1)));
  const f = model?.convert[`d${bucket(distance, dcfg.fourth.distanceEdges)}`];
  return f ? (f[1] + C.priorTries * prior) / (f[0] + C.priorTries) : prior;
}

/** Fourth down's options, each by what can come of it (the 4th_down repo's method): who has the ball where, and the points. */
function fourthOutcomes(series: SeriesState, config: ResolvedConfig, model: WpModel | undefined, dcfg: DecisionsConfig): Record<FourthDownCall, { p: number; pts: number; ours: boolean; ytg: number }[]> {
  const d = series.drive, len = config.sport.field.lengthYds, W = dcfg.wp;
  const restart = config.specialTeams.kickoff.touchbackYardsToGoal;
  const td = (config.sport.scoring[config.sport.outcomeMapping.receiverWinsInGoal] ?? 6) + W.tryPoints;
  const pc = convertChance(model, d.distance, dcfg);
  const gained = d.yardsToGoal - d.distance - W.gainPastSticks;
  const success = d.distance >= d.yardsToGoal || gained <= 0 ? { p: pc, pts: td, ours: false, ytg: restart } : { p: pc, pts: 0, ours: true, ytg: gained };
  const P = config.specialTeams.punt, landing = d.yardsToGoal - P.grossYds;
  const ret = landing <= P.noReturnInsideYds ? 0 : (1 - P.fairCatchChance) * P.returnYds;
  const puntTo = landing <= 0 ? config.sport.series.touchbackYardsToGoal : Math.max(1, Math.min(len - 1, len - landing - ret));
  const F = config.specialTeams.fieldGoal, pk = kickChance(fieldGoalDistance(d.yardsToGoal, config), config);
  return {
    go: [success, { p: 1 - pc, pts: 0, ours: false, ytg: Math.max(1, len - d.yardsToGoal) }],
    punt: [{ p: 1, pts: 0, ours: false, ytg: puntTo }],
    fieldGoal: [{ p: pk, pts: F.points, ours: false, ytg: restart }, { p: 1 - pk, pts: 0, ours: false, ytg: Math.max(1, Math.min(F.missFloorYds, len - (d.yardsToGoal + F.snapYds))) }],
  };
}

/**
 * Fourth down in win probability, and the same outcomes in expected points: each option's expected WP for the
 * offense after it (its clock used: `seconds`), the change from before, its EPA, the best allowed option and the
 * toss-up flag. `secondsLeft` is the game's (`callContext`). Pure.
 */
export function fourthDownView(series: SeriesState, config: ResolvedConfig, secondsLeft: number, w: WpContext, dcfg: DecisionsConfig = DEFAULT_DECISIONS_CONFIG, wcfg: WpConfig = DEFAULT_WP_CONFIG, ecfg: EpaConfig = DEFAULT_EPA_CONFIG): FourthView {
  const d = series.drive, game = config.clock.quarters * config.clock.quarterSeconds;
  const margin = marginOf(series, d.offense), tos = w.timeouts;
  const first = (ytg: number): Spot => ({ down: 1, distance: Math.min(config.sport.series.yardsForFirstDown, ytg), yardsToGoal: ytg });
  /** The offense's WP with `m` its margin and the ball (`ours` or not) first and ten at `ytg`, `left` seconds to go. */
  const wpAt = (m: number, ours: boolean, spot: Spot, left: number): number => {
    const ep = epAt(w.ep, spot, ecfg), leftShare = Math.max(0, left) / game;
    return ours ? wpOf(w.model, { margin: m, leftShare, ep, ...(tos ? { timeouts: tos } : {}) }, wcfg) : 1 - wpOf(w.model, { margin: -m, leftShare, ep, ...(tos ? { timeouts: [tos[1], tos[0]] as const } : {}) }, wcfg);
  };
  const here: Spot = { down: d.down, distance: d.distance, yardsToGoal: d.yardsToGoal };
  const before = wpAt(margin, true, here, secondsLeft), ep0 = epAt(w.ep, here, ecfg);
  const outs = fourthOutcomes(series, config, w.model, dcfg);
  const allowed = allowedOf(series, config, dcfg);
  const options = FOURTH_OPTIONS.map((option): FourthOption => {
    const left = secondsLeft - dcfg.wp.seconds[option];
    let wp = 0, ep = 0;
    for (const o of outs[option]) {
      wp += o.p * wpAt(margin + o.pts, o.ours, first(o.ytg), left);
      ep += o.p * (o.pts > 0 ? o.pts : (o.ours ? 1 : -1) * epAt(w.ep, first(o.ytg), ecfg));
    }
    return { option, allowed: allowed(option), wp, dwp: wp - before, epa: ep - ep0 };
  });
  const ranked = options.filter((o) => o.allowed).sort((a, b) => b.wp - a.wp);
  return { before, options, best: ranked[0]?.option ?? 'go', tossUp: ranked.length > 1 && ranked[0]!.wp - ranked[1]!.wp <= dcfg.wp.tossUpWp };
}

/**
 * Fourth down's options in expected points alone (no win-probability model needed): each option's EPA from what can
 * come of it under these rules (`fourthOutcomes`: the field goal's points, the touchdown's, the league's conversion
 * chance) and the league's expected points (`ep`, read with `ecfg`). The same `epa` `fourthDownView` gives.
 */
export function fourthEpValues(series: SeriesState, config: ResolvedConfig, ep: EpModel, ecfg: EpaConfig = DEFAULT_EPA_CONFIG, dcfg: DecisionsConfig = DEFAULT_DECISIONS_CONFIG, model?: WpModel): number[] {
  const d = series.drive, outs = fourthOutcomes(series, config, model, dcfg);
  const first = (ytg: number): Spot => ({ down: 1, distance: Math.min(config.sport.series.yardsForFirstDown, ytg), yardsToGoal: ytg });
  const ep0 = epAt(ep, { down: d.down, distance: d.distance, yardsToGoal: d.yardsToGoal }, ecfg);
  return FOURTH_OPTIONS.map((option) => outs[option].reduce((sum, o) => sum + o.p * (o.pts > 0 ? o.pts : (o.ours ? 1 : -1) * epAt(ep, first(o.ytg), ecfg)), 0) - ep0);
}

/** A punt needs room (`puntMinYardsToGoal`), a field goal a chance (`minFieldGoalChance`); going for it is always allowed. */
function allowedOf(series: SeriesState, config: ResolvedConfig, dcfg: DecisionsConfig): (o: string) => boolean {
  const d = series.drive, F = config.specialTeams.fourthDown;
  return (o) => o === 'go' || (o === 'punt' ? d.yardsToGoal >= F.puntMinYardsToGoal : kickChance(fieldGoalDistance(d.yardsToGoal, config), config) >= dcfg.minFieldGoalChance);
}

/** The calls on a staff's fourth-down menu here (`callFourth`), in its order. */
export const fourthAllowed = (series: SeriesState, config: ResolvedConfig, ctx: CallContext, dcfg: DecisionsConfig = DEFAULT_DECISIONS_CONFIG): FourthDownCall[] => {
  const open = allowedOf(series, config, dcfg);
  return FOURTH_OPTIONS.filter((o) => open(o) && savesGame(o, series, config, ctx));
};

/**
 * Each option's value for the chooser by win probability: its ΔWP film in this situation (× `pointsPerWp`), shrunk
 * toward the model's expected ΔWP by `sitPriorSnaps`. No film: the model's values.
 */
export function fourthWpValues(film: DecisionFilm | undefined, sit: string, view: FourthView, cfg: CallerConfig = DEFAULT_CALLER_CONFIG, dcfg: DecisionsConfig = DEFAULT_DECISIONS_CONFIG): number[] {
  return FOURTH_OPTIONS.map((o, i) => shrink(film?.[decisionKey(FOURTH_WP_DECISION, sit, o)], view.options[i]!.dwp * dcfg.wp.pointsPerWp, cfg.adaptive.sitPriorSnaps));
}

/**
 * The staff's fourth-down call: the engine's chart (with the staff's `risk`) is the prior, the film of each call in
 * this situation moves it. A punt needs room (`puntMinYardsToGoal`), a field goal a chance (`minFieldGoalChance`).
 * Behind in overtime, with `fourthDown.overtimeLastBall` on, nothing that gives the ball up without a chance to tie or win is allowed (`savesGame`).
 * With the league's win-probability model ready (`w`, and a game clock), each option is valued by ΔWP (`view`);
 * otherwise by its EPA film, as before. `one` (one expected-points source, ./ep_table.ts): the league's expected points
 * and their reader under this game's rules. With it, the win-probability view reads that config, and without a ready
 * WP model each option's EPA film is shrunk toward its expected EPA under the rules (`fourthEpValues`) instead of toward
 * the situation's mean, so what a field goal or a touchdown is worth here moves the call before any film exists.
 */
export function callFourth(staff: TeamStaff, series: SeriesState, config: ResolvedConfig, ctx: CallContext, seed: number, cfg: CallerConfig = DEFAULT_CALLER_CONFIG, dcfg: DecisionsConfig = DEFAULT_DECISIONS_CONFIG, w?: WpContext, one?: { ep: EpModel; ecfg: EpaConfig }): { call: FourthDownCall; sit: string; view?: FourthView } {
  const rule = fourthDownCall(series, config, ctx, undefined, staff.style.risk);
  const open = allowedOf(series, config, dcfg), allowed = (o: string): boolean => open(o) && savesGame(o as FourthDownCall, series, config, ctx);
  const sit = fourthSituation(series, config, ctx, dcfg);
  const a = cfg.adaptive, priors = rulePriors(FOURTH_OPTIONS, rule, a, allowed);
  if (w && ctx.secondsLeft !== null && wpReady(w.model)) {
    const view = fourthDownView(series, config, ctx.secondsLeft, w, dcfg, DEFAULT_WP_CONFIG, one?.ecfg ?? DEFAULT_EPA_CONFIG);
    const weights = chooseWeights(priors, fourthWpValues(staff.decisions, sit, view, cfg, dcfg), chooserOf(staff.style), a);
    return { call: FOURTH_OPTIONS[pickIndex(weights, unit(seed, 5))]!, sit, view };
  }
  if (one) {
    const model = fourthEpValues(series, config, one.ep, one.ecfg, dcfg, w?.model);
    const values = FOURTH_OPTIONS.map((o, i) => shrink(staff.decisions?.[decisionKey(FOURTH_DECISION, sit, o)], model[i]!, a.sitPriorSnaps));
    return { call: FOURTH_OPTIONS[pickIndex(chooseWeights(priors, values, chooserOf(staff.style), a), unit(seed, 5))]!, sit };
  }
  const call = decide(staff.decisions, FOURTH_DECISION, sit, FOURTH_OPTIONS, priors, chooserOf(staff.style), unit(seed, 5), a) as FourthDownCall;
  return { call, sit };
}

/**
 * The league's fourth-down tries by distance band from a tape's decision film: each `fourth@<situation>|go` line's
 * snaps and successes, by the situation's `d<n>` (what `convertChance` reads).
 */
export function conversionsOf(decisions: Readonly<Record<string, readonly number[]>> | undefined): Record<string, [number, number]> {
  const out: Record<string, [number, number]> = {}, head = `${FOURTH_DECISION}@`;
  for (const k of Object.keys(decisions ?? {}).sort()) {
    if (!k.startsWith(head) || !k.endsWith('|go')) continue;
    const band = /-(d\d+)/.exec(k)?.[1];
    if (!band) continue;
    const l = decisions![k]!, o = out[band] ?? [0, 0];
    out[band] = [o[0] + (l[0] ?? 0), o[1] + (l[2] ?? 0)];
  }
  return out;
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
 * tells apart. With XFL tries the answer is an index into `tryOptions`. Behind in overtime it never tries for too few.
 */
export function callTry(staff: TeamStaff, series: SeriesState, config: ResolvedConfig, ctx: CallContext, seed: number, cfg: CallerConfig = DEFAULT_CALLER_CONFIG): { option: string; index: number; sit: string } {
  const opts = tryOptionsOf(config), xfl = config.specialTeams.tries.mode === 'xfl';
  const rule = xfl ? opts[xflTryCall(series, config, ctx)] ?? opts[0]! : conversionCall(series, config, ctx);
  const late = ctx.secondsLeft === null || ctx.secondsLeft <= config.specialTeams.twoPoint.lateSeconds;
  const sit = `${rule}${late ? '-late' : ''}`;
  const a = cfg.adaptive;
  // Behind in overtime the try is the last play: an option too small to tie is no option, while one that can is there.
  const scorer = scorerOf(series), behind = series.score[scorer === 0 ? 1 : 0] - series.score[scorer], S = config.specialTeams;
  const worth = (o: string): number => (xfl ? Number(o) : o === 'two' ? S.twoPoint.points : S.extraPoint.points);
  const last = !!ctx.overtime && behind > 0 && opts.some((o) => worth(o) >= behind), allowed = (o: string): boolean => !last || worth(o) >= behind;
  const pick = allowed(rule) ? rule : opts.find(allowed)!;
  const option = decide(staff.decisions, TRY_DECISION, sit, opts, rulePriors(opts, pick, a, allowed), chooserOf(staff.style), unit(seed, 6), a);
  return { option, index: opts.indexOf(option), sit };
}

/**
 * The staff's lateral rate for a snap (`DecisionsConfig.lateral`): the option and the chance a tick it plays at. Null
 * when laterals are off in the engine (`yac.lateral.enabled`).
 */
export function callLateral(staff: TeamStaff, series: SeriesState, config: ResolvedConfig, ctx: CallContext, seed: number, cfg: CallerConfig = DEFAULT_CALLER_CONFIG, dcfg: DecisionsConfig = DEFAULT_DECISIONS_CONFIG): { option: string; rate: number; sit: string } | null {
  const k = config.yac.lateral, L = dcfg.lateral;
  if (!k.enabled) return null;
  const dial = Math.max(0, k.aiChancePerTick);
  const far = (r: number): number => (dial === 0 || r === 0 ? (dial === r ? 0 : Infinity) : Math.abs(Math.log(r / dial)));
  const rule = L.options.reduce((best, o, i) => (far(L.rates[i]!) < far(L.rates[L.options.indexOf(best)]!) ? o : best), L.options[0]!);
  const off = series.drive.offense, behind = series.score[off] < series.score[off === 0 ? 1 : 0];
  const sit = behind && ctx.secondsLeft !== null && ctx.secondsLeft <= L.lateSeconds ? 'lateBehind' : 'normal';
  const a = cfg.adaptive;
  const option = decide(staff.decisions, LATERAL_DECISION, sit, L.options, rulePriors(L.options, rule, a), chooserOf(staff.style), unit(seed, 7), a);
  return { option, rate: option === rule ? dial : L.rates[L.options.indexOf(option)]!, sit };
}
