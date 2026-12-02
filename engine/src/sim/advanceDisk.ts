import { angleOf, length } from '../math/vec';
import type { ResolvedConfig } from '../config/game';
import { applyLos, reflectFieldEdges } from './boundaries';
import { diskParams } from './diskParams';
import { ratingFactor } from './ratings';
import { followPath } from './pathFollow';
import type { Stone, Phase } from './state';
import { integrate, type SteerCommand } from './steering';

const STOP: SteerCommand = { type: 'stop' };

/**
 * One tick of movement for one disk: follow its own path (or `command`
 * when given), then field edges and LOS rules. Offense movement depends only
 * on the disk itself, which is what makes receiver projection exact.
 */
export function advanceDisk(
  disk: Stone,
  config: ResolvedConfig,
  phase: Phase,
  losY: number,
  timeMs: number,
  command?: SteerCommand,
  speedScale = 1,
  turnScale = 1,
): Stone {
  const base = diskParams(config, disk);
  // Route running sharpens cuts on a route (exactly 1 for a neutral player, so projections stay exact).
  const turn = turnScale * (disk.path?.kind === 'route' && !command ? ratingFactor(disk, 'routeRunning', config.ratings.effects.routeRunning, config.ratings) : 1);
  const params = speedScale === 1 && turn === 1 ? base : { ...base, maxSpeed: base.maxSpeed * speedScale, turnRate: base.turnRate * turn };
  let path = disk.path;
  let cmd = command ?? STOP;
  if (!command && path) ({ path, command: cmd } = followPath(path, disk.pos, timeMs, params, config.sim));
  const dt = config.sim.tickMs / 1000;
  const moved = reflectFieldEdges(integrate(disk, cmd, params, config.sim, dt), params.radiusYds, config);
  const { pos, vel, crossedLos } = applyLos(moved, disk, params.radiusYds, phase, losY, config);
  const facing = length(vel) > config.sim.restSpeedEpsilon ? angleOf(vel) : disk.facing;
  return { ...disk, pos, vel, path, crossedLos, facing };
}

/** Where an offense disk will be after `ticks` more live ticks, starting at `timeMs`. */
export function projectDisk(disk: Stone, config: ResolvedConfig, losY: number, timeMs: number, ticks: number): Stone {
  return trajectory(disk, config, losY, timeMs).at(ticks);
}

/** An offense disk's future, tick by tick, computed lazily and once: `at(n)` = the disk after `n` live ticks. */
export interface Trajectory {
  at(ticks: number): Stone;
}

export function trajectory(disk: Stone, config: ResolvedConfig, losY: number, timeMs: number): Trajectory {
  const steps: Stone[] = [disk];
  return {
    at(ticks) {
      let d = steps[steps.length - 1] ?? disk;
      while (steps.length <= ticks) {
        d = advanceDisk(d, config, 'live', losY, timeMs + (steps.length - 1) * config.sim.tickMs);
        steps.push(d);
      }
      return steps[ticks] ?? d;
    },
  };
}
