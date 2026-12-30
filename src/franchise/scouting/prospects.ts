/**
 * Draft classes: every prospect's hidden truth, what the public sees (listed size, stats, background story,
 * rumours), and who gets invited where. Seeded per class (`deriveSeed(seed, 'class', year, i)` per prospect), so a
 * class never depends on anything drawn before it.
 */
import type { Ratings } from '../../../engine/src';
import { DEFAULT_FRANCHISE_CONFIG, DEV_CURVE_IDS, PERSONALITY_KEYS, type DevCurveId, type FranchiseConfig, type PersonalityKey, type TraitId } from '../config';
import { DEFAULT_GEN } from '../genconfig';
import { POSITIONS, POSITION_SPECS, RATING_FLOOR, type Position } from '../positions';
import { baselineOf, DRAWN_RATING_KEYS, jumpingOf, overallOf } from '../ratings';
import { deriveSeed } from '../seeds';
import { DEFAULT_SCOUTING_CONFIG, FLAG_IDS, GROUP_OF, PHYSICAL_KEYS, type FacetKey, type FlagId, type ScoutingConfig, type StoryKind } from './config';
import { facetsFor, prospectValue } from './facets';
import { FIRST_NAMES, INJURIES, LAST_NAMES, SPORTS_TWO } from './names';
import { chance, clamp, gauss, normal, roundTo, seeded, type Rand } from './rand';
import { productionOf, statLine } from './stats';
import type { Measurables, Prospect, ProspectTruth, School, StoryEvent } from './types';

const pick = <T>(rand: Rand, list: readonly T[]): T => list[Math.floor(rand() * list.length)]!;
function weighted<T>(rand: Rand, list: readonly (readonly [T, number])[]): T {
  const total = list.reduce((a, [, w]) => a + w, 0);
  let r = rand() * total;
  for (const [v, w] of list) { r -= w; if (r < 0) return v; }
  return list[list.length - 1]![0];
}

/** Where a player who switched positions came from. */
export const POSITION_SWITCHES: Record<Position, readonly Position[]> = {
  QB: ['WR'], RB: ['WR', 'LB'], WR: ['RB', 'CB', 'QB'], TE: ['WR', 'DE'], OT: ['TE', 'DE'], OG: ['DT', 'OT'], C: ['OG'],
  DE: ['LB', 'TE', 'DT'], DT: ['DE', 'OG'], LB: ['S', 'DE'], CB: ['WR', 'S'], S: ['CB', 'LB'], K: ['P'], P: ['K'],
};

/** Games in a college season (stat lines scale with games played). */
export const SEASON_GAMES = 12;

/** Exact testing numbers from his true ratings and body. */
export function measurablesOf(rand: Rand, r: Ratings, heightIn: number, weightLb: number, cfg: ScoutingConfig = DEFAULT_SCOUTING_CONFIG): Measurables {
  const m = cfg.measure;
  return {
    heightIn, weightLb,
    forty: roundTo(clamp(m.fortyBase + (100 - r.speed) * m.fortyPerPoint + gauss(rand, 0, m.fortySd), 4.2, 6), 2),
    shuttle: roundTo(clamp(m.shuttleBase + (100 - r.agility) * m.shuttlePerPoint + gauss(rand, 0, m.shuttleSd), 3.7, 5.5), 2),
    vertical: roundTo(clamp(m.verticalBase + r.acceleration * m.verticalPerPoint + gauss(rand, 0, m.verticalSd), 18, 46), 1),
    broad: Math.round(clamp(m.broadBase + r.acceleration * m.broadPerPoint + gauss(rand, 0, m.broadSd), 80, 140)),
    bench: Math.max(0, Math.round((r.strength - m.benchFloor) * m.benchPerPoint + gauss(rand, 0, m.benchSd))),
  };
}

const classWord = (seasons: number): string => (seasons <= 3 ? 'junior' : seasons === 4 ? 'senior' : 'fifth-year senior');

