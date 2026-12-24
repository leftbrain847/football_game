import type { DiskParams } from '../config/disk';
import type { SimConfig } from '../config/sim';
import { distance, type Vec } from '../math/vec';
import type { ActivePath } from './state';
import type { SteerCommand } from './steering';
import { soldPoint } from './next/mn_breaks';

export interface PathStep {
  path: ActivePath;
  command: SteerCommand;
}

const breakReady = (path: ActivePath, i: number, timeMs: number): boolean => {
  const at = path.waypoints[i]?.breakAtMs ?? null;
  return at === null || timeMs - path.startMs >= at;
};

/**
 * Advance past reached waypoints and produce the steering command for the
 * current one. Until a waypoint's break time the disk keeps its heading.
 * `sellLastYds`: how far short of his break a stem with a lean (`sellYds`) starts it.
 */
export function followPath(path: ActivePath, pos: Vec, timeMs: number, params: DiskParams, sim: SimConfig, sellLastYds = 0): PathStep {
  // A stutter release: he holds at the line first.
  if (path.holdUntilMs !== undefined && timeMs < path.holdUntilMs) return { path, command: { type: 'stop' } };
  let index = path.index;
  while (index < path.waypoints.length && breakReady(path, index, timeMs)) {
    const wp = path.waypoints[index];
    if (!wp || distance(pos, !path.sellYds ? wp : soldPoint(path, index, wp, pos, sellLastYds)) > sim.arriveRadiusYds) break;
    index++;
  }
  const next = index === path.index ? path : { ...path, index };
  const wp = next.waypoints[index];
  if (!wp) return { path: next, command: next.end === 'stop' ? { type: 'stop' } : { type: 'coast' } };
  if (!breakReady(next, index, timeMs)) return { path: next, command: { type: 'coast' } };
  const to = !next.sellYds ? wp : soldPoint(next, index, wp, pos, sellLastYds);
  const isLast = index === next.waypoints.length - 1;
  return {
    path: next,
    command: { type: 'seek', point: { x: to.x, y: to.y }, speed: params.maxSpeed * wp.speed, arrive: isLast && next.end === 'stop' },
  };
}
