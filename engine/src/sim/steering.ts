import type { DiskParams } from '../config/disk';
import type { SimConfig } from '../config/sim';
import { angleDelta, angleOf, approach, clamp, distance, fromAngle, length, type Vec } from '../math/vec';
import * as det from '../math/det';

const HALF_PI = 1.5707963267948966;

/** What a disk is trying to do this tick. */
export type SteerCommand =
  /**
   * Head for `point` at `speed` yd/s; with `arrive`, slow down to stop on it. With `plant`, a reversal (more than 90°
   * off his heading) is a plant and drive, as a defender in coverage does it: he brakes along his line
   * (`sim.plant.brakeFactor`) instead of curving round at his turn rate, and turns at once when slow enough.
   */
  | { type: 'seek'; point: Vec; speed: number; arrive: boolean; plant?: boolean }
  /** Keep the current velocity. */
  | { type: 'coast' }
  /** Brake to a standstill. */
  | { type: 'stop' };

export interface Kinematics {
  pos: Vec;
  vel: Vec;
}

/** Desired heading and speed for a command, before accel / turn limits. */
function desire(k: Kinematics, cmd: SteerCommand, params: DiskParams, sim: SimConfig): { heading: number; speed: number } {
  const speed = length(k.vel);
  const heading = angleOf(k.vel);
  if (cmd.type === 'coast') return { heading, speed };
  if (cmd.type === 'stop') return { heading, speed: 0 };

  const toTarget = { x: cmd.point.x - k.pos.x, y: cmd.point.y - k.pos.y };
  const want = angleOf(toTarget);
  const dist = distance(k.pos, cmd.point);
  if (cmd.arrive && dist <= sim.arriveRadiusYds) return { heading, speed: 0 };
  let target = Math.min(cmd.speed, params.maxSpeed);
  if (cmd.arrive) target = Math.min(target, Math.sqrt(2 * params.accel * dist));
  if (speed >= sim.restSpeedEpsilon) {
    // Slow into cuts: full speed straight ahead, down to the floor at 90° or more.
    target *= Math.max(sim.cutSpeedFloor, det.cos(angleDelta(heading, want)));
  }
  return { heading: want, speed: target };
}

/**
 * Advance one disk by `dt` seconds under accel and turn-rate limits
 * (semi-implicit Euler). A disk at rest may face any direction instantly.
 */
export function integrate(k: Kinematics, cmd: SteerCommand, params: DiskParams, sim: SimConfig, dt: number): Kinematics {
  if (cmd.type === 'coast' && length(k.vel) <= params.maxSpeed) {
    return { vel: k.vel, pos: { x: k.pos.x + k.vel.x * dt, y: k.pos.y + k.vel.y * dt } };
  }
  const speed = length(k.vel);
  const want = desire(k, cmd, params, sim);
  if (cmd.type === 'seek' && cmd.plant && speed >= sim.restSpeedEpsilon && Math.abs(angleDelta(angleOf(k.vel), want.heading)) > HALF_PI) {
    // Plant and drive: brake along his line; once he's down to the free-turn speed he turns at once and drives.
    const braked = Math.max(0, speed - params.accel * sim.plant.brakeFactor * dt);
    if (braked > params.maxSpeed * sim.plant.freeTurnFraction) {
      const vel = braked === 0 ? { x: 0, y: 0 } : fromAngle(angleOf(k.vel), braked);
      return { vel, pos: { x: k.pos.x + vel.x * dt, y: k.pos.y + vel.y * dt } };
    }
    const vel = braked === 0 ? { x: 0, y: 0 } : fromAngle(want.heading, braked);
    return { vel, pos: { x: k.pos.x + vel.x * dt, y: k.pos.y + vel.y * dt } };
  }
  const nextSpeed = clamp(approach(speed, want.speed, params.accel * dt), 0, params.maxSpeed);
  const heading =
    speed < sim.restSpeedEpsilon
      ? want.heading
      : angleOf(k.vel) + clamp(angleDelta(angleOf(k.vel), want.heading), -params.turnRate * dt, params.turnRate * dt);
  const vel = nextSpeed === 0 ? { x: 0, y: 0 } : fromAngle(heading, nextSpeed);
  return { vel, pos: { x: k.pos.x + vel.x * dt, y: k.pos.y + vel.y * dt } };
}
