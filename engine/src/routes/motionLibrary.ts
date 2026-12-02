import type { PathDef } from '../config/path';

export interface MotionLibrary {
  entries: PathDef[];
}

/** Pre-snap motions. Offense disks are confined behind the LOS, so `dy` should be ≤ 0. */
export const DEFAULT_MOTIONS: MotionLibrary = {
  entries: [
    { id: 'jet', label: 'Jet', mirror: true, end: 'stop', waypoints: [{ dx: -16, dy: 0 }] },
    { id: 'shiftOut', label: 'Shift out', mirror: true, end: 'stop', waypoints: [{ dx: 5, dy: 0, speed: 0.5 }] },
    { id: 'shiftIn', label: 'Shift in', mirror: true, end: 'stop', waypoints: [{ dx: -5, dy: 0, speed: 0.5 }] },
    {
      id: 'orbit',
      label: 'Orbit',
      mirror: true,
      end: 'stop',
      waypoints: [{ dx: -3, dy: -2, speed: 0.7 }, { dx: -8, dy: -3, speed: 0.7 }, { dx: -12, dy: -2, speed: 0.7 }],
    },
  ],
};
