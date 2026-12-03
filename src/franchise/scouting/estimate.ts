/**
 * The knowledge model. Per facet, a mean and an sd: a prior (the typical prospect at his position), then the public
 * signal (his stats, trusted less at weak schools), then every report, each folded in by precision (a Kalman step).
 * Only information you have sets the weights (method, the scout's listed skill, school tier), never the truth or a
 * scout's hidden accuracy, so a confident bad scout can lead you astray.
 */
import { PERSONALITY_KEYS } from '../config';
import { POSITION_SPECS, type Position } from '../positions';
import { baselineOf } from '../ratings';
import { DEFAULT_SCOUTING_CONFIG, PHYSICAL_KEYS, categoryOf, type FacetKey, type ScoutingConfig } from './config';
import { facetsFor, prospectValue } from './facets';
import { clamp } from './rand';
import type { Estimate, Knowledge, Measurables, Prospect, Report, School } from './types';
import type { RatingKey } from '../../../engine/src';

/** One precision-weighted update. */
export function fold(e: Estimate, obs: number, sd: number): Estimate {
  if (!(sd > 0)) return e;
  const p0 = 1 / (e.sd * e.sd), p1 = 1 / (sd * sd);
  return { mean: (e.mean * p0 + obs * p1) / (p0 + p1), sd: 1 / Math.sqrt(p0 + p1) };
}

/** Potential prior: the position's average prospect plus typical growth. */
function potentialPrior(pos: Position, cfg: ScoutingConfig): number {
  let s = 0, w = 0;
  for (const [k, wk] of Object.entries(POSITION_SPECS[pos].overall) as [RatingKey, number][]) { s += baselineOf(pos, k) * wk; w += wk; }
  return s / w + cfg.class.talentMean + cfg.class.growthBase;
}

/** What anyone knows before looking: the typical prospect at his position. */
export function priorOf(pos: Position, cfg: ScoutingConfig = DEFAULT_SCOUTING_CONFIG): Record<FacetKey, Estimate> {
  const K = cfg.knowledge, out = {} as Record<FacetKey, Estimate>;
  for (const f of facetsFor(pos)) {
    if (f === 'potential') out[f] = { mean: potentialPrior(pos, cfg), sd: K.potentialPriorSd };
    else if (f === 'injuryRisk') out[f] = { mean: cfg.class.injuryMean, sd: K.injuryPriorSd };
    else if ((PERSONALITY_KEYS as readonly string[]).includes(f)) out[f] = { mean: K.characterMean, sd: K.characterPriorSd };
    else out[f] = { mean: baselineOf(pos, f as RatingKey) + cfg.class.talentMean, sd: K.priorSd };
  }
  return out;
}

/** Physical facets read straight off exact measurables (the inverse of `measurablesOf`, without its noise). */
export function physicalFromMeasured(m: Measurables, cfg: ScoutingConfig = DEFAULT_SCOUTING_CONFIG): Partial<Record<RatingKey, number>> {
  const c = cfg.measure;
  return {
    speed: 100 - (m.forty - c.fortyBase) / c.fortyPerPoint,
    agility: 100 - (m.shuttle - c.shuttleBase) / c.shuttlePerPoint,
    acceleration: ((m.vertical - c.verticalBase) / c.verticalPerPoint + (m.broad - c.broadBase) / c.broadPerPoint) / 2,
    strength: m.bench / c.benchPerPoint + c.benchFloor,
  };
}

/** How far a physical facet read off exact numbers can be from the truth (one sd): the drill's own noise. */
export function measuredSd(f: RatingKey, cfg: ScoutingConfig = DEFAULT_SCOUTING_CONFIG): number {
  const c = cfg.measure;
  if (f === 'speed') return c.fortySd / c.fortyPerPoint;
  if (f === 'agility') return c.shuttleSd / c.shuttlePerPoint;
  if (f === 'strength') return Math.sqrt(c.benchSd * c.benchSd + 0.1) / c.benchPerPoint;
  const v = c.verticalSd / c.verticalPerPoint, b = c.broadSd / c.broadPerPoint;
  return Math.sqrt(v * v + b * b) / 2;
}

/**
 * Everything you know about a prospect, from the public record and the reports you hold on him.
 *
 * Ratings share a cause, his talent level, so the model is two-level: every rating's evidence also tells you about
 * his talent (`truth = position baseline + talent + own spread`); the talent estimate then sets each rating's prior,
 * and the rating's own evidence is folded on top. Potential starts from the estimated overall plus the growth
 * expected at his age. Known school-tier stat inflation is taken off the public signal; its noise is not.
 */