/** One prospect. `talentShift` is his school tier's. */
function makeProspect(seed: number, year: number, i: number, position: Position, schools: readonly School[], cfg: ScoutingConfig, fcfg: FranchiseConfig): Prospect {
  const rand = seeded(deriveSeed(seed, 'class', year, i)), C = cfg.class;
  const tier = weighted(rand, (Object.keys(cfg.tiers) as (keyof typeof cfg.tiers)[]).map((t) => [t, cfg.tiers[t].prospectWeight] as const));
  const inTier = schools.filter((s) => s.tier === tier);
  const school = pick(rand, inTier.length ? inTier : schools);
  const age = weighted(rand, C.ages), seasons = clamp(age - 18, 3, 5);
  const spec = POSITION_SPECS[position];

  // Body.
  const hz = normal(rand), wz = 0.6 * hz + 0.8 * normal(rand);
  const heightIn = Math.round(clamp(spec.heightIn.mean + spec.heightIn.sd * hz, fcfg.heightIn.min, fcfg.heightIn.max));
  const weightLb = Math.round(clamp(spec.weightLb.mean + spec.weightLb.sd * wz, fcfg.weightLb.min, fcfg.weightLb.max));

  // Talent: a pyramid with a long good tail.
  let talent = gauss(rand, C.talentMean + cfg.tiers[tier].talentShift, C.talentSd);
  if (chance(rand, C.eliteChance)) talent += Math.abs(normal(rand)) * C.eliteSd;

  const story: StoryEvent[] = [];
  const kinds = (Object.keys(C.storyChance) as StoryKind[]).filter((k) => chance(rand, C.storyChance[k]));
  const has = (k: StoryKind): boolean => kinds.includes(k);
  let growthBonus = 0;
  if (has('two_sport') || has('late_start')) { growthBonus += 4; talent -= 2; }

  const ratings = {} as Ratings;
  for (const k of DRAWN_RATING_KEYS) {
    const listed = spec.baseline[k] !== undefined;
    let v = listed ? baselineOf(position, k) + talent + gauss(rand, 0, C.keySd) : RATING_FLOOR + gauss(rand, 0, C.keySd);
    if (k === 'strength') v += 3 * wz;
    if (k === 'speed' || k === 'agility') v -= 1.5 * wz;
    if (has('two_sport') && PHYSICAL_KEYS.includes(k)) v += 3;
    ratings[k] = Math.round(clamp(v, 1, 99));
  }
  // Jumping is worked out from the rest of him, not drawn (src/franchise/ratings.ts `JUMPING`).
  ratings.jumping = jumpingOf(position, ratings, { heightIn, weightLb }, 99, 1);
  const overall = overallOf(position, ratings);
  const growth = Math.max(0, gauss(rand, C.growthBase + C.growthPerYoungerYear * (C.growthPivotAge - age) + growthBonus, C.growthSd));
  const potential = Math.round(clamp(overall + growth, overall, 99));
  const devCurve: DevCurveId = weighted(rand, DEV_CURVE_IDS.map((d) => [d, DEFAULT_GEN.devCurves[d]] as const));

  const personality = {} as Record<PersonalityKey, number>;
  for (const k of PERSONALITY_KEYS) personality[k] = Math.round(clamp(gauss(rand, 50, 18), 1, 99));
  if (has('walk_on')) personality.workEthic = Math.min(99, personality.workEthic + 20);
  if (has('captain')) personality.leadership = Math.min(99, personality.leadership + 22);
  if (has('legacy')) personality.workEthic = Math.min(99, personality.workEthic + 8);

  let injuryRisk = Math.round(clamp(gauss(rand, C.injuryMean, C.injurySd), 1, 99));
  if (has('injury_history')) injuryRisk = Math.min(99, injuryRisk + 18);

  // Character flags (likelier with poor work ethic) and the rumours around them.
  const flags: FlagId[] = [];
  if (chance(rand, C.flagChance * (1.5 - personality.workEthic / 100))) {
    flags.push(pick(rand, FLAG_IDS));
    if (chance(rand, 0.25)) { const f = pick(rand, FLAG_IDS); if (!flags.includes(f)) flags.push(f); }
    personality.workEthic = Math.max(1, personality.workEthic - 12);
    personality.composure = Math.max(1, personality.composure - 6);
  }
  const rumors: FlagId[] = flags.filter(() => chance(rand, C.rumorChance));
  for (const f of FLAG_IDS) if (!flags.includes(f) && chance(rand, C.falseRumorChance / FLAG_IDS.length)) rumors.push(f);

  const traits: TraitId[] = [];
  if (injuryRisk >= 65 && chance(rand, 0.6)) traits.push('brittle');
  if (injuryRisk <= 15 && chance(rand, 0.6)) traits.push('iron_man');
  if (ratings.awareness >= baselineOf(position, 'awareness') + 2 && personality.workEthic >= 65) traits.push('film_room');
  if (personality.composure >= 80) traits.push('big_stage');
  if (personality.leadership >= 85 && personality.workEthic >= 60) traits.push('quiet_pro');

  const truth: ProspectTruth = {
    ratings, potential, devCurve, personality, traits, injuryRisk, flags,
    measurables: measurablesOf(rand, ratings, heightIn, weightLb, cfg),
    handedness: chance(rand, position === 'QB' ? 0.1 : 0.12) ? 'L' : 'R',
  };

  // The public's look: skills through the stats, flattered at weak schools.
  const t = cfg.tiers[tier], publicSignal: Partial<Record<FacetKey, number>> = {};
  const breakout = has('breakout') ? 4 : 0;
  for (const k of facetsFor(position)) {
    if (k === 'potential' || (PERSONALITY_KEYS as readonly string[]).includes(k) || k === 'injuryRisk' || PHYSICAL_KEYS.includes(k as never)) continue;
    publicSignal[k] = roundTo(ratings[k as keyof Ratings] + t.statInflation + breakout + gauss(rand, 0, cfg.knowledge.publicSd * t.statNoise), 1);
  }
  const injuredGames = has('injury_history') && chance(rand, 0.5) ? 2 + Math.floor(rand() * 6) : 0;
  const stats = statLine(position, productionOf(position, publicSignal, ratings, C.talentMean), SEASON_GAMES - injuredGames, SEASON_GAMES);

  const firstName = pick(rand, FIRST_NAMES), lastName = pick(rand, LAST_NAMES);
  let formerPosition: Position | null = null;
  for (const k of kinds) {
    const text = storyLine(k, { rand, schools, school, position, seasons, injuredGames, set: (p) => { formerPosition = p; } });
    if (text) story.push({ kind: k, text, week: 0 });
  }

  return {
    id: `d${year}_${String(i + 1).padStart(3, '0')}`, year, firstName, lastName, position, formerPosition, schoolId: school.id,
    birthYear: year - age, seasons,
    listed: { heightIn: Math.round(heightIn + Math.max(0, gauss(rand, C.listedHeightBoost, 0.5))), weightLb: Math.round(weightLb + gauss(rand, C.listedWeightBoost, 5)) },
    stats, story, rumors, publicSignal, testingInvite: false, allstarInvite: false, skipsDrills: false, withdrawn: false, truth,
  };
}

