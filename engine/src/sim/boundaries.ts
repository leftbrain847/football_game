import type { ResolvedConfig } from '../config/game';
import type { Bounds } from '../routes/resolvePath';
import { fieldLength } from './field';
import type { Kinematics } from './steering';
import type { Stone, Phase } from './state';

/** Reflect off all four field edges, keeping `restitution` of the normal velocity. Returns `k` itself when no edge is hit. */
export function reflectFieldEdges(k: Kinematics, radius: number, config: ResolvedConfig): Kinematics {
  const maxX = config.sport.field.widthYds - radius;
  const maxY = fieldLength(config.sport) - radius;
  // Inside the field (nearly always): nothing to copy.
  if (k.pos.x >= radius && k.pos.x <= maxX && k.pos.y >= radius && k.pos.y <= maxY) return k;
  const e = config.sim.boundaryRestitution;
  const pos = { ...k.pos };
  const vel = { ...k.vel };
  if (pos.x < radius) {
    pos.x = radius;
    vel.x = Math.abs(vel.x) * e;
  } else if (pos.x > maxX) {
    pos.x = maxX;
    vel.x = -Math.abs(vel.x) * e;
  }
  if (pos.y < radius) {
    pos.y = radius;
    vel.y = Math.abs(vel.y) * e;
  } else if (pos.y > maxY) {
    pos.y = maxY;
    vel.y = -Math.abs(vel.y) * e;
  }
  return { pos, vel };
}

export interface LosResult extends Kinematics {
  crossedLos: boolean;
}

/**
 * LOS rules. Pre-snap each side is held on its own side of the neutral zone.
 * Post-snap an offense disk that has crossed the LOS cannot go back behind it.
 */
export function applyLos(
  k: Kinematics,
  disk: Pick<Stone, 'side' | 'crossedLos'> & Partial<Pick<Stone, 'pos'>>,
  radius: number,
  phase: Phase,
  losY: number,
  config: ResolvedConfig,
): LosResult {
  const rules = config.sport.los;
  const gap = config.sim.losGapYds;
  // Already behind it (a block drove him back), he is where he is: the rule stops a man running back, it doesn't lift him to the line.
  let crossedLos = disk.crossedLos && !(phase !== 'presnap' && disk.pos !== undefined && disk.pos.y < losY);
  // Live and nothing to hold back (nearly always): no copies.
  if (phase !== 'presnap' && !(disk.side === 'offense' && rules.oneWayAfterSnap && crossedLos && k.pos.y < losY)) {
    if (disk.side === 'offense' && rules.oneWayAfterSnap && k.pos.y > losY) crossedLos = true;
    return { pos: k.pos, vel: k.vel, crossedLos };
  }
  const pos = { ...k.pos };
  const vel = { ...k.vel };

  if (phase === 'presnap') {
    if (disk.side === 'offense' && rules.offenseConfinedPresnap && pos.y > losY - radius - gap) {
      pos.y = losY - radius - gap;
      vel.y = Math.min(vel.y, 0);
    }
    if (disk.side === 'defense' && rules.defenseConfinedPresnap && pos.y < losY + radius + gap) {
      pos.y = losY + radius + gap;
      vel.y = Math.max(vel.y, 0);
    }
  } else if (disk.side === 'offense' && rules.oneWayAfterSnap) {
    if (crossedLos && pos.y < losY) {
      pos.y = losY;
      if (vel.y < 0) vel.y = -vel.y * config.sim.losWallRestitution;
    }
    if (pos.y > losY) crossedLos = true;
  }
  return { pos, vel, crossedLos };
}

/**
 * Where a disk centre may be: the field inset by its radius, and pre-snap
 * the own side of the neutral zone when the sport confines it.
 */
export function diskBounds(
  disk: Pick<Stone, 'side'>,
  radius: number,
  phase: Phase,
  losY: number,
  config: ResolvedConfig,
): Bounds {
  const b: Bounds = {
    minX: radius,
    maxX: config.sport.field.widthYds - radius,
    minY: radius,
    maxY: fieldLength(config.sport) - radius,
  };
  if (phase !== 'presnap') return b;
  const neutral = radius + config.sim.losGapYds;
  if (disk.side === 'offense' && config.sport.los.offenseConfinedPresnap) b.maxY = Math.min(b.maxY, losY - neutral);
  if (disk.side === 'defense' && config.sport.los.defenseConfinedPresnap) b.minY = Math.max(b.minY, losY + neutral);
  return b;
}