export function knowledgeOf(p: Prospect, reports: readonly Report[], school: School, cfg: ScoutingConfig = DEFAULT_SCOUTING_CONFIG): Knowledge {
  const C = cfg.class, K = cfg.knowledge, tier = cfg.tiers[school.tier];
  const prior = priorOf(p.position, cfg);
  const evidence = new Map<FacetKey, [number, number][]>();
  const add = (f: FacetKey, v: number, sd: number): void => { if (prior[f] && sd > 0) { if (!evidence.has(f)) evidence.set(f, []); evidence.get(f)!.push([v, sd]); } };
  const publicSd = K.publicSd * tier.statNoise;
  for (const [f, v] of Object.entries(p.publicSignal) as [FacetKey, number][]) add(f, v - tier.statInflation, publicSd);

  let measured: Measurables | null = null;
  const flagsKnown = new Set<Prospect['rumors'][number]>(), cleared = new Set<Prospect['rumors'][number]>();
  const looks: Knowledge['looks'] = {};
  for (const r of reports) {
    if (r.prospectId !== p.id) continue;
    looks[r.method] = (looks[r.method] ?? 0) + 1;
    for (const [f, v] of Object.entries(r.obs) as [FacetKey, number][]) { const sd = r.sd[f]; if (sd !== undefined) add(f, v, sd); }
    if (r.measured) measured = r.measured;
    for (const f of r.flagsFound) flagsKnown.add(f);
    for (const f of r.rumorsCleared) cleared.add(f);
  }
  const pooled = (f: FacetKey): Estimate | null => {
    const list = evidence.get(f);
    if (!list?.length) return null;
    let pr = 0, m = 0;
    for (const [v, sd] of list) { pr += 1 / (sd * sd); m += v / (sd * sd); }
    return { mean: m / pr, sd: 1 / Math.sqrt(pr) };
  };

  // Level 1: his talent, from every listed rating's evidence.
  const spec = POSITION_SPECS[p.position];
  const talentSpread = Math.sqrt(C.talentSd * C.talentSd + C.eliteChance * C.eliteSd * C.eliteSd);
  let talent: Estimate = { mean: C.talentMean + tier.talentShift, sd: talentSpread };
  const ratingFacets = (Object.keys(prior) as FacetKey[]).filter((f) => ['physical', 'skill', 'mental'].includes(categoryOf(f)));
  for (const f of ratingFacets) {
    if (spec.baseline[f as RatingKey] === undefined) continue;
    const e = pooled(f);
    if (e) talent = fold(talent, e.mean - baselineOf(p.position, f as RatingKey), Math.sqrt(C.keySd * C.keySd + e.sd * e.sd));
  }
  // Level 2: each facet from its prior (talent-shifted for ratings) and its own evidence.
  const facets = {} as Record<FacetKey, Estimate>;
  for (const f of Object.keys(prior) as FacetKey[]) {
    let e = prior[f];
    if (ratingFacets.includes(f) && spec.baseline[f as RatingKey] !== undefined) {
      e = { mean: baselineOf(p.position, f as RatingKey) + talent.mean, sd: Math.sqrt(C.keySd * C.keySd + talent.sd * talent.sd) };
    }
    if (f === 'potential') continue;
    for (const [v, sd] of evidence.get(f) ?? []) e = fold(e, v, sd);
    facets[f] = e;
  }
  // The ceiling: estimated overall plus the growth expected at his age, then what scouts saw.
  const age = p.year - p.birthYear;
  const ovr = overallEstimate(p.position, { facets } as Knowledge, cfg);
  const growth = C.growthBase + C.growthPerYoungerYear * (C.growthPivotAge - age);
  let pot: Estimate = { mean: ovr.mean + growth, sd: Math.sqrt(C.growthSd * C.growthSd + ovr.sd * ovr.sd) };
  for (const [v, sd] of evidence.get('potential') ?? []) pot = fold(pot, v, sd);
  facets.potential = { mean: Math.max(pot.mean, ovr.mean), sd: pot.sd };

  for (const f of Object.keys(facets) as FacetKey[]) facets[f] = { mean: clamp(facets[f].mean, 0, 99), sd: facets[f].sd };
  return {
    facets, measured, flagsKnown: [...flagsKnown], rumorsCleared: [...cleared],
    rumorsOpen: p.rumors.filter((f) => !flagsKnown.has(f) && !cleared.has(f)), looks,
  };
}

/** The band shown on screen: mean ± z·sd, clamped to the scale and rounded. */
export function rangeOf(e: Estimate, cfg: ScoutingConfig = DEFAULT_SCOUTING_CONFIG): [number, number] {
  const z = cfg.knowledge.bandZ;
  return [Math.round(clamp(e.mean - z * e.sd, 0, 99)), Math.round(clamp(e.mean + z * e.sd, 0, 99))];
}

/**
 * His overall as you know it: the weighted mean of facet estimates. Facet errors share a cause (how good he really
 * is), so the sd mixes the independent case and the fully correlated one by `facetCorrelation`.
 */
export function overallEstimate(pos: Position, k: Knowledge, cfg: ScoutingConfig = DEFAULT_SCOUTING_CONFIG): Estimate {
  let s = 0, v = 0, lin = 0, w = 0;
  for (const [key, wk] of Object.entries(POSITION_SPECS[pos].overall) as [RatingKey, number][]) {
    const e = k.facets[key];
    if (!e) continue;
    s += e.mean * wk; v += e.sd * e.sd * wk * wk; lin += e.sd * wk; w += wk;
  }
  if (w <= 0) return { mean: 0, sd: 0 };
  const rho = cfg.knowledge.facetCorrelation, ind = v / (w * w), cor = (lin / w) * (lin / w);
  return { mean: s / w, sd: Math.sqrt((1 - rho) * ind + rho * cor) };
}

/** His draft value as you know it, with an sd (overall and ceiling treated as independent). */
export function valueEstimate(p: Prospect, k: Knowledge, cfg: ScoutingConfig = DEFAULT_SCOUTING_CONFIG): Estimate {
  const o = overallEstimate(p.position, k, cfg), pot = k.facets.potential, V = cfg.value;
  const mean = prospectValue({ overall: o.mean, potential: pot.mean, position: p.position, age: p.year - p.birthYear }, V);
  const a = V.now * o.sd, b = V.ceiling * pot.sd;
  return { mean, sd: Math.sqrt(a * a + b * b) };
}

/** Facets in the order screens list them: physical, his position's skills, IQ, ceiling, character, medical. */
export function displayFacets(pos: Position): FacetKey[] {
  const order = ['physical', 'skill', 'mental', 'ceiling', 'character', 'medical'];
  return facetsFor(pos).sort((a, b) => order.indexOf(categoryOf(a)) - order.indexOf(categoryOf(b)) || (PHYSICAL_KEYS.indexOf(a as RatingKey) - PHYSICAL_KEYS.indexOf(b as RatingKey)));
}
