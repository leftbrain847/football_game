/**
 * Player shapes: a distribution per position for every body measure (height, weight) and rating group, set by median,
 * IQR and hard limits. A generated player is moved from where today's generator put him to the same place in the
 * person's distribution: his body by his standard score, each rating by its group's shift at his score (so talent
 * stays correlated: a great prospect is great in the new shape too). Seeded draws are the generator's own; nothing
 * here draws. A shape left at the standard changes nothing (and an empty shape never runs). Pure.
 */
import { RATING_KEYS, type RatingKey, type Ratings } from '../../../engine/src';
import { POSITIONS, POSITION_SPECS, RATING_FLOOR, baselineOf, overallOf, type Position } from '../../franchise';
import { DEFAULT_SCOUTING_CONFIG, measurablesOf, seeded } from '../../franchise/scouting';
import type { Prospect } from '../../franchise/scouting/types';
import { deriveSeed } from '../../franchise/seeds';
import type { FranchiseState, Player } from '../../franchise/types';
import { Q75, sameDist, valueAt, widened, type Dist } from './dist';
import { SANDBOX_LIMITS } from './config';

/** The rating groups a person shapes (each moves its ratings together). */
export const RATING_GROUPS = {
  athletic: ['speed', 'acceleration', 'agility'],
  power: ['strength'],
  blocking: ['passBlock', 'runBlock'],
  rushing: ['passRush', 'blockShedding', 'tackling'],
  receiving: ['hands', 'routeRunning'],
  coverage: ['coverage', 'awareness'],
  passing: ['throwPower', 'throwAccuracy'],
  carrying: ['ballSecurity', 'elusiveness'],
  kicking: ['kickPower', 'kickAccuracy'],
} as const satisfies Record<string, readonly RatingKey[]>;
export type RatingGroup = keyof typeof RATING_GROUPS;
export const RATING_GROUP_IDS = Object.keys(RATING_GROUPS) as RatingGroup[];

export type Measure = 'heightIn' | 'weightLb' | RatingGroup;
export const MEASURES: readonly Measure[] = ['heightIn', 'weightLb', ...RATING_GROUP_IDS];

export const MEASURE_LABELS: Record<Measure, { label: string; unit: string; help: string }> = {
  heightIn: { label: 'Height', unit: 'in', help: 'Height in inches. The size laws read it outside 64 to 84 in, and coaches learn what it is worth at each position.' },
  weightLb: { label: 'Weight', unit: 'lb', help: 'Weight in pounds: every block, tackle and fall forward reads it.' },
  athletic: { label: 'Speed & agility', unit: '', help: 'Speed, acceleration and agility.' },
  power: { label: 'Strength', unit: '', help: 'Raw power in blocks, rushes and tackles.' },
  blocking: { label: 'Blocking', unit: '', help: 'Pass and run blocking.' },
  rushing: { label: 'Rush & tackle', unit: '', help: 'Pass rush, shedding blocks and tackling.' },
  receiving: { label: 'Receiving', unit: '', help: 'Hands and route running.' },
  coverage: { label: 'Coverage & reads', unit: '', help: 'Coverage and awareness.' },
  passing: { label: 'Passing', unit: '', help: 'Arm strength and accuracy.' },
  carrying: { label: 'Ball carrying', unit: '', help: 'Ball security and elusiveness.' },
  kicking: { label: 'Kicking', unit: '', help: 'Kick power and accuracy.' },
};

/** Per position, the measures a person changed (anything missing is today's). */
export type PlayerShape = Partial<Record<Position, Partial<Record<Measure, Dist>>>>;

const C = DEFAULT_SCOUTING_CONFIG.class;
const groupOf: Record<RatingKey, RatingGroup> = Object.fromEntries(RATING_GROUP_IDS.flatMap((g) => RATING_GROUPS[g].map((k) => [k, g]))) as Record<RatingKey, RatingGroup>;

/** A rating key's spread in today's draft class: its mean and sd (talent plus the key's own noise). */
function keyModel(pos: Position, k: RatingKey): { mean: number; sd: number } {
  const listed = POSITION_SPECS[pos].baseline[k] !== undefined;
  return listed ? { mean: baselineOf(pos, k) + C.talentMean, sd: Math.hypot(C.talentSd, C.keySd) } : { mean: RATING_FLOOR, sd: C.keySd };
}

