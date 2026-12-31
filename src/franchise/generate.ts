/**
 * Seeded generators: players, team rosters, a whole franchise, and auto depth charts. Same seed and config, same
 * result in every JavaScript engine (mulberry32 from src/teams/rng.ts; normal-ish draws are a sum of uniforms, so
 * no Math.log or Math.cos).
 *
 * Teams are balanced but different: every team gets a similar number of stars, but each leans towards one unit
 * (passing, running, front, secondary) and is thin in another (`GenConfig.units`, `unitTilt`).
 */
import { withContracts } from './contracts/contracts';
import type { Ratings } from '../../engine/src';
import { generateLeague, seeded, type LeagueConfig, type LeagueSpec, type Rand } from '../teams';
import { DEFAULT_FRANCHISE_CONFIG, DEV_CURVES, PERSONALITY_KEYS, TRAIT_IDS, type DevCurveId, type FranchiseConfig, type TraitId } from './config';
import { DEPTH_SLOT_SPECS, emptySlots, isDepthSlot, type DepthSlot } from './depth';
import { pinsOf, placePinned } from './pins';
import { DEFAULT_GEN, type GenConfig, type Tier } from './genconfig';
import { FIRST_NAMES, LAST_NAMES, ORIGINS } from './names';
import { careerAges } from './player';
import { POSITION_SPECS, POSITIONS, RATING_FLOOR, type Position } from './positions';
import { baselineOf, DRAWN_RATING_KEYS, jumpingOf, overallOf } from './ratings';
import { deriveSeed, playerIdOf } from './seeds';
import { DEFAULT_OUTLIER_CONFIG, maybeOutlier, type OutlierConfig } from './outliers';
import { withPastDrafts } from './past_drafts';
import { newFranchise } from './state';
import type { DepthChart, FranchiseState, Player, TeamId } from './types';

/** About normal, mean 0 and sd 1: the sum of four uniforms, rescaled. */
export const gauss = (rand: Rand): number => (rand() + rand() + rand() + rand() - 2) * 1.7320508075688772;
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const pick = <T>(rand: Rand, list: readonly T[]): T => list[Math.floor(rand() * list.length)]!;
function weightedIndex(rand: Rand, weights: readonly number[]): number {
  const total = weights.reduce((a, b) => a + b, 0);
  let r = rand() * total;
  for (let i = 0; i < weights.length; i++) { r -= weights[i]!; if (r < 0) return i; }
  return weights.length - 1;
}

export interface PlayerContext {
  position: Position;
  tier: Tier;
  /** The season he's generated in. */
  year: number;
  /** Rating points added on top of his tier (a team's unit tilt). */
  tilt?: number;
  /** Teams that could have drafted him. */
  teamIds: readonly TeamId[];
  /** A draft prospect: his age comes from here (not his tier), he has no experience and hasn't been drafted yet. */
  rookie?: { age: { mean: number; sd: number } };
}

