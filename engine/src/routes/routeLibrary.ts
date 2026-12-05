import type { PathDef } from '../config/path';
import type { LearnedChoice } from '../config/learning';

export interface RouteLibrary {
  /** Route used at the snap by a receiver with none selected (`null` = settle in place). */
  defaultRouteId: string | null;
  entries: PathDef[];
  /**
   * Releases (decision `release`, config/learning.ts; sim/release.ts): on a pass the engine's QB throws, each receiver
   * running a route calls his release at the snap (a `LearnedChoice`: the model's `stem` at `modelWeight`, `stutter` at
   * `otherPrior`, leaned by his own record). The pick is a side draw (`sideDraw`): a `stem` call spends none of the
   * play's rolls and runs the route exactly as before. `stutter`: he holds at the line `holdMs` (the route and its break
   * times start that much later), and when he goes each man defender on him bites with chance `bite.chance` +
   * `bite.perRouteRunning` × his route-running Δ − `bite.perCoverage` × the defender's coverage Δ (0…1, a side draw),
   * stumbling `bite.stumbleMs` (the missed-tackle stun's speed). `enabled: false`: every release a stem, no call.
   */
  release: LearnedChoice & { enabled: boolean; holdMs: number; bite: { chance: number; perRouteRunning: number; perCoverage: number; stumbleMs: number } };
}

/** Receiver routes. `dx > 0` = toward the receiver's sideline, `dy > 0` = downfield. */
export const DEFAULT_ROUTES: RouteLibrary = {
  defaultRouteId: null,
  entries: [
    { id: 'go', label: 'Go', mirror: true, end: 'continue', waypoints: [{ dx: 0, dy: 30 }] },
    { id: 'hitch', label: 'Hitch', mirror: true, end: 'stop', waypoints: [{ dx: 0, dy: 6 }, { dx: 0, dy: 5, speed: 0.4 }] },
    { id: 'slant', label: 'Slant', mirror: true, end: 'continue', waypoints: [{ dx: 0, dy: 2 }, { dx: -6, dy: 8 }] },
    { id: 'out', label: 'Out', mirror: true, end: 'continue', waypoints: [{ dx: 0, dy: 6 }, { dx: 8, dy: 6 }] },
    { id: 'dig', label: 'Dig', mirror: true, end: 'continue', waypoints: [{ dx: 0, dy: 10 }, { dx: -10, dy: 10 }] },
    { id: 'post', label: 'Post', mirror: true, end: 'continue', waypoints: [{ dx: 0, dy: 10 }, { dx: -7, dy: 24 }] },
    { id: 'corner', label: 'Corner', mirror: true, end: 'continue', waypoints: [{ dx: 0, dy: 10 }, { dx: 7, dy: 20 }] },
    { id: 'curl', label: 'Curl', mirror: true, end: 'stop', waypoints: [{ dx: 0, dy: 10 }, { dx: -1, dy: 8, speed: 0.4 }] },
    { id: 'flat', label: 'Flat', mirror: true, end: 'continue', waypoints: [{ dx: 5, dy: 1 }, { dx: 10, dy: 2 }] },
    { id: 'drag', label: 'Drag', mirror: true, end: 'continue', waypoints: [{ dx: 0, dy: 2 }, { dx: -14, dy: 3 }] },
    { id: 'meshDrag', label: 'Mesh drag (high)', mirror: true, end: 'continue', waypoints: [{ dx: 0, dy: 4 }, { dx: -14, dy: 5 }] },
    { id: 'in', label: 'In', mirror: true, end: 'continue', waypoints: [{ dx: 0, dy: 6 }, { dx: -9, dy: 6 }] },
    { id: 'comeback', label: 'Comeback', mirror: true, end: 'stop', waypoints: [{ dx: 0, dy: 14 }, { dx: 3, dy: 11, speed: 0.6 }] },
    { id: 'deepOut', label: 'Deep out', mirror: true, end: 'continue', waypoints: [{ dx: 0, dy: 12 }, { dx: 9, dy: 12 }] },
    { id: 'seam', label: 'Seam', mirror: true, end: 'continue', waypoints: [{ dx: -1, dy: 10 }, { dx: -2, dy: 30 }] },
    { id: 'fade', label: 'Fade', mirror: true, end: 'continue', waypoints: [{ dx: 2, dy: 8 }, { dx: 5, dy: 30 }] },
    {
      id: 'wheel',
      label: 'Wheel',
      mirror: true,
      end: 'continue',
      waypoints: [{ dx: 4, dy: 1 }, { dx: 6, dy: 4 }, { dx: 6, dy: 25 }],
    },
  ],
  // 250 ms at the line (about a yard and a half of route) against a man defender who bites half the time and loses
  // 400 ms at the stun's 0.4 speed (about two yards of separation); zone defenders don't bite. 3 vs 0: 95% stem.
  release: { enabled: true, priorTries: 12, modelWeight: 3, otherPrior: 0, leanPerEpa: 4, maxShift: 2.5, holdMs: 250, bite: { chance: 0.5, perRouteRunning: 0.3, perCoverage: 0.3, stumbleMs: 400 } },
};
