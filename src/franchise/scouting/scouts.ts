/**
 * Scouts: staff with listed skills (true, on their résumé) and hidden accuracy and biases (learned only through
 * report cards). Salary follows the listed skills, not the hidden accuracy, so bargains and busts exist on staff too.
 */
import { REGIONS, type Region } from '../../teams/names';
import { deriveSeed } from '../seeds';
import { BIAS_IDS, DEFAULT_SCOUTING_CONFIG, POSITION_GROUPS, type BiasFeature, type BiasId, type Category, type PositionGroup, type ScoutingConfig, BIASES } from './config';
import { FIRST_NAMES, LAST_NAMES } from './names';
import { clamp, roundTo, seeded, type Rand } from './rand';
import { POSITION_SPECS } from '../positions';
import type { Prospect, School, Scout, ScoutBias } from './types';

const pick = <T>(rand: Rand, list: readonly T[]): T => list[Math.floor(rand() * list.length)]!;
const between = (rand: Rand, [lo, hi]: readonly [number, number]): number => lo + Math.floor(rand() * (hi - lo + 1));

/** One scout from a seed. */
export function makeScout(seed: number, cfg: ScoutingConfig = DEFAULT_SCOUTING_CONFIG): Scout {
  const rand = seeded(seed), S = cfg.scouts;
  const homeRegion = pick(rand, REGIONS);
  const regionSkill = {} as Record<Region, number>;
  for (const r of REGIONS) regionSkill[r] = between(rand, r === homeRegion ? S.homeSkill : S.awaySkill);
  const strong = new Set<PositionGroup>();
  while (strong.size < S.strongGroups) strong.add(pick(rand, POSITION_GROUPS));
  const groupSkill = {} as Record<PositionGroup, number>;
  for (const g of POSITION_GROUPS) groupSkill[g] = between(rand, strong.has(g) ? S.strongGroupSkill : S.otherGroupSkill);

  const accuracy = roundTo(S.accuracyMin + rand() * (S.accuracyMax - S.accuracyMin), 2);
  let r = rand(), count = 0;
  for (const [i, p] of S.biasCounts.entries()) { if (r < p) { count = i; break; } r -= p; }
  const biases: ScoutBias[] = [], kinds = new Set<BiasId>();
  while (kinds.size < count) kinds.add(pick(rand, BIAS_IDS));
  for (const kind of kinds) biases.push({ kind, strength: roundTo(S.biasMin + rand() * (S.biasMax - S.biasMin), 2) });

  const skills = [...Object.values(regionSkill), ...Object.values(groupSkill)];
  const meanSkill = skills.reduce((a, b) => a + b, 0) / skills.length;
  const salary = Math.max(1, Math.round(S.salaryBase + S.salaryPerSkill * (meanSkill - 1) + (rand() * 2 - 1) * S.salaryJitter));
  return {
    id: `s${seed.toString(36)}`, firstName: pick(rand, FIRST_NAMES), lastName: pick(rand, LAST_NAMES), homeRegion, regionSkill, groupSkill,
    salary, experience: 1 + Math.floor(rand() * 25), hidden: { accuracy, biases },
  };
}

/** `n` scouts for a purpose (`label`: 'staff', 'pool', a year…), seeded from the franchise seed. */
export function generateScouts(seed: number, label: string | number, n: number, cfg: ScoutingConfig = DEFAULT_SCOUTING_CONFIG): Scout[] {
  return Array.from({ length: n }, (_, i) => makeScout(deriveSeed(seed, 'scout', label, i), cfg));
}

/** The value of a bias feature for a prospect. */
export function featureOf(f: BiasFeature, p: Prospect, school: School): number {
  const spec = POSITION_SPECS[p.position];
  switch (f) {
    case 'size': return ((p.truth.measurables.heightIn - spec.heightIn.mean) / spec.heightIn.sd + (p.truth.measurables.weightLb - spec.weightLb.mean) / spec.weightLb.sd) / 2;
    case 'speed': return (p.truth.ratings.speed - (spec.baseline.speed ?? 50)) / 10;
    case 'production': {
      const vals = Object.entries(p.publicSignal).map(([k, v]) => v - (p.truth.ratings[k as keyof typeof p.truth.ratings] ?? v));
      return clamp(vals.reduce((a, b) => a + b, 0) / Math.max(1, vals.length) / 5, -2, 3);
    }
    case 'smallSchool': return school.tier === 'small' || school.tier === 'lower' ? 1 : 0;
    case 'bigSchool': return school.tier === 'power' ? 1 : 0;
    case 'always': return 1;
  }
}

/** Points a scout's biases add to his observation of a category for this prospect. */
export function biasFor(scout: Scout, cat: Category, p: Prospect, school: School): number {
  let out = 0;
  for (const b of scout.hidden.biases) {
    const spec = BIASES[b.kind];
    if ((spec.categories as readonly Category[]).includes(cat)) out += spec.points * b.strength * featureOf(spec.feature, p, school);
  }
  return out;
}

export const scoutName = (s: Pick<Scout, 'firstName' | 'lastName'>): string => `${s.firstName} ${s.lastName}`;