/** One player's body, ratings, age, potential and personality (no name or number yet). */
export function generatePlayerCore(rand: Rand, ctx: PlayerContext, gen: GenConfig = DEFAULT_GEN, cfg: FranchiseConfig = DEFAULT_FRANCHISE_CONFIG): Omit<Player, 'id' | 'firstName' | 'lastName' | 'jersey'> {
  const spec = POSITION_SPECS[ctx.position], tier = gen.tiers[ctx.tier];
  const heightIn = Math.round(clamp(spec.heightIn.mean + gauss(rand) * spec.heightIn.sd, cfg.heightIn.min, cfg.heightIn.max));
  const weightLb = Math.round(clamp(spec.weightLb.mean + gauss(rand) * spec.weightLb.sd, cfg.weightLb.min, cfg.weightLb.max));
  const dh = heightIn - spec.heightIn.mean, dw = (weightLb - spec.weightLb.mean) / 10;
  const level = tier.offset + (ctx.tilt ?? 0) + gauss(rand) * gen.talentSd;
  const ratings = {} as Ratings;
  for (const k of DRAWN_RATING_KEYS) {
    const base = baselineOf(ctx.position, k), body = (gen.heightEffect[k] ?? 0) * dh + (gen.weightEffect[k] ?? 0) * dw;
    const v = base <= RATING_FLOOR ? base + gauss(rand) * gen.offSkillSd + level * 0.3 : base + level + body + gauss(rand) * gen.ratingSd;
    ratings[k] = Math.round(clamp(v, 0, gen.ratingCap));
  }
  // Jumping is worked out from the rest of him, not drawn (src/franchise/ratings.ts `JUMPING`).
  ratings.jumping = jumpingOf(ctx.position, ratings, { heightIn, weightLb }, gen.ratingCap);
  const shift = careerAges({ devCurve: 'standard', position: ctx.position }).declineAge - DEV_CURVES.standard.declineAge;
  const ageSpec = ctx.rookie?.age ?? tier.age;
  const age = Math.round(clamp(ageSpec.mean + gauss(rand) * ageSpec.sd, cfg.ages.min + (ctx.rookie ? 0 : 1), 36 + shift));
  const experience = ctx.rookie ? 0 : clamp(age - cfg.ages.rookie + Math.round(gauss(rand) * 0.5), 0, age - cfg.ages.min);
  const curveIds = Object.keys(gen.devCurves) as DevCurveId[];
  const devCurve = curveIds[weightedIndex(rand, curveIds.map((c) => gen.devCurves[c]))]!;
  const ov = overallOf(ctx.position, ratings);
  const { peakAge } = careerAges({ devCurve, position: ctx.position });
  const room = Math.max(0, peakAge - age) * DEV_CURVES[devCurve].growthPerYear * (gen.potentialRoom.min + rand() * (gen.potentialRoom.max - gen.potentialRoom.min));
  const potential = Math.round(clamp(ov + room, ov, gen.ratingCap));
  const personality = {} as Player['personality'];
  for (const k of PERSONALITY_KEYS) personality[k] = Math.round(clamp(gen.personality.mean + gauss(rand) * gen.personality.sd, 0, 100));
  const traits: TraitId[] = [];
  for (const t of TRAIT_IDS) {
    const roll = rand();
    if (roll >= gen.traitChance || traits.length >= gen.maxTraits) continue;
    if (gen.exclusiveTraits.some(([a, b]) => (a === t && traits.includes(b)) || (b === t && traits.includes(a)))) continue;
    traits.push(t);
  }
  const handedness = rand() < gen.leftHanded ? 'L' : 'R';
  const origin = pick(rand, ORIGINS);
  let draft: Player['draft'] = null;
  if (rand() >= tier.undrafted && ctx.teamIds.length && !ctx.rookie) {
    draft = { year: ctx.year - experience, round: weightedIndex(rand, tier.rounds) + 1, pick: 1 + Math.floor(rand() * ctx.teamIds.length), teamId: pick(rand, ctx.teamIds) };
  }
  return {
    position: ctx.position, birthYear: ctx.year - age, experience, heightIn, weightLb, handedness, origin, ratings, potential, devCurve,
    personality, traits, draft, injury: null, contract: null,
  };
}

/** A name nobody in `used` has (after `nameTries`, a repeat is allowed); the name is added to `used`. */
export function generateName(rand: Rand, used: Set<string>, gen: GenConfig = DEFAULT_GEN): { firstName: string; lastName: string } {
  let firstName = '', lastName = '';
  for (let i = 0; i < gen.nameTries; i++) {
    firstName = pick(rand, FIRST_NAMES); lastName = pick(rand, LAST_NAMES);
    if (!used.has(`${firstName} ${lastName}`)) break;
  }
  used.add(`${firstName} ${lastName}`);
  return { firstName, lastName };
}

/** A free jersey number in the position's ranges, else any free one (0–99); `taken` gets it. */
export function pickJersey(rand: Rand, position: Position, taken: Set<number>): number {
  const free = (lo: number, hi: number): number[] => Array.from({ length: hi - lo + 1 }, (_, i) => lo + i).filter((n) => !taken.has(n));
  const pool = POSITION_SPECS[position].numbers.flatMap(([lo, hi]) => free(lo, hi));
  const n = pool.length ? pick(rand, pool) : (free(0, 99)[0] ?? 0);
  taken.add(n);
  return n;
}

export interface TeamPlan {
  favoured: string;
  thin: string;
  /** Per position, the tier of each active player in order, then the practice squad. */
  active: { position: Position; tier: Tier }[];
  practice: { position: Position; tier: Tier }[];
}

