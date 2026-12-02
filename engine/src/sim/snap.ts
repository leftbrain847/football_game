import type { ResolvedConfig } from '../config/game';
import { findPath, pathFor } from '../routes/resolvePath';
import type { Stone, PlayState } from './state';

/**
 * Pre-snap → live. Every receiver starts its route from where it is now,
 * keeping its velocity when `motionCarriesMomentum` is on; the QB starts its
 * slide; the pocket timer starts (it is measured from `snapTimeMs`).
 */
export function snap(state: PlayState, config: ResolvedConfig): PlayState {
  const disks = state.disks.map((d): Stone => {
    if (d.side !== 'offense') return d;
    const vel = config.sim.motionCarriesMomentum ? d.vel : { x: 0, y: 0 };
    const isQb = d.role === 'QB';
    const def = isQb
      ? findPath(config.qbSlides.entries, state.qb.slideId ?? config.qbSlides.defaultSlideId)
      : findPath(config.routes.entries, d.routeId ?? config.routes.defaultRouteId);
    const path = def ? pathFor(d, def, isQb ? 'slide' : 'route', 'live', state, config) : null;
    return { ...d, vel, path };
  });
  return { ...state, phase: 'live', snapTimeMs: state.timeMs, disks, events: [...state.events, { type: 'snap', timeMs: state.timeMs }] };
}
