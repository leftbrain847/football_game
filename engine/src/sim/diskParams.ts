import type { DiskParams } from '../config/disk';
import type { ResolvedConfig } from '../config/game';
import type { Ratings } from '../config/ratings';
import type { Stone } from './state';
import { hasRatings, ratingDelta, ratingFactor } from './ratings';

/** Params for unrated players, per resolved config and player (a resolved config is never mutated). */
const memo = new WeakMap<ResolvedConfig, Map<string, Readonly<DiskParams>>>();
/** Params for rated players, per ratings object (ratings objects are carried unchanged from tick to tick). */
const ratedMemo = new WeakMap<ResolvedConfig, WeakMap<object, Map<string, Readonly<DiskParams>>>>();

type Who = Pick<Stone, 'id' | 'role'> & { side?: Stone['side']; ratings?: Partial<Ratings> };

function compute(config: ResolvedConfig, stone: Who): DiskParams {
  const base = { ...config.disks.roles[stone.role], ...config.disks.overrides[stone.id] };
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

/** Role defaults, then the per-instance override, then the player's ratings. Shared and frozen: never mutate the result. */
export function diskParams(config: ResolvedConfig, stone: Who): Readonly<DiskParams> {
  if (stone.ratings && hasRatings(stone)) {
    let byRatings = ratedMemo.get(config);
    if (!byRatings) ratedMemo.set(config, (byRatings = new WeakMap()));
    // Keyed by the ratings object (carried unchanged tick to tick), then by player.
    let byPlayer = byRatings.get(stone.ratings);
    if (!byPlayer) byRatings.set(stone.ratings, (byPlayer = new Map()));
    const key = `${stone.role}|${stone.id}`;
    let p = byPlayer.get(key);
    if (!p) byPlayer.set(key, (p = Object.freeze(compute(config, stone))));
    return p;
  }
  let byStone = memo.get(config);
  if (!byStone) memo.set(config, (byStone = new Map()));
  const key = `${stone.role}|${stone.id}`;
  let p = byStone.get(key);
  if (!p) byStone.set(key, (p = Object.freeze(compute(config, stone))));
  return p;
}