/** Which players a team gets: its favoured and thin units, where its stars land, everyone's tier. */
export function planTeam(rand: Rand, gen: GenConfig = DEFAULT_GEN): TeamPlan {
  const units = Object.keys(gen.units);
  const favoured = pick(rand, units), thin = pick(rand, units.filter((u) => u !== favoured));
  const startSlots: Position[] = POSITIONS.flatMap((p) => Array.from({ length: gen.plan[p].starters }, () => p));
  const stars = gen.starsPerTeam.min + Math.floor(rand() * (gen.starsPerTeam.max - gen.starsPerTeam.min + 1));
  const isStar = startSlots.map(() => false);
  for (let s = 0; s < stars; s++) {
    const w = startSlots.map((p, i) => (isStar[i] ? 0 : gen.units[favoured]!.includes(p) ? gen.starFavourWeight : 1));
    isStar[weightedIndex(rand, w)] = true;
  }
  const active: TeamPlan['active'] = [], practice: TeamPlan['practice'] = [];
  let slot = 0;
  for (const p of POSITIONS) {
    const plan = gen.plan[p];
    for (let i = 0; i < plan.count; i++) {
      const tier: Tier = i < plan.starters ? (isStar[slot++] ? 'star' : 'starter') : i < plan.starters + plan.role ? 'role' : 'depth';
      active.push({ position: p, tier });
    }
    for (let i = 0; i < plan.practice; i++) practice.push({ position: p, tier: 'practice' });
  }
  return { favoured, thin, active, practice };
}

/** A slot's score for a player: his overall at the slot's natural position, less the out-of-position penalty. */
export function slotScore(slot: DepthSlot, p: Pick<Player, 'position' | 'ratings'>, gen: GenConfig = DEFAULT_GEN): number {
  const eligible = DEPTH_SLOT_SPECS[slot].eligible as readonly Position[], idx = eligible.indexOf(p.position);
  if (idx < 0) return -Infinity;
  if (slot === 'KR' || slot === 'PR') {
    let sum = 0, w = 0;
    for (const [k, wk] of Object.entries(gen.returnerWeights) as [keyof Ratings, number][]) { sum += p.ratings[k] * wk; w += wk; }
    return sum / w;
  }
  return overallOf(idx === 0 ? p.position : eligible[0]!, p.ratings) - idx * gen.outOfPositionPenalty;
}

/**
 * What a staff adds to the ratings when it builds a chart (an adaptive league's usage film, src/league/usage):
 * `adjust` overall points on a player's `slotScore` at a slot (his production, his body); `placements` starters a staff
 * moved there (any position: a tackle at back), placed after the user's pins and before anyone else. Absent: ratings.
 */
export interface ChartAdvice {
  adjust?: (slot: DepthSlot, id: string) => number;
  placements?: readonly { id: string; slot: DepthSlot }[];
}

/**
 * The best depth chart for a team's active roster: each slot ranked by `slotScore`. Starters are picked in
 * `fillOrder`, one start per player per side, natural positions first (a linebacker who could rush from the end
 * still starts at linebacker); only slots with no natural player left take someone out of position.
 */
export function autoDepthChart(state: FranchiseState, teamId: TeamId, gen: GenConfig = DEFAULT_GEN, advice: ChartAdvice = {}): DepthChart {
  const roster = state.rosters[teamId];
  if (!roster) throw new Error(`no team ${teamId}`);
  const slots = emptySlots(), starting: Record<string, Set<string>> = { offense: new Set(), defense: new Set(), special: new Set() };
  // The hurt (out this week) rank behind every healthy player: the next man up starts, the hurt man keeps a place.
  const out = (id: string): number => ((state.players[id]!.injury?.weeksOut ?? 0) > 0 ? 1 : 0);
  const adj = advice.adjust;
  const score = (slot: DepthSlot, id: string): number => { const v = slotScore(slot, state.players[id]!, gen); return adj && v > -Infinity ? v + adj(slot, id) : v; };
  const ranked = (slot: DepthSlot): string[] => roster.active
    .map((id) => ({ id, score: score(slot, id) }))
    .filter((x) => x.score > -Infinity)
    .sort((a, b) => out(a.id) - out(b.id) || b.score - a.score || (a.id < b.id ? -1 : 1))
    .map((x) => x.id);
  const starters = new Map<DepthSlot, string>();
  // Pinned players (pins.ts) keep their spots: a pinned starter is reserved before anyone else is placed.
  const pins = pinsOf(state, teamId).filter((p) => isDepthSlot(p.slot) && gen.fillOrder.includes(p.slot as DepthSlot));
  for (const p of pins) if (p.index === 0 && !starters.has(p.slot as DepthSlot)) {
    const slot = p.slot as DepthSlot, spec = DEPTH_SLOT_SPECS[slot];
    if (slot !== 'KR' && slot !== 'PR' && starting[spec.side]!.has(p.id)) continue;
    starters.set(slot, p.id);
    if (slot !== 'KR' && slot !== 'PR') starting[spec.side]!.add(p.id);
  }
  // A staff's moves: each starts where it put him (unless a pin holds the slot or him), and nowhere else.
  const pinnedIds = new Set(pins.map((p) => p.id)), moved = new Set<string>();
  for (const m of advice.placements ?? []) {
    if (starters.has(m.slot) || pinnedIds.has(m.id) || moved.has(m.id) || !roster.active.includes(m.id) || !gen.fillOrder.includes(m.slot)) continue;
    starters.set(m.slot, m.id);
    moved.add(m.id);
    starting['offense']!.add(m.id); starting['defense']!.add(m.id);
  }
  for (const natural of [true, false]) for (const slot of gen.fillOrder) {
    if (starters.has(slot)) continue;
    const spec = DEPTH_SLOT_SPECS[slot], returner = slot === 'KR' || slot === 'PR';
    const ok = (id: string): boolean => (returner || !starting[spec.side]!.has(id)) && (!natural || returner || state.players[id]!.position === spec.eligible[0]);
    const starter = ranked(slot).find(ok) ?? (natural ? undefined : ranked(slot)[0]);
    if (starter === undefined) continue;
    starters.set(slot, starter);
    if (!returner) starting[spec.side]!.add(starter);
  }
  for (const slot of gen.fillOrder) {
    const starter = starters.get(slot);
    if (starter !== undefined) slots[slot] = [starter, ...ranked(slot).filter((id) => id !== starter && !(moved.has(id) && slot !== 'KR' && slot !== 'PR'))].slice(0, gen.depthPerSlot);
  }
  for (const p of pins) slots[p.slot as DepthSlot] = placePinned(slots[p.slot as DepthSlot], p.id, p.index, gen.depthPerSlot);
  return { teamId, slots };
}

