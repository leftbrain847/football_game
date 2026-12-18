/**
 * What you know about a rookie class in the draft room: the scouting model's knowledge (`knowledgeOf`), never the
 * truth. The franchise has no scouting year yet (docs/scouting-design.md), so every prospect carries what anyone in
 * the league has at the draft: his college stat line (the public signal: skills through his stats, flattered and
 * blurred at weaker schools) and the Proving Grounds (the league's testing event: exact size, near-exact speed and
 * explosiveness). Ratings his position isn't scouted on (a guard's throwing) are unknown and show blank; personality,
 * his development curve and his traits stay hidden until scouted (none is set here, so each shows blank). Everything is seeded from the franchise seed, the draft year and his id, so the same
 * prospect always reads the same.
 *
 * The prospect record built here holds his true ratings only because the scouting model's testing event measures
 * them (`observe`); nothing returned carries them.
 */
import { RATING_KEYS, type Ratings } from '../../../engine/src';
import type { Estimate as KnownRange, Known, KnowledgeProvider } from '../explore/source';
import { PERSONALITY_KEYS } from '../config';
import { DEFAULT_SCOUTING_CONFIG, PHYSICAL_KEYS, type FacetKey, type ScoutingConfig } from '../scouting/config';
import { knowledgeOf, overallEstimate, rangeOf } from '../scouting/estimate';
import type { Position } from '../positions';
import { facetsFor } from '../scouting/facets';
import { observe } from '../scouting/observe';
import { measurablesOf } from '../scouting/prospects';
import { gauss, roundTo, seeded } from '../scouting/rand';
import { generateSchools } from '../scouting/schools';
import type { Knowledge, Prospect, School } from '../scouting/types';
import { deriveSeed } from '../seeds';
import type { FranchiseState, Player, PlayerId } from '../types';
import { draftOf } from './draft';

/** Draft-room knowledge settings. */
export const DRAFT_KNOWN = {
  /** Every prospect in a rookie draft went through the Proving Grounds (false: stats only). */
  testing: true,
  /** Tier of a school the franchise's school list doesn't have. */
  fallbackTier: 'mid' as const,
};

const UNKNOWN: KnownRange = { lo: NaN, hi: NaN };

/** The public record of a pool player as a scouting prospect (his truth only for the testing event to measure). */
export function prospectRecord(seed: number, year: number, p: Player, school: School, cfg: ScoutingConfig = DEFAULT_SCOUTING_CONFIG): Prospect {
  const rand = seeded(deriveSeed(seed, 'draft-public', year, p.id));
  const tier = cfg.tiers[school.tier], publicSignal: Prospect['publicSignal'] = {};
  for (const k of facetsFor(p.position)) {
    if (k === 'potential' || k === 'injuryRisk' || (PERSONALITY_KEYS as readonly string[]).includes(k) || PHYSICAL_KEYS.includes(k as never)) continue;
    publicSignal[k] = roundTo(p.ratings[k as keyof Ratings] + tier.statInflation + gauss(rand, 0, cfg.knowledge.publicSd * tier.statNoise), 1);
  }
  return {
    id: p.id, year, firstName: p.firstName, lastName: p.lastName, position: p.position, formerPosition: null, schoolId: school.id,
    birthYear: p.birthYear, seasons: 4, listed: { heightIn: p.heightIn, weightLb: p.weightLb }, stats: {}, story: [], rumors: [], publicSignal,
    testingInvite: true, allstarInvite: false, skipsDrills: false, withdrawn: false,
    truth: {
      ratings: { ...p.ratings }, potential: p.potential, devCurve: p.devCurve, personality: { ...p.personality }, traits: [...p.traits],
      injuryRisk: 0, flags: [], measurables: measurablesOf(rand, p.ratings, p.heightIn, p.weightLb, cfg), handedness: p.handedness,
    },
  };
}

/** Knowledge as the explorer's ranges: scouted ratings, overall and potential as their shown band, the rest unknown. */
export function knownFromKnowledge(pos: Position, k: Knowledge, cfg: ScoutingConfig = DEFAULT_SCOUTING_CONFIG): Known {
  const ratings: NonNullable<Known['ratings']> = {};
  for (const key of RATING_KEYS) {
    const e = k.facets[key as FacetKey];
    if (!e) { ratings[key] = UNKNOWN; continue; }
    const [lo, hi] = rangeOf(e, cfg);
    ratings[key] = { lo, hi };
  }
  const [plo, phi] = rangeOf(k.facets.potential, cfg), [olo, ohi] = rangeOf(overallEstimate(pos, k, cfg), cfg);
  return { ratings, overall: { lo: olo, hi: ohi }, potential: { lo: Math.max(plo, olo), hi: Math.max(phi, ohi) } };
}

/**
 * The draft room's knowledge provider: for the pool of a rookie draft, what the league knows of each prospect;
 * everyone else (veterans, and the pool of a full draft, who have all played in the league) is known exactly
 * (`null`). Memoised per player. `undefined` when no rookie draft is on.
 */
export function draftKnowledge(state: FranchiseState, cfg: ScoutingConfig = DEFAULT_SCOUTING_CONFIG): KnowledgeProvider | undefined {
  const d = draftOf(state);
  if (!d || d.kind !== 'rookie') return undefined;
  const pool = new Set<PlayerId>(d.pool), schools = generateSchools(state.seed, cfg), byName = new Map(schools.map((s) => [s.name, s] as const));
  const memo = new Map<PlayerId, Known>();
  return (p) => {
    if (!pool.has(p.id)) return null;
    let k = memo.get(p.id);
    if (!k) {
      const school = byName.get(p.origin) ?? { id: 'sc00', name: p.origin, region: schools[0]?.region ?? 'east', tier: DRAFT_KNOWN.fallbackTier };
      const pr = prospectRecord(state.seed, d.year, p, school, cfg);
      const reports = DRAFT_KNOWN.testing ? [observe({ seed: state.seed, year: d.year, week: 0 }, pr, school, null, 'testing', cfg)] : [];
      k = knownFromKnowledge(p.position, knowledgeOf(pr, reports, school, cfg), cfg);
      memo.set(p.id, k);
    }
    return k;
  };
}
