/**
 * Coach shapes: how a league's staffs innovate and learn, as distributions (median, IQR, hard limits) the way player
 * bodies are. Each staff's value is the distribution's quantile at a stable seeded draw for (league, team, parameter),
 * so a staff keeps its place in the league when a person reshapes it: a bold one stays bold. A parameter left at the
 * standard is never drawn: the staff keeps the style the league gave it. Pure.
 */
import { hashUnit } from '../../franchise/trade';
import type { TeamId } from '../../franchise/types';
import { DEFAULT_ADAPT_CONFIG, leagueStyle, type AdaptState } from '../adapt/learn';
import type { Style } from '../adapt/staff';
import { quantile, sameDist, widened, type Dist } from './dist';
import { SANDBOX_LIMITS } from './config';

export type CoachParam = 'invent' | 'mutation' | 'copycat' | 'film' | 'risk' | 'drift' | 'explore';

export interface CoachParamSpec {
  id: CoachParam;
  label: string;
  help: string;
  /** The `Style` field it sets. */
  field: keyof Pick<Style, 'curiosity' | 'mutation' | 'copycat' | 'trust' | 'risk' | 'drift' | 'explore'>;
  /** The range a person would plan for, before the sandbox's widening. */
  planned: [number, number];
  /** Where it stops meaning anything (a probability tops out at 1). */
  ceiling?: number;
  /** What it does past the obvious, said once. */
  note?: string;
}

const S = DEFAULT_ADAPT_CONFIG.style;
const uniformDist = ([lo, hi]: readonly [number, number]): Dist => ({ median: (lo + hi) / 2, p25: lo + (hi - lo) / 4, p75: lo + (3 * (hi - lo)) / 4, min: lo, max: hi });
const ONE: Dist = { median: 1, p25: 1, p75: 1, min: 1, max: 1 };

export const COACH_PARAMS: readonly CoachParamSpec[] = [
  { id: 'invent', field: 'curiosity', label: 'Invent rate', help: 'Ideas a staff tries each offseason, as a share of the most (4). Past 1, more ideas than today allows.', planned: [0, 5], note: 'Each idea is practiced, so a staff tries at most 24 an offseason: at Normal speed, past 6 (3 after a rule change) it invents as fast as it can.' },
  { id: 'mutation', field: 'mutation', label: 'Mutation size', help: 'How big its new ideas are: edits per idea and how far a route bends (1 = today).', planned: [0, 4] },
  { id: 'copycat', field: 'copycat', label: 'Copycat', help: 'Chance it copies a play that worked for someone else, and a better defense’s scheme.', planned: [0, 2], note: 'Past 1 it copies every time it can, copies that many times more plays an offseason (2 today) and believes a play on that much less film.' },
  { id: 'film', field: 'trust', label: 'Film weight', help: 'How hard it leans on what the film says works (0 = ignores it and calls by the usual odds). It picks starters and values bodies by the same weight.', planned: [0, 5] },
  { id: 'risk', field: 'risk', label: 'Risk appetite', help: 'How far it goes for it on fourth down (× today’s go chart).', planned: [0, 4] },
  { id: 'drift', field: 'drift', label: 'Scheme drift', help: 'How far its defensive scheme wanders on taste each offseason (× today’s).', planned: [0, 5] },
  { id: 'explore', field: 'explore', label: 'Exploration share', help: 'How much of every call it leaves to habit, to keep trying what the film has turned it off (× today’s).', planned: [0, 10] },
];

export const coachSpec = (id: CoachParam): CoachParamSpec => COACH_PARAMS.find((p) => p.id === id)!;

/** Today's distribution of a parameter across the league's staffs. */
export function standardCoachDist(id: CoachParam): Dist {
  if (id === 'invent') return uniformDist(S.curiosity);
  if (id === 'copycat') return uniformDist(S.copycat);
  if (id === 'film') return uniformDist(S.trust);
  return ONE;
}

/** The widest a parameter may be set: its planned range widened around today's median (never below 0, a chance ≤ 1 by meaning). */
export function coachLimits(id: CoachParam): [number, number] {
  const p = coachSpec(id), med = standardCoachDist(id).median;
  const [lo, hi] = widened(med, p.planned[0], p.planned[1], SANDBOX_LIMITS.factor, 0);
  return [Math.round(lo * 100) / 100, Math.round(hi * 100) / 100];
}

export type CoachShape = Partial<Record<CoachParam, Dist>>;

export const trimCoachShape = (shape: CoachShape): CoachShape =>
  Object.fromEntries(COACH_PARAMS.filter((p) => shape[p.id] && !sameDist(shape[p.id]!, standardCoachDist(p.id))).map((p) => [p.id, shape[p.id]!])) as CoachShape;

/** One staff's value of a parameter: the distribution at its stable draw (a chance capped at 1). */
export function coachValue(seed: number, teamId: TeamId, id: CoachParam, d: Dist): number {
  const v = quantile(d, hashUnit(seed, 'sandbox-coach', id, teamId));
  const cap = coachSpec(id).ceiling;
  return Math.round((cap !== undefined ? Math.min(cap, v) : v) * 1000) / 1000;
}

/**
 * Every staff's style with the shape's parameters drawn. A parameter at the standard keeps the style as it is, unless
 * `was` (the shape applied before) had bent it: then each staff gets back the value the league gave it.
 */
export function shapeStaffs(adapt: AdaptState, seed: number, shape: CoachShape, was: CoachShape = {}): AdaptState {
  const t = trimCoachShape(shape), back = COACH_PARAMS.filter((p) => trimCoachShape(was)[p.id] && !t[p.id]);
  if (!Object.keys(t).length && !back.length) return adapt;
  const staffs = { ...adapt.staffs };
  for (const [teamId, st] of Object.entries(staffs)) {
    const style: Style = { ...st.style }, own = back.length ? leagueStyle(seed, teamId) : style;
    for (const p of back) { const v = own[p.field]; if (v === undefined) delete style[p.field as 'mutation' | 'risk' | 'drift' | 'explore']; else style[p.field] = v; }
    for (const p of COACH_PARAMS) { const d = t[p.id]; if (d) style[p.field] = coachValue(seed, teamId, p.id, d); }
    staffs[teamId] = { ...st, style };
  }
  return { ...adapt, staffs };
}

/** A staff's sandbox values for its page: each parameter as the staff has it now (1 where it isn't set). */
export function staffValues(style: Style): { spec: CoachParamSpec; value: number }[] {
  return COACH_PARAMS.map((spec) => ({ spec, value: (style[spec.field] as number | undefined) ?? 1 }));
}