export interface FranchiseOptions {
  /** Settings for the generated league (src/teams). */
  league?: Partial<LeagueConfig>;
  /** Use this league as is instead of generating one (e.g. the menu's league, so its teams get rosters). */
  leagueSpec?: LeagueSpec;
  /** First season (defaults to the league's). */
  year?: number;
  userTeamId?: TeamId | null;
  /**
   * Make one draft a year of the men's made-up picks (past_drafts.ts): `held`, every draft up to this season's is over;
   * `to_come`, this season's is still to be held. Absent: each man's pick is made up on his own, as it always was.
   */
  pastDrafts?: 'held' | 'to_come';
  /** Rare outlier bodies (outliers.ts); applied after normal generation from each player's own seed. */
  outliers?: OutlierConfig;
}

/** A whole franchise from one seed: the league, every team's 53 and practice squad, and depth charts. */
export function generateFranchise(seed: number, o: FranchiseOptions = {}, gen: GenConfig = DEFAULT_GEN, cfg: FranchiseConfig = DEFAULT_FRANCHISE_CONFIG): FranchiseState {
  const league = o.leagueSpec ?? generateLeague(deriveSeed(seed, 'league'), o.league);
  const state = newFranchise({ seed, league, year: o.year, userTeamId: o.userTeamId ?? null }, cfg);
  const year = state.clock.year, teamIds = league.teams.map((t) => t.id), names = new Set<string>();
  // Built in place for speed (a league is ~2,200 players); the state is new and not shared yet.
  for (const teamId of teamIds) {
    const rand = seeded(deriveSeed(seed, 'roster', teamId)), plan = planTeam(rand, gen), jerseys = new Set<number>();
    const roster = state.rosters[teamId]!;
    const tiltOf = (p: Position, tier: Tier): number =>
      tier !== 'star' && tier !== 'starter' ? 0 : gen.units[plan.favoured]!.includes(p) ? gen.unitTilt : gen.units[plan.thin]!.includes(p) ? -gen.unitTilt : 0;
    for (const [list, entries] of [['active', plan.active], ['practice', plan.practice]] as const) for (const e of entries) {
      const core = generatePlayerCore(rand, { position: e.position, tier: e.tier, year, tilt: tiltOf(e.position, e.tier), teamIds }, gen, cfg);
      const id = playerIdOf(state.nextPlayerNo++);
      state.players[id] = maybeOutlier(seed, { id, ...generateName(rand, names, gen), jersey: pickJersey(rand, e.position, jerseys), ...core }, o.outliers ?? DEFAULT_OUTLIER_CONFIG);
      roster[list].push(id);
    }
    state.depthCharts[teamId] = autoDepthChart(state, teamId, gen);
  }
  // Every rostered player is under contract, some deals partway through (contracts/).
  return withContracts(o.pastDrafts ? withPastDrafts(state, o.pastDrafts === 'to_come') : state);
}
