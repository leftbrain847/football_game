/**
 * The view flip: the engine plays every snap in the offense's own frame (yards, `x` across from the offense's left
 * sideline, `y` downfield from its own end line, attacking +y). The 3D field is fixed in metres (3d_engine's frame:
 * origin at the centre, long axis on z, goal line A at -z). Team 0 attacks goal B (+z), team 1 goal A (-z), so the
 * stadium stays put and the camera, which always sits behind the offense, goes to the other end.
 */
import type { Team } from '../../engine/src';

export interface FieldSize {
  /** Sideline to sideline, in yards. */
  widthYds: number;
  /** End line to end line (both end zones included), in yards. */
  totalYds: number;
}

export interface World {
  x: number;
  y: number;
  z: number;
}

/** +1 when the offense attacks +z (team 0), -1 when it attacks -z (team 1). */
export const attackSign = (offense: Team): 1 | -1 => (offense === 0 ? 1 : -1);

/**
 * A point in the offense's frame (yards, plus a height in yards) in world metres. Facing +z the offense's left is
 * world +x (three.js is right-handed), so its x runs the other way.
 */
export function toWorld(p: { x: number; y: number }, heightYds: number, offense: Team, size: FieldSize, yardM: number): World {
  const s = attackSign(offense);
  return { x: -s * (p.x - size.widthYds / 2) * yardM, y: heightYds * yardM, z: s * (p.y - size.totalYds / 2) * yardM };
}

/** The other way: a world point back to the offense's frame (yards). */
export function fromWorld(w: { x: number; z: number }, offense: Team, size: FieldSize, yardM: number): { x: number; y: number } {
  const s = attackSign(offense);
  return { x: size.widthYds / 2 - (s * w.x) / yardM, y: size.totalYds / 2 + (s * w.z) / yardM };
}

/**
 * An engine facing (radians: 0 = toward the offense's right sideline, π/2 = downfield) as a three.js yaw
 * (`rotation.y`, turning a model's +z forward).
 */
export function yawOf(facing: number, offense: Team): number {
  const yaw = Math.atan2(-Math.cos(facing), Math.sin(facing));
  return offense === 0 ? yaw : yaw + Math.PI;
}

/** A spot in whole yards to the goal, never on a goal line: a ball half a foot out is at the 1, not the 0. */
export const wholeSpot = (yardsToGoal: number, lengthYds: number): number => Math.min(Math.round(lengthYds) - 1, Math.max(1, Math.round(yardsToGoal)));

/** "Ball on": yards to the goal as the field reads them, from the offense's side (`OWN 25`, `50`, `OPP 34`), on a field `lengthYds` long. */
export function ballOn(yardsToGoal: number, own: string, theirs: string, lengthYds = 100): string {
  const y = wholeSpot(yardsToGoal, lengthYds), mid = lengthYds / 2;
  if (y === mid) return String(mid);
  return y < mid ? `${theirs} ${y}` : `${own} ${Math.round(lengthYds) - y}`;
}

/** "1st & 10", "3rd & 2", "2nd & Goal", "4th & inches". */
export function downAndDistance(down: number, distance: number, yardsToGoal: number): string {
  const nth = ['1st', '2nd', '3rd', '4th'][down - 1] ?? `${down}th`;
  const togo = distance >= yardsToGoal ? 'Goal' : distance < 1 ? 'inches' : String(Math.round(distance));
  return `${nth} & ${togo}`;
}

/** The ball at the line before the snap: `behindYds` back from the line of scrimmage (it sits on the ground behind it). */
export interface LineUpBallConfig { behindYds: number }
export const DEFAULT_LINE_UP_BALL: LineUpBallConfig = { behindYds: 0.15 };

/**
 * Where the ball is drawn when a line-up forms (yd, the view's frame): on the engine's spot, `spotX` on the line of
 * scrimmage, which is where the last play's dead ball was spotted (J, 2026-12-19: the ball shows the spot, the pile
 * isn't slid onto it). Pure.
 */
export function lineUpBall(v: { spotX: number; losY: number }, c: LineUpBallConfig = DEFAULT_LINE_UP_BALL): { x: number; y: number } {
  return { x: v.spotX, y: v.losY - c.behindYds };
}
