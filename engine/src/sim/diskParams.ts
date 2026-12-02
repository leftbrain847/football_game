import type { DiskParams } from '../config/disk';
import type { ResolvedConfig } from '../config/game';
import type { Traits } from '../config/traits';
import type { Stone } from './state';
import { traitsOf } from './traits';

/** Params for trait-less players, per resolved config and player (a resolved config is never mutated). */
const memo = new WeakMap<ResolvedConfig, Map<string, Readonly<DiskParams>>>();

function compute(config: ResolvedConfig, stone: Pick<Stone, 'id' | 'role'> & { traits?: Traits }): DiskParams {
  const base = { ...config.disks.roles[stone.role], ...config.disks.overrides[stone.id] };
  const t = traitsOf(stone);
  return { ...base, maxSpeed: base.maxSpeed * t.speed, turnRate: base.turnRate * t.cutting, contestAttribute: base.contestAttribute + t.hands };
}

/** Role defaults, then the per-instance override, then the player's traits. Shared and frozen: never mutate the result. */
export function diskParams(config: ResolvedConfig, stone: Pick<Stone, 'id' | 'role'> & { traits?: Traits }): Readonly<DiskParams> {
  if (stone.traits && Object.keys(stone.traits).length > 0) return compute(config, stone);
  let byStone = memo.get(config);
  if (!byStone) memo.set(config, (byStone = new Map()));
  const key = `${stone.role}|${stone.id}`;
  let p = byStone.get(key);
  if (!p) byStone.set(key, (p = Object.freeze(compute(config, stone))));
  return p;
}
