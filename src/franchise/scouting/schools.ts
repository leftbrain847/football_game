/**
 * Schools: the franchise's invented schools (`ORIGINS`), each given a competition tier and a region per franchise.
 * The same seed always gives the same map, so a school is the same kind of program every year.
 */
import { REGIONS } from '../../teams/names';
import { deriveSeed } from '../seeds';
import { DEFAULT_SCOUTING_CONFIG, SCHOOL_TIERS, type ScoutingConfig, type SchoolTier } from './config';
import { ORIGINS } from './names';
import { seeded } from './rand';
import type { School } from './types';

/** Every school with its tier (by the tiers' shares) and region (dealt round the regions). Ids `sc01`…. */
export function generateSchools(seed: number, cfg: ScoutingConfig = DEFAULT_SCOUTING_CONFIG, names: readonly string[] = ORIGINS): School[] {
  const rand = seeded(deriveSeed(seed, 'schools'));
  const order = names.map((n, i) => [n, i] as const);
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [order[i], order[j]] = [order[j]!, order[i]!]; }
  const total = SCHOOL_TIERS.reduce((a, t) => a + cfg.tiers[t].share, 0);
  const tiers: SchoolTier[] = [];
  for (const t of SCHOOL_TIERS) for (let k = 0; k < Math.round((cfg.tiers[t].share / total) * names.length); k++) tiers.push(t);
  while (tiers.length < names.length) tiers.push(SCHOOL_TIERS[SCHOOL_TIERS.length - 1]!);
  return order.map(([name, i], n) => ({ id: `sc${String(i + 1).padStart(2, '0')}`, name, region: REGIONS[n % REGIONS.length]!, tier: tiers[n]! }))
    .sort((a, b) => a.id.localeCompare(b.id));
}

export function schoolById(schools: readonly School[], id: string): School {
  const s = schools.find((x) => x.id === id);
  if (!s) throw new Error(`unknown school ${id}`);
  return s;
}