/** The widest range a measure may be set to at a position (today's median, the planned range, widened 3×). */
export function limitsOf(pos: Position, m: Measure): [number, number] {
  const L = SANDBOX_LIMITS.players;
  const med = standardDist(pos, m).median;
  if (m === 'heightIn') return widened(med, L.heightIn.planned[0], L.heightIn.planned[1], SANDBOX_LIMITS.factor, L.heightIn.floor).map(r1) as [number, number];
  if (m === 'weightLb') return widened(med, L.weightLb.planned[0], L.weightLb.planned[1], SANDBOX_LIMITS.factor, L.weightLb.floor).map(r1) as [number, number];
  return widened(med, L.rating.planned[0], L.rating.planned[1], SANDBOX_LIMITS.factor, L.rating.floor, L.rating.ceiling).map(r1) as [number, number];
}

const r1 = (v: number): number => Math.round(v * 10) / 10;

/** Today's distribution of a measure at a position (what a draft class looks like with nothing changed). */
export function standardDist(pos: Position, m: Measure): Dist {
  const fcfgMin = { heightIn: 64, weightLb: 150 }, fcfgMax = { heightIn: 84, weightLb: 380 };
  if (m === 'heightIn' || m === 'weightLb') {
    const s = POSITION_SPECS[pos][m];
    return { median: s.mean, p25: r1(s.mean - Q75 * s.sd), p75: r1(s.mean + Q75 * s.sd), min: fcfgMin[m], max: fcfgMax[m] };
  }
  const keys = RATING_GROUPS[m] as readonly RatingKey[];
  const models = keys.map((k) => keyModel(pos, k));
  const mean = models.reduce((a, x) => a + x.mean, 0) / models.length, sd = models.reduce((a, x) => a + x.sd, 0) / models.length;
  return { median: r1(mean), p25: r1(mean - Q75 * sd), p75: r1(mean + Q75 * sd), min: 1, max: 99 };
}

/** The shape without measures left at the standard (and without empty positions): what's saved. */
export function trimShape(shape: PlayerShape): PlayerShape {
  const out: PlayerShape = {};
  for (const pos of POSITIONS) {
    const ms = shape[pos];
    if (!ms) continue;
    const kept = Object.fromEntries(MEASURES.filter((m) => ms[m] && !sameDist(ms[m]!, standardDist(pos, m))).map((m) => [m, ms[m]!]));
    if (Object.keys(kept).length) out[pos] = kept;
  }
  return out;
}

export const shapeIsEmpty = (shape: PlayerShape | undefined): boolean => !shape || Object.keys(trimShape(shape)).length === 0;

/** The lowest rating any shape allows (the engine's underdrive and the rating map read it). */
export function shapeRatingMin(shape: PlayerShape | undefined): number {
  let min = 0;
  for (const pos of POSITIONS) for (const g of RATING_GROUP_IDS) { const d = shape?.[pos]?.[g]; if (d) min = Math.min(min, d.min); }
  return min;
}

/** The highest rating any shape allows (the engine's overdrive and the rating map read it). */
export function shapeRatingMax(shape: PlayerShape | undefined): number {
  let max = 99;
  for (const pos of POSITIONS) for (const g of RATING_GROUP_IDS) { const d = shape?.[pos]?.[g]; if (d) max = Math.max(max, d.max); }
  return max;
}

/** The heaviest and lightest bodies a shape allows (develop's clamp reads it). */
export function shapeBodyLimits(shape: PlayerShape | undefined): { heightIn: [number, number]; weightLb: [number, number] } {
  const out = { heightIn: [64, 84] as [number, number], weightLb: [150, 380] as [number, number] };
  for (const pos of POSITIONS) for (const m of ['heightIn', 'weightLb'] as const) {
    const d = shape?.[pos]?.[m];
    if (d) out[m] = [Math.min(out[m][0], d.min), Math.max(out[m][1], d.max)];
  }
  return out;
}

