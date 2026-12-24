/**
 * How an engine-run carrier picks his way through the chase (`config.next.pu.vision`). He weighs a fan of ways to run:
 * for each, how far he gets before the first free defender can meet him, counting the time a man running the wrong way
 * needs to turn. So a defense that has overrun the ball leaves a cutback, and he takes it. Pure: no roll.
 */
import type { ResolvedConfig } from '../../config/game';
import * as det from '../../math/det';
import { angleDelta, angleOf, distance, type Vec } from '../../math/vec';
import { diskParams } from '../diskParams';
import { goalLineY } from '../field';
import { ratingDelta } from '../ratings';
import type { PlayState, Stone } from '../state';
import { engagementOf, lineActive } from '../trenches';
import { sizeOf } from '../collide';
import { tackleReach } from '../yac';
import { meetS } from './pu_pursuit';

const HALF_PI = 1.5707963267948966;

/** Where he heads this tick (a point `yac.carrier.lookaheadYds` along his way), or `null` when the feature is off. */
export function visionAim(c: Stone, state: PlayState, config: ResolvedConfig): Vec | null {
  const V = config.next.pu.vision;
  if (!config.next.pu.enabled || !V.enabled || V.waysEachSide < 0) return null;
  const now = state.timeMs;
  const line = lineActive(state) ? state.line : null;
  const speed = diskParams(config, c).maxSpeed * (state.yac?.kind === 'run' ? config.yac.carrier.runSpeedFactor : config.yac.carrier.speedFactor);
  const horizon = V.horizonS;
  const sight = Math.max(0, V.sightYds * (1 + V.sightPerAwareness * ratingDelta(c, 'awareness', config.ratings)));
  const threats: { at: Vec; speed: number; reach: number; heading: number | null }[] = [];
  for (const d of state.disks) {
    if (d.side !== 'defense' || d.dormant || (d.block && d.block.untilMs > now) || (d.stunUntilMs !== null && d.stunUntilMs > now) || engagementOf(line, d.id) || distance(d.pos, c.pos) > sight) continue;
    threats.push({
      at: d.pos,
      heading: det.hypot(d.vel.x, d.vel.y) > V.movingYps ? angleOf(d.vel) : null,
      speed: diskParams(config, d).maxSpeed * config.defense.speedMultiplier,
      reach: tackleReach(config, c, d) + V.roomYds,
    });
  }
  const edge = sizeOf(config, c) + V.edgeYds, width = config.sport.field.widthYds, goal = goalLineY(config.sport) - c.pos.y;
  const moving = det.hypot(c.vel.x, c.vel.y) > V.movingYps;
  const heading = moving ? angleOf(c.vel) : HALF_PI;
  let best = HALF_PI, most = Number.NEGATIVE_INFINITY;
  for (let i = 0; i <= 2 * V.waysEachSide; i++) {
    // From straight upfield outward, so a tie goes to the straighter way.
    const step = i === 0 ? 0 : (Math.ceil(i / 2) * V.spreadRad) / V.waysEachSide;
    const a = HALF_PI + (i % 2 === 1 ? step : -step);
    const vel = { x: speed * det.cos(a), y: speed * det.sin(a) };
    // The sideline is a tackler too.
    const out = vel.x > 0 ? (width - edge - c.pos.x) / vel.x : vel.x < 0 ? (c.pos.x - edge) / -vel.x : horizon;
    let free = Math.min(horizon, Math.max(0, out)), square = 0;
    for (const t of threats) {
      const m = meetS(t.at, c.pos, vel, t.speed, t.reach);
      if (m === null || m >= free) continue;
      // A man already on him from behind has his try whichever way he goes: he runs on from him and reads the others.
      if (m === 0 && (t.at.x - c.pos.x) * vel.x + (t.at.y - c.pos.y) * vel.y <= 0) continue;
      // Running the wrong way, he has to turn first.
      const turn = m > 0 && t.heading !== null ? Math.abs(angleDelta(t.heading, det.atan2(c.pos.y + vel.y * m - t.at.y, c.pos.x + vel.x * m - t.at.x))) : 0;
      const at = m + V.wrongWaySPerRad * turn;
      if (at >= free) continue;
      free = at;
      // How squarely he is met: 1 = by a man straight in his way, 0 = from the side or behind.
      const fx = t.at.x - (c.pos.x + vel.x * m), fy = t.at.y - (c.pos.y + vel.y * m), far = det.hypot(fx, fy);
      square = far > 0 ? Math.max(0, (fx * vel.x + fy * vel.y) / (far * speed)) : 1;
    }
    const gain = Math.min(goal, vel.y * free);
    // Over the goal line first, it doesn't matter how he is met.
    const scores = gain >= goal;
    const value = gain + (free >= horizon || scores ? V.freeYds * (vel.y / speed) : 0) - (scores ? 0 : V.squareYds * square) - V.turnYdsPerRad * Math.abs(angleDelta(heading, a));
    if (value > most + 1e-9) (most = value), (best = a);
  }
  const k = config.yac.carrier.lookaheadYds;
  return { x: c.pos.x + k * det.cos(best), y: c.pos.y + k * det.sin(best) };
}
