import type { DiskParams } from '../config/disk';
import type { ResolvedConfig } from '../config/game';
import type { Ratings } from '../config/ratings';
import type { Stone } from './state';
import { hasRatings, ratingDelta, ratingFactor } from './ratings';
import { heightMovesParams, withHeight } from './height';
import type { Body } from '../config/body';
import { weatheredParams } from './next/wx_weather';
import { staminaParams } from './next/wx_stamina';
import { sizedParams, sizesOn } from './next/bz_size';

/** Params for unrated players, per resolved config and player (a resolved config is never mutated). */
const memo = new WeakMap<ResolvedConfig, Map<string, Map<string, Readonly<DiskParams>>>>();
/** Params for rated players, per ratings object (ratings objects are carried unchanged from tick to tick). */
const ratedMemo = new WeakMap<ResolvedConfig, WeakMap<object, Map<string, Map<string, Readonly<DiskParams>>>>>();

type Who = Pick<Stone, 'id' | 'role'> & { side?: Stone['side']; ratings?: Partial<Ratings>; body?: Body };

/** A role's top speed, yd/s: its own, or for a back a skill player's, read from the corner's (`run.bodies`). On every play, not only runs. */
export const roleSpeed = (config: Pick<ResolvedConfig, 'disks' | 'run'>, role: Stone['role']): number =>
  config.disks.roles[config.run.bodies.enabled && role === 'RB' ? 'CB' : role].maxSpeed;

function compute(config: ResolvedConfig, stone: Who): DiskParams {
  const own = config.disks.roles[stone.role], maxSpeed = roleSpeed(config, stone.role);
  const role = maxSpeed === own.maxSpeed ? own : { ...own, maxSpeed };
  const base = { ...role, ...config.disks.overrides[stone.id] };
  if (!hasRatings(stone)) return base;
  const r = config.ratings;
  const e = r.effects;
  const defense = stone.side ? stone.side === 'defense' : stone.id.startsWith('d');
  const contest = defense ? e.coverage * ratingDelta(stone, 'coverage', r) : e.hands * ratingDelta(stone, 'hands', r);
  return {
    ...base,
    maxSpeed: base.maxSpeed * ratingFactor(stone, 'speed', e.speed, r),
    accel: base.accel * ratingFactor(stone, 'acceleration', e.acceleration, r),
    turnRate: base.turnRate * ratingFactor(stone, 'agility', e.agility, r),
    contestAttribute: base.contestAttribute + contest,
  };
}

/** Role defaults, then the per-instance override, then the player's ratings, then his height (`body.height`, off by default). Shared and frozen: never mutate the result. */
export function diskParams(config: ResolvedConfig, stone: Who): Readonly<DiskParams> {
  if (stone.body && (heightMovesParams(config) || sizesOn(config))) return tall(config, stone);
  return rated(config, stone);
}

/** The last answer per body object (carried unchanged tick to tick): for these ratings and this player, under this config. */
const heightMemo = new WeakMap<Body, { config: ResolvedConfig; ratings: Who['ratings']; id: string; role: Stone['role']; side: Stone['side'] | undefined; out: Readonly<DiskParams> }>();
function tall(config: ResolvedConfig, stone: Who): Readonly<DiskParams> {
  const hit = heightMemo.get(stone.body!);
  if (hit && hit.config === config && hit.ratings === stone.ratings && hit.id === stone.id && hit.role === stone.role && hit.side === stone.side) return hit.out;
  const out = sizedParams(withHeight(rated(config, stone), stone, config), stone, config);
  heightMemo.set(stone.body!, { config, ratings: stone.ratings, id: stone.id, role: stone.role, side: stone.side, out });
  return out;
}

function rated(config: ResolvedConfig, stone: Who): Readonly<DiskParams> {
  const ratings = stone.ratings;
  // The last answer for this ratings object (a player's ratings object is his for the play): one lookup, no key building.
  const last = ratings ? lastFor.get(ratings) : undefined;
  if (last && last.config === config && last.id === stone.id && last.role === stone.role && last.side === stone.side) return last.params;
  const params = lookup(config, stone);
  if (ratings) lastFor.set(ratings, { config, id: stone.id, role: stone.role, side: stone.side, params });
  return params;
}

/** Per ratings object: the config, player and params of its latest lookup. */
const lastFor = new WeakMap<object, { config: ResolvedConfig; id: string; role: string; side: Stone['side'] | undefined; params: Readonly<DiskParams> }>();

function lookup(config: ResolvedConfig, stone: Who): Readonly<DiskParams> {
  if (stone.ratings && hasRatings(stone)) {
    let byRatings = ratedMemo.get(config);
    if (!byRatings) ratedMemo.set(config, (byRatings = new WeakMap()));
    // Keyed by the ratings object (carried unchanged tick to tick), then by player.
    let byPlayer = byRatings.get(stone.ratings);
    if (!byPlayer) byRatings.set(stone.ratings, (byPlayer = new Map()));
    return cached(byPlayer, config, stone);
  }
  let byStone = memo.get(config);
  if (!byStone) memo.set(config, (byStone = new Map()));
  return cached(byStone, config, stone);
}

/** By role, then id (no string building on the hot path). */
function cached(byRole: Map<string, Map<string, Readonly<DiskParams>>>, config: ResolvedConfig, stone: Who): Readonly<DiskParams> {
  let byId = byRole.get(stone.role);
  if (!byId) byRole.set(stone.role, (byId = new Map()));
  let p = byId.get(stone.id);
  if (!p) byId.set(stone.id, (p = Object.freeze(staminaParams(weatheredParams(compute(config, stone), config), config, stone.id))));
  return p;
}
