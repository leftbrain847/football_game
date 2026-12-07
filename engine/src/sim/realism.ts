/**
 * Run realism (J, 2026-12-06, UAT knobs, all off by default): a defender breaking down before contact
 * (`defense.breakdown`) and tiring on a long run (`sim.fatigue`). Leverage pursuit is in `pursuit.ts`, the arm
 * tackle's slow in `yac.ts`, a turn's cost in `steering.ts`.
 */
import type { ResolvedConfig } from '../config/game';
import * as det from '../math/det';
import { diskParams } from './diskParams';
import type { PlayState, Stone } from './state';
import type { SteerCommand } from './steering';

/** The most a breakdown takes off his asked speed. */
const MAX_SLOW = 0.9;

/**
 * Breaking down (`defense.breakdown`): an engine-run defender's seek on the carrier, slowed and squared up as he
 * closes from in front or the side: he gives up closing for holding his depth on the carrier's line. Anything else (off, no carrier, behind him, out of range) is `cmd` itself.
 */
export function breakdownCommand(state: PlayState, d: Stone, cmd: SteerCommand | undefined, config: ResolvedConfig): SteerCommand | undefined {
  const B = config.defense.breakdown;
  if (B.strength <= 0 || cmd?.type !== 'seek' || d.side !== 'defense' || !state.yac || d.block) return cmd;
  const c = state.disks.find((x) => x.id === state.yac!.carrierId);
  if (!c) return cmd;
  const ox = d.pos.x - c.pos.x, oy = d.pos.y - c.pos.y;
  const gap = det.hypot(ox, oy);
  if (gap >= B.rangeYds) return cmd;
  // Behind him (chasing): no breakdown, he runs on.
  if (c.vel.x * ox + c.vel.y * oy < 0) return cmd;
  const k = 1 - gap / B.rangeYds;
  const slow = Math.min(MAX_SLOW, B.strength * B.slowShare * k);
  const sq = Math.min(1, B.strength * B.squareShare * k);
  // Square: hold his depth and slide onto the carrier's line where he'll be in `mirrorS` (he lets him come to him).
  const mirror = { x: c.pos.x + c.vel.x * B.mirrorS, y: d.pos.y };
  const point = { x: cmd.point.x + (mirror.x - cmd.point.x) * sq, y: cmd.point.y + (mirror.y - cmd.point.y) * sq };
  return { ...cmd, point, speed: cmd.speed * (1 - slow) };
}

/** Fatigue (`sim.fatigue`): his top speed's factor this tick, once the ball is carried; 1 when off. */
export function fatigueFactor(state: PlayState, d: Stone, config: ResolvedConfig): number {
  const F = config.sim.fatigue;
  if (F.strength <= 0 || !state.yac) return 1;
  const over = (d.fullRunYds ?? 0) - F.freeYds;
  return over > 0 ? 1 - Math.min(F.maxLoss, F.strength * F.perYd * over) : 1;
}

/** Fatigue's count: `next` with the yards he ran this tick added when he ran at `fullShare` of his top speed or more. */
export function countRun(before: Stone, next: Stone, config: ResolvedConfig): Stone {
  const F = config.sim.fatigue;
  if (F.strength <= 0) return next;
  const speed = det.hypot(next.vel.x, next.vel.y);
  if (speed < F.fullShare * diskParams(config, before).maxSpeed) return next;
  return { ...next, fullRunYds: (before.fullRunYds ?? 0) + det.hypot(next.pos.x - before.pos.x, next.pos.y - before.pos.y) };
}
