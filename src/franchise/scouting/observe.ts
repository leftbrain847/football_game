/**
 * Scouting methods at work: one report = one look at one prospect. The observation is `truth + the scout's biases +
 * noise`; the noise really drawn includes his hidden accuracy, but the sd written on the report (what the knowledge
 * model trusts) comes only from the method, his listed skills and the school tier.
 */
import type { RatingKey } from '../../../engine/src';
import { GROUP_OF } from './config';
import { PERSONALITY_KEYS, type PersonalityKey } from '../config';
import { deriveSeed } from '../seeds';
import { DEFAULT_SCOUTING_CONFIG, FACET_LABELS, FLAGS, categoryOf, type Category, type FacetKey, type MethodId, type ScoutingConfig } from './config';
import { facetsFor } from './facets';
import { measuredSd, physicalFromMeasured, priorOf } from './estimate';
import { chance, gauss, roundTo, seeded, type Rand } from './rand';
import { biasFor } from './scouts';
import type { Prospect, Report, School, Scout } from './types';

/** The true value of a facet (the game's eyes only). */
export function truthOf(p: Prospect, f: FacetKey): number {
  if (f === 'potential') return p.truth.potential;
  if (f === 'injuryRisk') return p.truth.injuryRisk;
  if ((PERSONALITY_KEYS as readonly string[]).includes(f)) return p.truth.personality[f as PersonalityKey];
  return p.truth.ratings[f as RatingKey];
}

/** Noise multiplier of a listed skill (1–5). */
export const skillNoise = (skill: number, cfg: ScoutingConfig = DEFAULT_SCOUTING_CONFIG): number =>
  cfg.knowledge.skillNoise[Math.max(0, Math.min(cfg.knowledge.skillNoise.length - 1, Math.round(skill) - 1))]!;

/** The sd a report of this method by this scout carries for a category (undefined: the method doesn't see it). */
export function nominalSd(method: MethodId, cat: Category, scout: Scout | null, p: Prospect, school: School, cfg: ScoutingConfig = DEFAULT_SCOUTING_CONFIG): number | undefined {
  const m = cfg.methods[method], base = m.sd[cat];
  if (base === undefined) return undefined;
  let sd = base;
  // Exact numbers off a stopwatch don't depend on who holds it.
  if (scout && !(m.measures && cat === 'physical')) sd *= skillNoise(scout.groupSkill[GROUP_OF[p.position]], cfg) * skillNoise(scout.regionSkill[school.region], cfg);
  if (m.schoolSensitive) sd *= cfg.tiers[school.tier].observeNoise;
  if (p.formerPosition && cat === 'skill') sd *= cfg.knowledge.positionChangeNoise;
  return sd;
}

export interface ObserveCtx { seed: number; year: number; week: number }

/** Can this method see this facet? */
function sees(method: MethodId, f: FacetKey, cfg: ScoutingConfig): boolean {
  const m = cfg.methods[method], cat = categoryOf(f);
  if (m.sd[cat] === undefined) return false;
  return cat !== 'character' || !m.characterKeys || m.characterKeys.includes(f as PersonalityKey);
}

