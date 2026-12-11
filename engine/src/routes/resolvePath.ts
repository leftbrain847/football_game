import type { PathDef } from '../config/path';
import { clamp, type Vec } from '../math/vec';
import { outsideSign } from '../sim/field';
import type { ResolvedConfig } from '../config/game';
import { diskBounds } from '../sim/boundaries';
import { diskParams } from '../sim/diskParams';
import type { ActivePath, PathKind, Phase, PlayState, Stone } from '../sim/state';

export function findPath(entries: PathDef[], id: string | null): PathDef | null {
  if (id === null) return null;
  return entries.find((e) => e.id === id) ?? null;
}

/** Axis-aligned area a disk centre can reach, in field yards. */
export interface Bounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

/**
 * Start `def` for a disk from where it stands now, clamped to where it may go in `phase`. With the offense flipped
 * (`formation.mirror`) a path that names a side as drawn (not mirrored: a boot, a slide, a drawn route) is reflected,
 * and so is a mirrored one for a man exactly over the ball (who would otherwise break to the right either way).
 */
export function pathFor(
  d: Stone,
  def: PathDef,
  kind: PathKind,
  phase: Phase,
  state: Pick<PlayState, 'losY' | 'timeMs' | 'spotX'>,
  config: ResolvedConfig,
): ActivePath {
  const flip = config.formation.mirror && (!def.mirror || d.pos.x === state.spotX);
  const drawn = flip ? { ...def, waypoints: def.waypoints.map((w) => ({ ...w, dx: -w.dx })) } : def;
  return resolvePath(drawn, kind, d.pos, state.timeMs, state.spotX, diskBounds(d, diskParams(config, d).radiusYds, phase, state.losY, config));
}

/**
 * Turn a library entry into absolute waypoints, relative to `origin` (the
 * disk's position right now). Mirroring is decided from `origin` too.
 * Waypoints are clamped into `bounds` so every one is reachable.
 */
export function resolvePath(
  def: PathDef,
  kind: PathKind,
  origin: Vec,
  startMs: number,
  /** The ball's spot across the field: mirrored paths point away from it. */
  spotX: number,
  bounds: Bounds,
): ActivePath {
  const sign = def.mirror ? outsideSign(spotX, origin.x) : 1;
  return {
    kind,
    defId: def.id,
    waypoints: def.waypoints.map((w) => ({
      x: clamp(origin.x + w.dx * sign, bounds.minX, bounds.maxX),
      y: clamp(origin.y + w.dy, bounds.minY, bounds.maxY),
      speed: w.speed ?? 1,
      breakAtMs: w.breakAtMs ?? null,
    })),
    index: 0,
    startMs,
    end: def.end,
    afterCatch: def.afterCatch ?? 'block',
  };
}
