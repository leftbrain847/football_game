/**
 * A pass in the air (`config.next.pu.air`). Every defender breaking on a ball runs to the spot it comes down, even one
 * who gets there after it, so a deep catch is made in front of nobody. Here a man who will be late runs to where the
 * receiver will be once he has it. The men who can be there in time still play the ball. Pure: no roll, no memory.
 */
import type { ResolvedConfig } from '../../config/game';
import { clamp, distance } from '../../math/vec';
import { diskParams } from '../diskParams';
import { goalLineY } from '../field';
import { compareIds, diskOf, type PlayState, type Stone } from '../state';
import type { SteerCommand } from '../steering';
import { tackleReach } from '../yac';
import { meetS } from './pu_pursuit';

/** New commands for the late men among those the policy sends to the ball (nobody else is touched). */
export function overTheTop(state: PlayState, commands: Readonly<Record<string, SteerCommand>>, config: ResolvedConfig): Record<string, SteerCommand> {
  const out: Record<string, SteerCommand> = {};
  const A = config.next.pu.air, ball = state.ball;
  if (!config.next.pu.enabled || !A.enabled || ball.status !== 'inFlight' || ball.lateral || ball.to.y - state.losY < A.minDepthYds) return out;
  const receiver = diskOf(state.disks, ball.targetId);
  if (!receiver) return out;
  const left = Math.max(0, ball.arriveMs - state.timeMs) / 1000;
  const vel = { x: receiver.vel.x * A.afterCatch, y: receiver.vel.y * A.afterCatch };
  // As if he had been running at that speed all along to be at the catch when the ball is.
  const from = { x: ball.to.x - vel.x * left, y: ball.to.y - vel.y * left };
  const late: { d: Stone; cmd: Extract<SteerCommand, { type: 'seek' }>; t: number }[] = [];
  for (const d of state.disks) {
    const cmd = commands[d.id];
    if (d.side !== 'defense' || cmd?.type !== 'seek' || cmd.point.x !== ball.to.x || cmd.point.y !== ball.to.y) continue;
    const speed = diskParams(config, d).maxSpeed * config.defense.speedMultiplier;
    if (distance(d.pos, ball.to) / Math.max(speed, config.defense.pursuit.minSpeed) <= left + A.lateS) continue;
    const t = meetS(d.pos, from, vel, speed, tackleReach(config, receiver, d));
    late.push({ d, cmd, t: Math.max(left, Math.min(config.next.pu.read.horizonS, t ?? config.next.pu.read.horizonS)) });
  }
  late.sort((a, b) => a.t - b.t || compareIds(a.d.id, b.d.id));
  late.forEach(({ d, cmd, t }, i) => {
    out[d.id] = { ...cmd, arrive: false, point: { x: clamp(from.x + vel.x * t, 1, config.sport.field.widthYds - 1), y: Math.min(goalLineY(config.sport), from.y + vel.y * t + (i === 0 ? A.overYds : 0)) } };
  });
  return out;
}
