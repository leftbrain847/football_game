import type { ResolvedConfig } from '../config/game';
import { findPath, pathFor } from '../routes/resolvePath';
import { canRun } from './ratings';
import { expandPlay } from './playbook';
import type { PlayerInput } from './inputs';
import { isReceiver, type Stone, type PlayState } from './state';

const isRunner = (d: Stone | undefined): d is Stone => !!d && isReceiver(d);

export interface PresnapInputResult {
  state: PlayState;
  hike: boolean;
}

function updateDisk(state: PlayState, id: string, f: (d: Stone) => Stone): PlayState {
  return { ...state, disks: state.disks.map((d) => (d.id === id ? f(d) : d)) };
}

/**
 * Apply pre-snap inputs in order. Inputs naming an unknown disk, route,
 * motion or slide are ignored. A motion starts immediately from the disk's
 * current position; clearing it lets the disk brake to a stop.
 */
export function applyPresnapInputs(state: PlayState, inputs: PlayerInput[], config: ResolvedConfig): PresnapInputResult {
  let s = state;
  let hike = false;
  for (const input of inputs) {
    switch (input.type) {
      case 'setRoute': {
        const disk = s.disks.find((d) => d.id === input.diskId);
        if (!isRunner(disk)) break;
        if (input.routeId !== null && (!findPath(config.routes.entries, input.routeId) || !canRun(disk, input.routeId))) break;
        s = updateDisk(s, disk.id, (d) => ({ ...d, routeId: input.routeId }));
        break;
      }
      case 'setMotion': {
        const disk = s.disks.find((d) => d.id === input.diskId);
        if (!isRunner(disk)) break;
        const def = findPath(config.motions.entries, input.motionId);
        if (input.motionId !== null && !def) break;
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
        else if (config.run.plays.some((p) => p.id === input.runId)) s = { ...s, call: { type: 'run', runId: input.runId, dir: input.dir === -1 ? -1 : 1, ...(input.carrierId !== undefined ? { carrierId: input.carrierId } : {}) } };
        break;
      }
      case 'callPlay': {
        const play = expandPlay(s, input.playId, config);
        if (!play) break;
        s = applyPresnapInputs(s, play.inputs, config).state;
        s = { ...s, call: play.call.type === 'run' && input.carrierId !== undefined ? { ...play.call, carrierId: input.carrierId } : play.call, playId: input.playId };
        break;
      }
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
