/**
 * A pass in the air (`config.next.pu.air`). Every defender breaking on a ball runs to the spot it comes down, even one
 * who gets there after it, so a deep catch is made in front of nobody. Here a man who will be too late to contest it
 * runs to where the receiver will be once he has it. The men who can contest it still play the ball, and so does
 * everyone on a ball into the end zone (nothing comes after that catch) or one the receiver has still to break back
 * for. Pure: no roll, no memory.
 */
import type { ResolvedConfig } from '../../config/game';
import { clamp, distance } from '../../math/vec';
import { diskParams } from '../diskParams';
import { goalLineY } from '../field';
import { observedAt } from '../observe';
import { compareIds, diskOf, type PlayState, type Stone } from '../state';
import type { SteerCommand } from '../steering';
import { tackleReach } from '../yac';
import { meetS, pursuitReactMs } from './pu_pursuit';

/** New commands for the late men among those the policy sends to the ball (nobody else is touched). */
export function overTheTop(state: PlayState, commands: Readonly<Record<string, SteerCommand>>, config: ResolvedConfig): Record<string, SteerCommand> {
  const out: Record<string, SteerCommand> = {};
  const A = config.next.pu.air, ball = state.ball, goal = goalLineY(config.sport);
  if (!config.next.pu.enabled || !A.enabled || ball.status !== 'inFlight' || ball.lateral || ball.to.y - state.losY < A.minDepthYds || ball.to.y >= goal) return out;
  const receiver = diskOf(state.disks, ball.targetId);
  if (!receiver) return out;
  const left = Math.max(0, ball.arriveMs - state.timeMs) / 1000;
  // Running on as he is would take him well away from the ball: he has a break left, so his run now says nothing.
  // (Judged on the play as it is, for the whole defense at once; each man's angle below is from his own late view.)
  if (distance({ x: receiver.pos.x + receiver.vel.x * left, y: receiver.pos.y + receiver.vel.y * left }, ball.to) > A.breakYds) return out;
  const late: { d: Stone; cmd: Extract<SteerCommand, { type: 'seek' }>; t: number; x: number; y: number }[] = [];
  for (const d of state.disks) {
    const cmd = commands[d.id];
    if (d.side !== 'defense' || cmd?.type !== 'seek' || cmd.point.x !== ball.to.x || cmd.point.y !== ball.to.y) continue;
    const speed = Math.max(diskParams(config, d).maxSpeed * config.defense.speedMultiplier, config.defense.pursuit.minSpeed);
    if (distance(d.pos, ball.to) - speed * left <= A.contestYds) continue;
    // The receiver's run as this man saw it, at a ball carrier's speed.
    const seen = observedAt(state, pursuitReactMs(d, state, config)).offense.find((o) => o.id === receiver.id) ?? receiver;
    const vel = { x: seen.vel.x * config.yac.carrier.speedFactor, y: seen.vel.y * config.yac.carrier.speedFactor };
    // As if he had been running at that speed all along to be at the catch when the ball is.
    const from = { x: ball.to.x - vel.x * left, y: ball.to.y - vel.y * left };
    const t = Math.max(left, meetS(d.pos, from, vel, speed, tackleReach(config, receiver, d)) ?? config.next.pu.read.horizonS);
    late.push({ d, cmd, t, x: from.x + vel.x * t, y: from.y + vel.y * t });
  }
  // Never underneath the catch: a receiver coming back for the ball turns upfield with it.
  late.sort((a, b) => a.t - b.t || compareIds(a.d.id, b.d.id));
  late.forEach(({ d, cmd, x, y }, i) => {
    out[d.id] = { ...cmd, arrive: false, point: { x: clamp(x, 1, config.sport.field.widthYds - 1), y: Math.min(goal, Math.max(ball.to.y, y) + (i === 0 ? A.overYds : 0)) } };
  });
  return out;
}
