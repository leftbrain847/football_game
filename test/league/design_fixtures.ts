import { newDesign, type PlayDesign } from '../../src/league/adapt/design';
import { FORESTERS } from '../realism/plays';

/** The Foresters concept (test/realism/plays.ts) drawn by hand on the starter formation: every route as points. */
export function forestersDesign(id = 'user.1'): PlayDesign {
  const d = newDesign(id, 'pass', 'Hand-drawn Foresters');
  // Starter: X (left, on the line), Z (right, off), TE (right, on), H (left slot), RB.
  const bySlot = ['X', 'Z', 'Y', 'H', 'RB'] as const;
  d.men = d.men.map((m, i) => {
    const r = FORESTERS.routes[bySlot[i]!]!, side = m.at.x < 0 ? -1 : 1;
    return { ...m, route: { kind: 'drawn', end: r.end, points: r.waypoints.map((w) => ({ x: m.at.x + w.dx * side, y: m.at.y + w.dy })) } };
  });
  d.pass.reads = [1, 3, 2, 0, 4];
  return d;
}
