import type { ResolvedConfig } from '../config/game';
import { distance, type Vec } from '../math/vec';

/**
 * The pursuit angle: where to aim to meet a runner at `pos` moving at `vel`,
 * running at `speed`. Aim where he'll be by the time we could get there,
 * refined `defense.pursuit.iterations` times, scaled by `defense.pursuitLead`
 * (0 = chase him where he is).
 */
export function pursuitPoint(from: Vec, pos: Vec, vel: Vec, speed: number, config: ResolvedConfig): Vec {
  const lead = config.defense.pursuitLead;
  const p = config.defense.pursuit;
  let point = pos;
  for (let i = 0; i < p.iterations; i++) {
    const t = (distance(from, point) / Math.max(speed, p.minSpeed)) * lead;
    point = { x: pos.x + vel.x * t, y: pos.y + vel.y * t };
  }
  return point;
}
