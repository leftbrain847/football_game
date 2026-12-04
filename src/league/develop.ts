/**
 * A year of a player's life: he grows toward his potential, holds at his peak, then declines (legs first). Pure and
 * seeded: `deriveSeed(seed, 'develop', year, id)` drives every draw, so a player's arc never depends on anyone else's.
 */
import { RATING_KEYS, type Ratings } from '../../engine/src';
import { seeded } from '../teams';
import { DEFAULT_FRANCHISE_CONFIG, DEV_CURVES, type FranchiseConfig } from '../franchise/config';
import { gauss } from '../franchise/generate';
import { DEFAULT_GEN } from '../franchise/genconfig';
import { ageOf, careerAges } from '../franchise/player';
import { POSITION_SPECS } from '../franchise/positions';
import { overallOf } from '../franchise/ratings';
import { deriveSeed } from '../franchise/seeds';
import type { Player } from '../franchise/types';
import { DEFAULT_LEAGUE_SIM_CONFIG, type AgingConfig } from './config';

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

/**
 * Positions that grow for longer grow slower each year, so every position reaches about the same peak: the curve's
 * standard window (rookie age to peak) over this position's, clamped to `growth.window`. A QB grows for twice as many
 * years as a receiver, at about half the pace.
 */
export function windowScale(p: Pick<Player, 'devCurve' | 'position'>, cfg: AgingConfig, fcfg: FranchiseConfig = DEFAULT_FRANCHISE_CONFIG): number {
  const standard = DEV_CURVES[p.devCurve].peakAge - fcfg.ages.rookie, mine = careerAges(p).peakAge - fcfg.ages.rookie;
  if (mine <= 0) return cfg.growth.window.max;
  return clamp(standard / mine, cfg.growth.window.min, cfg.growth.window.max);
}

/** How far his overall should move this year (before the potential cap), from where he is on his curve. */
export function overallChange(p: Player, year: number, rand: () => number, cfg: AgingConfig): number {
  const age = ageOf(p, year), { peakAge, declineAge } = careerAges(p), curve = DEV_CURVES[p.devCurve];
  if (age < peakAge) {
    const share = cfg.growth.base + cfg.growth.workEthic * (p.personality.workEthic / 100);
    return curve.growthPerYear * share * windowScale(p, cfg) + gauss(rand) * cfg.growth.sd;
  }
  if (age < declineAge) return gauss(rand) * cfg.peakSd;
  const past = age - declineAge;
  return -(curve.declinePerYear * (cfg.decline.base + cfg.decline.perYear * past)) + gauss(rand) * cfg.decline.sd;
}

/**
 * The player one season on (`year` is the season he is entering): ratings moved, a year more experience, weight
 * drifted. Growth stops at his potential; ratings stay within 0 and the generator's cap.
 */
/** `ratingCap`: the top a rating may grow to (the sandbox raises it); `ratingFloor` the bottom (the sandbox lowers it). */
export function developPlayer(p: Player, year: number, seed: number, cfg: AgingConfig = DEFAULT_LEAGUE_SIM_CONFIG.aging, fcfg: FranchiseConfig = DEFAULT_FRANCHISE_CONFIG, ratingCap: number = DEFAULT_GEN.ratingCap, ratingFloor = 0): Player {
  const rand = seeded(deriveSeed(seed, 'develop', year, p.id));
  const before = overallOf(p.position, p.ratings);
  let delta = overallChange(p, year, rand, cfg);
  if (delta > 0) delta = Math.min(delta, Math.max(0, p.potential - before));
  const weights = POSITION_SPECS[p.position].overall as Partial<Record<keyof Ratings, number>>;
  const physical = new Set<string>(cfg.physical.keys);
  const ratings = { ...p.ratings };
  for (const k of RATING_KEYS) {
    const inOverall = (weights[k] ?? 0) > 0;
    let d = delta * (inOverall ? 1 : cfg.offOverallShare);
    if (physical.has(k)) d *= delta > 0 ? cfg.physical.growthShare : cfg.physical.extra;
    ratings[k] = Math.round(clamp(p.ratings[k] + d + (rand() - 0.5), ratingFloor, ratingCap));
  }
  const { peakAge } = careerAges(p), w = cfg.weight;
  const up = ageOf(p, year) >= peakAge ? w.upAfterPeak : 0.5;
  const dw = Math.round((rand() < up ? 1 : -1) * rand() * w.perYearMax);
  const weightLb = clamp(p.weightLb + dw, fcfg.weightLb.min, fcfg.weightLb.max);
  return { ...p, ratings, weightLb, experience: p.experience + 1 };
}