/** One look at one prospect. Deterministic: the same seed, week, scout, prospect and method give the same report. */
export function observe(ctx: ObserveCtx, p: Prospect, school: School, scout: Scout | null, method: MethodId, cfg: ScoutingConfig = DEFAULT_SCOUTING_CONFIG): Report {
  const rand = seeded(deriveSeed(ctx.seed, 'report', ctx.year, ctx.week, scout?.id ?? 'event', p.id, method));
  const m = cfg.methods[method];
  const measuredNow = m.measures && !(method === 'testing' && p.skipsDrills) ? p.truth.measurables : null;
  const fromStopwatch = measuredNow ? physicalFromMeasured(measuredNow, cfg) : null;
  const obs: Report['obs'] = {}, sd: Report['sd'] = {};
  for (const f of facetsFor(p.position)) {
    if (!sees(method, f, cfg)) continue;
    const cat = categoryOf(f);
    if (m.measures && cat === 'physical' && !fromStopwatch) continue;
    const stopwatch = fromStopwatch && cat === 'physical' ? fromStopwatch[f as RatingKey] : undefined;
    const nominal = stopwatch !== undefined ? measuredSd(f as RatingKey, cfg) : nominalSd(method, cat, scout, p, school, cfg)!;
    const real = nominal * (scout && stopwatch === undefined ? scout.hidden.accuracy : 1);
    const bias = scout && stopwatch === undefined ? biasFor(scout, cat, p, school) : 0;
    const v = stopwatch ?? gauss(rand, truthOf(p, f) + bias, real);
    obs[f] = roundTo(v, 1); sd[f] = roundTo(nominal, 2);
  }
  const flagsFound = p.truth.flags.filter(() => m.flagFind > 0 && chance(rand, m.flagFind));
  const rumorsCleared = p.rumors.filter((f) => !p.truth.flags.includes(f) && m.flagFind > 0 && chance(rand, m.flagFind));
  const report: Report = {
    id: `r${deriveSeed(ctx.seed, 'rid', ctx.year, ctx.week, scout?.id ?? 'event', p.id, method).toString(36)}`,
    prospectId: p.id, scoutId: scout?.id ?? null, method, year: ctx.year, week: ctx.week, obs, sd,
    measured: measuredNow, flagsFound, rumorsCleared, note: '',
  };
  report.note = noteFor(report, p, rand, cfg);
  return report;
}

const SKILL_UP = ['Best trait: {f}.', 'Best thing he does: {f}.', 'His {f} would hold up in the league today.', 'Coaches rave about his {f}, and they are right.'];
const SKILL_DOWN = ['Worry: {f}.', 'Teams will test his {f}.', 'He gets by on effort, not {f}.', 'His {f} needs a year of coaching.'];

/** A label inside a sentence: lower-case first letter unless it's an acronym (IQ). */
const inline = (label: string): string => label.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase());

/** One line in the scout's voice: the best and worst of what he saw, or the method's headline. */
export function noteFor(r: Report, p: Prospect, rand: Rand, cfg: ScoutingConfig = DEFAULT_SCOUTING_CONFIG): string {
  const prior = priorOf(p.position, cfg), lines: string[] = [];
  if (r.measured && (r.method === 'testing' || r.method === 'workout')) {
    const x = r.measured;
    lines.push(`${x.forty.toFixed(2)} in the 40, ${x.vertical} in vertical, ${x.bench} reps.`);
  }
  if (r.method === 'testing' && !r.measured) lines.push('Skipped the drills; he trusts his tape.');
  const deltas = (Object.entries(r.obs) as [FacetKey, number][])
    .filter(([f]) => ['skill', 'physical', 'mental'].includes(categoryOf(f)) && r.method !== 'testing')
    .map(([f, v]) => [f, v - prior[f].mean] as const).sort((a, b) => b[1] - a[1]);
  const best = deltas[0], worst = deltas[deltas.length - 1];
  const say = (list: readonly string[], f: FacetKey): string => list[Math.floor(rand() * list.length)]!.replace('{f}', inline(FACET_LABELS[f]));
  if (best && best[1] > 4) lines.push(say(SKILL_UP, best[0]));
  if (worst && worst !== best && worst[1] < -4) lines.push(say(SKILL_DOWN, worst[0]));
  if (r.obs.awareness !== undefined && r.method === 'interview') lines.push(r.obs.awareness - prior.awareness.mean > 4 ? 'Sharp at the whiteboard.' : r.obs.awareness - prior.awareness.mean < -4 ? 'Lost at the whiteboard.' : 'Average at the whiteboard.');
  if (r.obs.injuryRisk !== undefined) lines.push(r.obs.injuryRisk < 25 ? 'Doctors: clean bill of health.' : r.obs.injuryRisk < 50 ? 'Doctors: some wear, nothing alarming.' : 'Doctors: red flag on the medicals.');
  for (const f of r.flagsFound) lines.push(`Confirmed: ${FLAGS[f].label.toLowerCase()}.`);
  for (const f of r.rumorsCleared) lines.push(`The ${FLAGS[f].label.toLowerCase()} story doesn't hold up.`);
  if (r.method === 'background' && !r.flagsFound.length && !r.rumorsCleared.length) lines.push('Nothing in his background worries anyone.');
  return lines.join(' ') || 'Nothing that changes the picture.';
}
