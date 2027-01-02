import { anyRunOf, lineUpUnder } from './next/mq_runs';
import type { ResolvedConfig } from '../config/game';
import { findPath, pathFor } from '../routes/resolvePath';
import { canRun } from './ratings';
import { expandPlay } from './playbook';
import type { PlayerInput } from './inputs';
import { applyLineCall, clearProtection, releaseKept } from './next/ps_line';
import { isReceiver, type Stone, type PlayState } from './state';

const isRunner = (d: Stone | undefined): d is Stone => !!d && isReceiver(d);

export interface PresnapInputResult {
  state: PlayState;
  hike: boolean;
}

/** Why a pre-snap route or motion change is refused. */
export type PresnapRefusal = 'unknown_disk' | 'not_a_receiver' | 'unknown_route' | 'route_not_in_tree' | 'unknown_motion';

export type PresnapCheck = { ok: true } | { ok: false; reason: PresnapRefusal };

const OK: PresnapCheck = { ok: true };
const refuse = (reason: PresnapRefusal): PresnapCheck => ({ ok: false, reason });

/**
 * Whether `setRoute` would take effect: the disk exists and may run routes
 * (an eligible receiver), and the route (null clears it) is a known one in
 * the disk's route tree. The one source of truth for `applyPresnapInputs`.
 */
export function canSetRoute(state: PlayState, diskId: string, routeId: string | null, config: ResolvedConfig): PresnapCheck {
  const disk = state.disks.find((d) => d.id === diskId);
  if (!disk) return refuse('unknown_disk');
  if (!isRunner(disk)) return refuse('not_a_receiver');
  if (routeId === null) return OK;
  if (!findPath(config.routes.entries, routeId)) return refuse('unknown_route');
  if (!canRun(disk, routeId)) return refuse('route_not_in_tree');
  return OK;
}

/** Whether `setMotion` would take effect: an eligible receiver and a known motion (null clears it). */
export function canSetMotion(state: PlayState, diskId: string, motionId: string | null, config: ResolvedConfig): PresnapCheck {
  const disk = state.disks.find((d) => d.id === diskId);
  if (!disk) return refuse('unknown_disk');
  if (!isRunner(disk)) return refuse('not_a_receiver');
  if (motionId !== null && !findPath(config.motions.entries, motionId)) return refuse('unknown_motion');
  return OK;
}

function updateDisk(state: PlayState, id: string, f: (d: Stone) => Stone): PlayState {
  return { ...state, disks: state.disks.map((d) => (d.id === id ? f(d) : d)) };
}

/**
 * Apply pre-snap inputs in order. Inputs naming an unknown disk, route,
 * motion or slide are ignored. A motion starts immediately from the disk's
 * current position; clearing it lets the disk brake to a stop.
 */
export function applyPresnapInputs(state: PlayState, inputs: readonly PlayerInput[], config: ResolvedConfig): PresnapInputResult {
  let s = state;
  let hike = false;
  for (const input of inputs) {
    switch (input.type) {
      case 'setRoute': {
        if (!canSetRoute(s, input.diskId, input.routeId, config).ok) break;
        s = releaseKept(updateDisk(s, input.diskId, (d) => ({ ...d, routeId: input.routeId })), input.diskId);
        break;
      }
      case 'setMotion': {
        if (!canSetMotion(s, input.diskId, input.motionId, config).ok) break;
        const disk = s.disks.find((d) => d.id === input.diskId)!;
        const def = findPath(config.motions.entries, input.motionId);
        const path = def ? pathFor(disk, def, 'motion', s.phase, s, config) : null;
        s = updateDisk(s, disk.id, (d) => ({ ...d, motionId: input.motionId, path }));
        break;
      }
      case 'setQbSlide': {
        if (input.slideId !== null && !findPath(config.qbSlides.entries, input.slideId)) break;
        s = { ...s, qb: { ...s.qb, slideId: input.slideId } };
        break;
      }
      case 'setRun': {
        if (input.runId === null) s = { ...s, call: s.call.type === 'pass' ? s.call : { type: 'pass' } };
        else if (anyRunOf(config, input.runId)) s = { ...s, call: { type: 'run', runId: input.runId, dir: input.dir === -1 ? -1 : 1, ...(input.carrierId !== undefined ? { carrierId: input.carrierId } : {}) } };
        // Next gameplay: a sneak lines the quarterback up under center, any other call puts him back.
        if (config.next.mq.enabled) s = lineUpUnder(s, s.call, config);
        break;
      }
      case 'callPlay': {
        const play = expandPlay(s, input.playId, config);
        if (!play) break;
        s = applyPresnapInputs(clearProtection(s), play.inputs, config).state;
        s = { ...s, call: play.call.type === 'run' && input.carrierId !== undefined ? { ...play.call, carrierId: input.carrierId } : play.call, playId: input.playId };
        if (config.next.mq.enabled) s = lineUpUnder(s, s.call, config);
        break;
      }
      case 'lineCall':
        s = applyLineCall(s, input, config);
        break;
      case 'snap':
        hike = true;
        break;
      case 'throw':
      case 'throwAway':
      case 'steer':
      case 'tick':
        break;
    }
  }
  return { state: s, hike };
}