interface StoryCtx { rand: Rand; schools: readonly School[]; school: School; position: Position; seasons: number; injuredGames: number; set: (p: Position) => void }

/** One background line. Plain text; screens put it in as text. */
function storyLine(k: StoryKind, c: StoryCtx): string {
  const { rand } = c;
  switch (k) {
    case 'transfer': {
      const from = pick(rand, c.schools.filter((s) => s.id !== c.school.id));
      return `Transferred in from ${from.name} after ${c.seasons > 3 ? 'two seasons' : 'one season'}.`;
    }
    case 'position_change': {
      const from = pick(rand, POSITION_SWITCHES[c.position]);
      c.set(from);
      return `Played ${POSITION_SPECS[from].label.toLowerCase()} until last year; still learning the new spot.`;
    }
    case 'walk_on': return 'Walked on without a scholarship and earned one as a starter.';
    case 'two_sport': return `Also lettered in ${pick(rand, SPORTS_TWO)}; football has had half his time.`;
    case 'injury_history': return c.injuredGames > 0 ? `Missed ${c.injuredGames} games last season with a ${pick(rand, INJURIES)}.` : `Had surgery on a ${pick(rand, INJURIES)} as a freshman.`;
    case 'breakout': return 'Came from nowhere last season: more production than his first years combined.';
    case 'captain': return `Voted team captain as a ${classWord(c.seasons - 1)} and again this year.`;
    case 'late_start': return 'Did not play organized football until his last two years of high school.';
    case 'legacy': return `His older brother played ${POSITION_SPECS[c.position].label.toLowerCase()} at ${pick(rand, c.schools).name}.`;
  }
}

