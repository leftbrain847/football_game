import type { PathDef } from '../config/path';

export interface QbSlideLibrary {
  /** Slide used when none is selected (`null` = hold). */
  defaultSlideId: string | null;
  entries: PathDef[];
}

/** QB post-snap movement. Not mirrored: `dx < 0` is always toward the left sideline. */
export const DEFAULT_QB_SLIDES: QbSlideLibrary = {
  defaultSlideId: 'drop',
  entries: [
    { id: 'drop', label: 'Drop', mirror: false, end: 'stop', waypoints: [{ dx: 0, dy: -2, speed: 0.6 }] },
    { id: 'bootLeft', label: 'Boot left', mirror: false, end: 'stop', waypoints: [{ dx: -1.5, dy: -1.5, speed: 0.6 }, { dx: -7, dy: -2.5, speed: 0.8 }] },
    { id: 'bootRight', label: 'Boot right', mirror: false, end: 'stop', waypoints: [{ dx: 1.5, dy: -1.5, speed: 0.6 }, { dx: 7, dy: -2.5, speed: 0.8 }] },
    { id: 'hold', label: 'Hold', mirror: false, end: 'stop', waypoints: [] },
    { id: 'slideLeft', label: 'Slide left', mirror: false, end: 'stop', waypoints: [{ dx: -4, dy: 0, speed: 0.6 }] },
    { id: 'slideRight', label: 'Slide right', mirror: false, end: 'stop', waypoints: [{ dx: 4, dy: 0, speed: 0.6 }] },
  ],
};
