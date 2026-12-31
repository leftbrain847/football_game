/**
 * Rare outlier bodies. Most generated players are ordinary; now and then one is a freak (a 260 lb end who runs like
 * a back, a tiny back who can't be caught, a giant receiver, a lineman with linebacker speed, a QB with a cannon and
 * no touch). They are applied after normal generation, from a seed of their own per player, so the ordinary draws
 * never shift. Nothing marks them: scouting shows them like anyone else, and the player has to find them.
 */
import type { RatingKey, Ratings } from '../../engine/src';
import { seeded } from '../teams';
import type { Position } from './positions';
import { overallOf } from './ratings';
import { deriveSeed } from './seeds';
import type { Player } from './types';

/** An inclusive range; the outlier gets a uniform draw in it. `under`: what makes it rare is being this low, not this high (`rareBodyOf`). */
export interface Range { min: number; max: number; under?: true }

export interface OutlierArchetype {
  /** Positions the archetype can appear at. */
  positions: readonly Position[];
  /** Chance per eligible player (0–1). */
  chance: number;
  /** Body overrides (inches, pounds). Omitted = keep his own. */
  heightIn?: Range;
  weightLb?: Range;
  /** Rating overrides on the absolute 0–100 scale (can lower as well as raise, e.g. a cannon with no accuracy). */
  ratings: Partial<Record<RatingKey, Range>>;
}

/** Human limits every outlier is clamped to after his shifts. */
export interface OutlierLimits {
  heightIn: Range;
  weightLb: Range;
  /** Speed caps by weight: a player at or over `atLb` runs no faster than `speed` (the lowest matching cap wins). */
  speedCaps: readonly { atLb: number; speed: number }[];
  /** Top of the rating scale. */
  ratingCap: number;
}

export interface OutlierConfig {
  archetypes: Record<string, OutlierArchetype>;
  limits: OutlierLimits;
}

/**
 * Defaults. Each eligible player has a 1% roll per archetype; about two thirds of a roster is eligible for one,
 * so overall about 1 player in 150 is an outlier (a 32-team league of ~2,200 gets around 15).
 */
export const DEFAULT_OUTLIER_CONFIG: OutlierConfig = {
  archetypes: {
    /** A tight end or end at 255+ lb with running-back speed. */
    freakEdge: { positions: ['TE', 'DE'], chance: 0.01, weightLb: { min: 255, max: 272 }, ratings: { speed: { min: 86, max: 90 }, acceleration: { min: 85, max: 90 } } },
    /** A tiny back with elite agility and balance. */
    scatBack: {
      positions: ['RB'], chance: 0.01, heightIn: { min: 64, max: 67, under: true }, weightLb: { min: 172, max: 188, under: true },
      ratings: { agility: { min: 94, max: 98 }, acceleration: { min: 93, max: 97 }, elusiveness: { min: 92, max: 97 }, ballSecurity: { min: 84, max: 92 } },
    },
    /** A giant receiver who still runs. */
    giantReceiver: {
      positions: ['WR'], chance: 0.01, heightIn: { min: 79, max: 81 }, weightLb: { min: 228, max: 245 },
      ratings: { speed: { min: 85, max: 89 }, hands: { min: 82, max: 90 }, strength: { min: 66, max: 74 } },
    },
    /** A lineman with linebacker speed. */
    fastLineman: { positions: ['OT', 'OG', 'C', 'DT'], chance: 0.01, ratings: { speed: { min: 72, max: 78 }, acceleration: { min: 76, max: 82 }, agility: { min: 68, max: 74 } } },
    /** A cannon and no accuracy. */
    cannonArm: { positions: ['QB'], chance: 0.01, ratings: { throwPower: { min: 96, max: 99 }, throwAccuracy: { min: 52, max: 64, under: true } } },
  },
  limits: {
    heightIn: { min: 64, max: 82 },
    weightLb: { min: 165, max: 360 },
    speedCaps: [{ atLb: 0, speed: 99 }, { atLb: 240, speed: 93 }, { atLb: 260, speed: 90 }, { atLb: 290, speed: 80 }],
    ratingCap: 99,
  },
};

/**
 * Rare bodies in the league's own draft classes (`addScoutingClass`, src/league/offseason.ts): a class rolls the same
 * archetypes at the same chance a new league's players do. On since 2026-12-30 (docs/decisions/rare_bodies.md). Off: only a
 * new league has them, and they age out.
 */