/** Positions of a class of `size`: each position's share of the mix by largest remainder, then shuffled. */
export function classPositions(rand: Rand, size: number, mix: Record<Position, number>): Position[] {
  const total = POSITIONS.reduce((a, p) => a + mix[p], 0);
  const exact = POSITIONS.map((p) => [p, (mix[p] / total) * size] as const);
  const counts = new Map(exact.map(([p, x]) => [p, Math.floor(x)] as const));
  let left = size - [...counts.values()].reduce((a, b) => a + b, 0);
  for (const [p] of [...exact].sort((a, b) => (b[1] % 1) - (a[1] % 1))) { if (left <= 0) break; counts.set(p, counts.get(p)! + 1); left--; }
  const out: Position[] = [];
  for (const p of POSITIONS) for (let i = 0; i < counts.get(p)!; i++) out.push(p);
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [out[i], out[j]] = [out[j]!, out[i]!]; }
  return out;
}

/** A whole draft class, with testing and all-star invitations decided from what the league can see. */
export function generateClass(seed: number, year: number, schools: readonly School[], cfg: ScoutingConfig = DEFAULT_SCOUTING_CONFIG, fcfg: FranchiseConfig = DEFAULT_FRANCHISE_CONFIG): Prospect[] {
  const positions = classPositions(seeded(deriveSeed(seed, 'class_positions', year)), cfg.class.size, cfg.class.positionMix);
  const out: Prospect[] = [];
  for (let i = 0; i < cfg.class.size; i++) out.push(makeProspect(seed, year, i, positions[i]!, schools, cfg, fcfg));
  // Invitations go by a rough read of value: truth seen through the public's noise.
  const rand = seeded(deriveSeed(seed, 'invites', year));
  const read = new Map(out.map((p) => [p.id, trueValue(p) + gauss(rand, 0, 4)] as const));
  const ranked = [...out].sort((a, b) => read.get(b.id)! - read.get(a.id)!);
  ranked.slice(0, cfg.class.testingInvites).forEach((p, r) => { p.testingInvite = true; p.skipsDrills = r < 50 && chance(rand, cfg.class.skipDrillsChance); });
  ranked.filter((p) => p.seasons >= 4).slice(0, cfg.class.allstarInvites).forEach((p) => { p.allstarInvite = true; });
  return out;
}

/** His true overall, potential and value (the game's eyes only). */
export const trueOverall = (p: Prospect): number => overallOf(p.position, p.truth.ratings);
export const ageAtDraft = (p: Prospect): number => p.year - p.birthYear;
export const trueValue = (p: Prospect, cfg: ScoutingConfig = DEFAULT_SCOUTING_CONFIG): number =>
  prospectValue({ overall: trueOverall(p), potential: p.truth.potential, position: p.position, age: ageAtDraft(p) }, cfg.value);

export const prospectGroup = (p: Prospect) => GROUP_OF[p.position];
export const prospectName = (p: Pick<Prospect, 'firstName' | 'lastName'>): string => `${p.firstName} ${p.lastName}`;