/** One player moved into the shape (unchanged when his position has nothing set). */
export function reshapePlayer(p: Player, shape: PlayerShape): Player {
  const ms = shape[p.position];
  if (!ms || !Object.keys(ms).length) return p;
  const spec = POSITION_SPECS[p.position];
  let { heightIn, weightLb } = p;
  if (ms.heightIn) heightIn = Math.round(valueAt(ms.heightIn, (p.heightIn - spec.heightIn.mean) / spec.heightIn.sd));
  if (ms.weightLb) weightLb = Math.round(valueAt(ms.weightLb, (p.weightLb - spec.weightLb.mean) / spec.weightLb.sd));
  const ratings: Ratings = { ...p.ratings };
  for (const k of RATING_KEYS) {
    const g = groupOf[k], d = ms[g];
    if (!d) continue;
    const km = keyModel(p.position, k), z = (p.ratings[k] - km.mean) / km.sd;
    const shift = valueAt(d, z) - valueAt(standardDist(p.position, g), z);
    ratings[k] = Math.round(Math.min(d.max, Math.max(d.min, p.ratings[k] + shift)));
  }
  const before = overallOf(p.position, p.ratings), after = overallOf(p.position, ratings);
  const potential = Math.max(after, Math.round(p.potential + (after - before)));
  return { ...p, heightIn, weightLb, ratings, potential };
}

/**
 * A prospect moved into the shape: his body and true ratings exactly as `reshapePlayer` moves a player, and his testing
 * numbers (40, shuttle, jumps, bench) measured again from them, seeded per prospect, so the card of a 1,000 lb back
 * says 1,000 lb and his 40 follows his new speed. Unchanged when his position has nothing set.
 */
export function reshapeProspect(p: Prospect, shape: PlayerShape): Prospect {
  const ms = shape[p.position];
  if (!ms || !Object.keys(ms).length) return p;
  const t = p.truth;
  const before = { position: p.position, heightIn: t.measurables.heightIn, weightLb: t.measurables.weightLb, ratings: t.ratings, potential: t.potential } as Player;
  const after = reshapePlayer(before, shape);
  const measurables = measurablesOf(seeded(deriveSeed(p.year, 'sandbox-testing', p.id)), after.ratings, after.heightIn, after.weightLb);
  return { ...p, truth: { ...t, ratings: after.ratings, potential: after.potential, measurables } };
}

/** Every player whose id is in `ids` (or all) moved into the shape. */
export function reshapePlayers(state: FranchiseState, shape: PlayerShape, ids?: readonly string[]): FranchiseState {
  const t = trimShape(shape);
  if (!Object.keys(t).length) return state;
  const players = { ...state.players };
  for (const id of ids ?? Object.keys(players)) { const p = players[id]; if (p) players[id] = reshapePlayer(p, t); }
  return { ...state, players };
}

/** What reshaping everyone does to a position's players today, on average: only the measures its shape moves. */
export interface ReshapeRow { position: Position; players: number; moves: { measure: 'heightIn' | 'weightLb' | 'overall'; before: number; after: number }[] }

/** `reshapePlayers` tried on the players there are now, position by position (none for a position left at the standard). */
export function reshapeEffect(state: FranchiseState, shape: PlayerShape): ReshapeRow[] {
  const t = trimShape(shape), out: ReshapeRow[] = [], on = new Set(Object.values(state.rosters).flatMap((r) => [...r.active, ...r.practice, ...r.reserve]));
  for (const position of POSITIONS) {
    if (!t[position]) continue;
    const was = [...on].flatMap((id) => { const p = state.players[id]; return p && p.position === position ? [p] : []; }), now = was.map((p) => reshapePlayer(p, t));
    if (!was.length) continue;
    const mean = (ps: readonly Player[], f: (p: Player) => number): number => ps.reduce((a, p) => a + f(p), 0) / ps.length;
    const moves = ([['weightLb', (p) => p.weightLb], ['heightIn', (p) => p.heightIn], ['overall', (p) => overallOf(p.position, p.ratings)]] as const satisfies readonly (readonly [string, (p: Player) => number])[])
      .map(([measure, f]) => ({ measure, before: mean(was, f), after: mean(now, f) })).filter((m) => Math.round(m.before) !== Math.round(m.after));
    if (moves.length) out.push({ position, players: was.length, moves });
  }
  return out;
}

/** Engine paths' worth of a measure for display: "6'3\"" for height, "214 lb" for weight, the number otherwise. */
export function measureText(m: Measure, v: number): string {
  if (m === 'heightIn') { const r = Math.round(v); return `${Math.floor(r / 12)}′${r % 12}″`; }
  if (m === 'weightLb') return `${Math.round(v)} lb`;
  return String(Math.round(v));
}
