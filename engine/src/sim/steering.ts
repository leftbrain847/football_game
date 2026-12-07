import type { DiskParams } from '../config/disk';
import type { SimConfig } from '../config/sim';
import { angleDelta, angleOf, approach, clamp, distance, fromAngle, length, type Vec } from '../math/vec';
import * as det from '../math/det';

const HALF_PI = 1.5707963267948966;

/** What a disk is trying to do this tick. */
export type SteerCommand =
  /**
   * Head for `point` at `speed` yd/s; with `arrive`, slow down to stop on it. With `plant`, a reversal (more than 90°
   * off his heading) is a plant and drive, as a defender in coverage (and the ball carrier, `sim.turnCost.carrierPlant`) does it: he brakes along his line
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

/** Desired heading and speed for a command, before accel / turn limits (written to `out`: no object per tick). */
function desire(k: Kinematics, cmd: SteerCommand, params: DiskParams, sim: SimConfig, speed: number, heading: number, out: { heading: number; speed: number }): void {
  if (cmd.type === 'coast') { out.heading = heading; out.speed = speed; return; }
  if (cmd.type === 'stop') { out.heading = heading; out.speed = 0; return; }

  // angleOf(point − pos), without the vector.
  const want = det.atan2(cmd.point.y - k.pos.y, cmd.point.x - k.pos.x);
  const dist = distance(k.pos, cmd.point);
  if (cmd.arrive && dist <= sim.arriveRadiusYds) { out.heading = heading; out.speed = 0; return; }
  let target = Math.min(cmd.speed, params.maxSpeed);
  if (cmd.arrive) target = Math.min(target, Math.sqrt(2 * params.accel * dist));
  if (speed >= sim.restSpeedEpsilon) {
    // Slow into cuts: full speed straight ahead, down to the floor at 90° or more.
    target *= Math.max(sim.cutSpeedFloor, det.cos(angleDelta(heading, want)));
  }
  out.heading = want;
  out.speed = target;
}
/** Scratch for `desire` (read at once by `integrate`, never kept). */
const WANT = { heading: 0, speed: 0 };

/**
 * Advance one disk by `dt` seconds under accel and turn-rate limits
 * (semi-implicit Euler). A disk at rest may face any direction instantly.
 * `heading`, if given, must be `angleOf(k.vel)` (a caller that has it saves working it out again).
 * `agility`: the turn rate a turn's cost in speed reads (`sim.turnCost`); none = this disk pays no turn cost.
 */
export function integrate(k: Kinematics, cmd: SteerCommand, params: DiskParams, sim: SimConfig, dt: number, heading?: number, agility?: number): Kinematics {
  if (cmd.type === 'coast' && length(k.vel) <= params.maxSpeed) {
    return { vel: k.vel, pos: { x: k.pos.x + k.vel.x * dt, y: k.pos.y + k.vel.y * dt } };
  }
  const speed = length(k.vel);
  // `heading`: `angleOf(k.vel)` when the caller already has it.
  const current = heading ?? angleOf(k.vel);
  desire(k, cmd, params, sim, speed, current, WANT);
  const want = WANT;
  if (cmd.type === 'seek' && cmd.plant && speed >= sim.restSpeedEpsilon && Math.abs(angleDelta(current, want.heading)) > HALF_PI) {
    // Plant and drive: brake along his line; once he's down to the free-turn speed he turns at once and drives.
    const braked = Math.max(0, speed - params.accel * sim.plant.brakeFactor * dt);
    if (braked > params.maxSpeed * sim.plant.freeTurnFraction) {
      const vel = braked === 0 ? { x: 0, y: 0 } : fromAngle(current, braked);
      return { vel, pos: { x: k.pos.x + vel.x * dt, y: k.pos.y + vel.y * dt } };
    }
    const vel = braked === 0 ? { x: 0, y: 0 } : fromAngle(want.heading, braked);
    return { vel, pos: { x: k.pos.x + vel.x * dt, y: k.pos.y + vel.y * dt } };
  }
  let nextSpeed = clamp(approach(speed, want.speed, params.accel * dt), 0, params.maxSpeed);
  const turned = speed < sim.restSpeedEpsilon ? 0 : clamp(angleDelta(current, want.heading), -params.turnRate * dt, params.turnRate * dt);
  const next = speed < sim.restSpeedEpsilon ? want.heading : current + turned;
  const tc = sim.turnCost;
  if (tc.enabled && agility !== undefined && turned !== 0) {
    // Momentum (`sim.turnCost`): the angle turned costs speed, less for a more agile man; never past the brake.
    const lost = speed * tc.perRad * Math.abs(turned) * (tc.refTurnRate / agility);
    nextSpeed = Math.max(0, nextSpeed - lost, Math.min(nextSpeed, speed - params.accel * tc.brakeFactor * dt));
  }
  const vel = nextSpeed === 0 ? { x: 0, y: 0 } : fromAngle(next, nextSpeed);
  return { vel, pos: { x: k.pos.x + vel.x * dt, y: k.pos.y + vel.y * dt } };
}
