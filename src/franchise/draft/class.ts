/**
 * Rookie draft classes: prospects from the same generator as the league (generatePlayerCore), so a rookie's body,
 * ratings, potential and personality follow the same rules as every veteran's. Each prospect has his own seed
 * (`deriveSeed(seed, 'draft-class', year, i)`), so a class never depends on anything drawn before it.
 *
 * The parked scouting work (branch `claude/eager-wozniak-8nmbg9-scout-gen`) adds hidden truth and public estimates on
 * top of a class; this generator is the truth it would hide.
 */
import { seeded, type Rand } from '../../teams';
import { DEFAULT_FRANCHISE_CONFIG, type FranchiseConfig } from '../config';
import { generateName, generatePlayerCore, pickJersey } from '../generate';
import { DEFAULT_GEN, TIERS, type GenConfig, type Tier } from '../genconfig';
import { DEFAULT_OUTLIER_CONFIG, maybeOutlier } from '../outliers';
import { POSITIONS, type Position } from '../positions';
import { fullName } from '../player';
import { deriveSeed, playerIdOf } from '../seeds';
import type { FranchiseState, PlayerId } from '../types';
import { DEFAULT_DRAFT_CONFIG, type DraftConfig } from './config';

/** Positions of a class of `size`: each position's share of `mix` by largest remainder, then shuffled. */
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

function tierOf(rand: Rand, odds: Record<Tier, number>): Tier {
  const total = TIERS.reduce((a, t) => a + odds[t], 0);
  let r = rand() * total;
  for (const t of TIERS) { r -= odds[t]; if (r < 0) return t; }
  return TIERS[TIERS.length - 1]!;
}

/**
 * Add a class of `size` prospects to the franchise as free agents (on no roster). Positions follow the roster plan
 * (`gen.plan`, active plus practice squad), so a class has about as many tackles per team as a roster does.
 * `seasonYear` is the season they'll play their first year in (ages count from it).
 */
export function addDraftClass(state: FranchiseState, size: number, year: number, seasonYear: number, cfg: DraftConfig = DEFAULT_DRAFT_CONFIG, gen: GenConfig = DEFAULT_GEN, fcfg: FranchiseConfig = DEFAULT_FRANCHISE_CONFIG): { state: FranchiseState; ids: PlayerId[] } {
  const mix = {} as Record<Position, number>;
  for (const p of POSITIONS) mix[p] = gen.plan[p].count + gen.plan[p].practice;
  const positions = classPositions(seeded(deriveSeed(state.seed, 'draft-class-positions', year)), size, mix);
  const names = new Set(Object.values(state.players).map(fullName));
  const players = { ...state.players }, ids: PlayerId[] = [];
  let next = state.nextPlayerNo;
  positions.forEach((position, i) => {
    const rand = seeded(deriveSeed(state.seed, 'draft-class', year, i));
    const tier = tierOf(rand, cfg.draftClass.tiers);
    const core = generatePlayerCore(rand, { position, tier, year: seasonYear, tilt: cfg.draftClass.rookieOffset, teamIds: [], rookie: { age: cfg.draftClass.age } }, gen, fcfg);
    const id = playerIdOf(next++);
    players[id] = maybeOutlier(state.seed, { id, ...generateName(rand, names, gen), jersey: pickJersey(rand, position, new Set()), ...core }, DEFAULT_OUTLIER_CONFIG);
    ids.push(id);
  });
  return { state: { ...state, players, nextPlayerNo: next }, ids };
}