export interface FreakClassConfig {
  enabled: boolean;
  outliers: OutlierConfig;
}
export const DEFAULT_FREAK_CLASS_CONFIG: FreakClassConfig = { enabled: true, outliers: DEFAULT_OUTLIER_CONFIG };

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const draw = (rand: () => number, r: Range): number => Math.round(r.min + rand() * (r.max - r.min));

/** The fastest a player of this weight may be. */
export function speedCapOf(weightLb: number, limits: OutlierLimits = DEFAULT_OUTLIER_CONFIG.limits): number {
  return limits.speedCaps.reduce((cap, c) => (weightLb >= c.atLb ? Math.min(cap, c.speed) : cap), limits.ratingCap);
}

/** Which archetype (if any) this player's own seed rolls. Deterministic from (seed, player id). */
export function rollOutlier(seed: number, p: Pick<Player, 'id' | 'position'>, cfg: OutlierConfig = DEFAULT_OUTLIER_CONFIG): string | null {
  const rand = seeded(deriveSeed(seed, 'outlier', p.id));
  for (const [id, a] of Object.entries(cfg.archetypes)) if (a.positions.includes(p.position) && rand() < a.chance) return id;
  return null;
}

/** The player reshaped as the archetype, within human limits (his potential never falls below his new overall). */
export function applyOutlier<P extends Pick<Player, 'id' | 'position' | 'heightIn' | 'weightLb' | 'ratings' | 'potential'>>(seed: number, p: P, archetype: string, cfg: OutlierConfig = DEFAULT_OUTLIER_CONFIG): P {
  const a = cfg.archetypes[archetype], L = cfg.limits;
  if (!a) throw new Error(`no outlier archetype ${archetype}`);
  const rand = seeded(deriveSeed(seed, 'outlier-shape', p.id));
  const heightIn = clamp(a.heightIn ? draw(rand, a.heightIn) : p.heightIn, L.heightIn.min, L.heightIn.max);
  const weightLb = clamp(a.weightLb ? draw(rand, a.weightLb) : p.weightLb, L.weightLb.min, L.weightLb.max);
  const ratings: Ratings = { ...p.ratings };
  for (const [k, r] of Object.entries(a.ratings) as [RatingKey, Range][]) ratings[k] = clamp(draw(rand, r), 0, L.ratingCap);
  ratings.speed = Math.min(ratings.speed, speedCapOf(weightLb, L));
  const potential = Math.max(p.potential, Math.min(L.ratingCap, overallOf(p.position, ratings)));
  return { ...p, heightIn, weightLb, ratings, potential };
}

/** Roll and apply in one step: the player unchanged if his seed rolls no outlier. */
export function maybeOutlier<P extends Pick<Player, 'id' | 'position' | 'heightIn' | 'weightLb' | 'ratings' | 'potential'>>(seed: number, p: P, cfg: OutlierConfig = DEFAULT_OUTLIER_CONFIG): P {
  const id = rollOutlier(seed, p, cfg);
  return id ? applyOutlier(seed, p, id, cfg) : p;
}

/**
 * The archetype this man's body and ratings are today, or null for an ordinary one: every number the archetype sets at
 * least its range's low end, or at most its high end where the range says `under`. Read off the man himself,
 * not off his seed, so it is as true of a man who grew into it, and stops being true when age takes the speed away.
 */
export function rareBodyOf(p: Pick<Player, 'position' | 'trainedAt' | 'heightIn' | 'weightLb' | 'ratings'>, cfg: OutlierConfig = DEFAULT_OUTLIER_CONFIG): string | null {
  const pos = p.trainedAt ?? p.position;
  const past = (v: number, r: Range): boolean => (r.under ? v <= r.max : v >= r.min);
  for (const [id, a] of Object.entries(cfg.archetypes)) {
    if (!a.positions.includes(pos)) continue;
    if (a.heightIn && !past(p.heightIn, a.heightIn)) continue;
    if (a.weightLb && !past(p.weightLb, a.weightLb)) continue;
    if ((Object.entries(a.ratings) as [RatingKey, Range][]).every(([k, r]) => past(p.ratings[k], r))) return id;
  }
  return null;
}
