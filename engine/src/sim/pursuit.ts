import type { ResolvedConfig } from '../config/game';
import { distance, type Vec } from '../math/vec';

/**
 * The pursuit angle: where to aim to meet a runner at `pos` moving at `vel`,
 * running at `speed`. Aim where he'll be by the time we could get there,
 * refined `defense.pursuit.iterations` times, scaled by `defense.pursuitLead`
 * (0 = chase him where he is). `carried`: the runner carries the ball after a catch or handoff, where leverage
 * pursuit (`defense.pursuit.leverage`) applies when on (the offense always runs toward +y).
 */
export function pursuitPoint(from: Vec, pos: Vec, vel: Vec, speed: number, config: ResolvedConfig, carried = false): Vec {
  const p = config.defense.pursuit;
  const lead = config.defense.pursuitLead;
  let point = pos;
  for (let i = 0; i < p.iterations; i++) {
    const t = (distance(from, point) / Math.max(speed, p.minSpeed)) * lead;
    point = { x: pos.x + vel.x * t, y: pos.y + vel.y * t };
  }
  const L = p.leverage;
  if (!carried || L.strength <= 0) return point;
  // Leverage: give up part of the lead across the field (don't overrun his line, so a cutback meets you) and take a
  // deeper angle, between him and the goal he runs at (the ball kept in front).
  const give = Math.min(1, L.strength * L.lateralShare);
  return { x: point.x - (point.x - pos.x) * give, y: point.y + L.strength * L.deepYds };
}
