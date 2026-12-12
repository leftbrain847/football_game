/**
 * The camera dial (J, 2026-12-12: "during passing, the non-dominant hand needs a camera dial"; docs/decisions/camera.md).
 * A ring the thumb turns round its centre, before and after the snap: the camera goes round the play the same way the
 * thumb goes (clockwise on the screen, the field turns clockwise), on the vertical through the point the camera looks
 * at, so whatever the camera frames stays framed. A tap on the dial puts the camera back square behind the play. The
 * turn is held within `maxYawDeg` either way; turned, the camera is brought in along its line of sight where the
 * stands would be in its way (`standsClear`, the camera interface).
 *
 * Pure: screen px are CSS px, y down; world metres, y up (the stage's).
 */
import type { Vec } from '../../engine/src';
import type { FieldSize } from './frame';
import type { CameraConfig } from './config';
import { standsClear } from './camera';

export interface CameraDialConfig {
  /** How far round the camera can go either way from square behind the play, degrees. */
  maxYawDeg: number;
  /** Degrees the camera turns per degree the thumb goes round the dial. */
  gain: number;
  /** A thumb this close to the dial's centre (px) turns nothing (the angle there jumps). */
  deadPx: number;
  /** A press that moves at most this far (px) and lifts within `tapMs` is a tap: square behind the play again. */
  tapMovePx: number;
  tapMs: number;
  /** A yaw this small (degrees) is square: the camera is left as the rig put it. */
  squareDeg: number;
}

export const DEFAULT_CAMERA_DIAL: CameraDialConfig = {
  maxYawDeg: 60,
  gain: 1,
  deadPx: 8,
  tapMovePx: 8,
  tapMs: 300,
  squareDeg: 0.01,
};

/** How far the thumb went round `centre` from `prev` to `now`, radians, clockwise on the screen positive (y down); 0 near the centre. */
export function dialTurnRad(prev: Vec, now: Vec, centre: Vec, c: CameraDialConfig = DEFAULT_CAMERA_DIAL): number {
  const near = (p: Vec) => Math.hypot(p.x - centre.x, p.y - centre.y) < c.deadPx;
  if (near(prev) || near(now)) return 0;
  let d = Math.atan2(now.y - centre.y, now.x - centre.x) - Math.atan2(prev.y - centre.y, prev.x - centre.x);
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d <= -Math.PI) d += 2 * Math.PI;
  return d;
}

/** The camera's yaw (degrees) after the thumb turned `turnRad` round the dial: times `gain`, held within ±`maxYawDeg`. */
export function turnYaw(yawDeg: number, turnRad: number, c: CameraDialConfig = DEFAULT_CAMERA_DIAL): number {
  const next = yawDeg + ((turnRad * 180) / Math.PI) * c.gain;
  return Math.min(c.maxYawDeg, Math.max(-c.maxYawDeg, next));
}

/** A press on the dial that barely moved and lifted quickly: put the camera square again. */
export const dialTapped = (heldMs: number, movedPx: number, c: CameraDialConfig = DEFAULT_CAMERA_DIAL): boolean => movedPx <= c.tapMovePx && heldMs <= c.tapMs;

type P3 = { x: number; y: number; z: number };

/** `pos` taken `yawDeg` round the vertical through `look` (positive: anticlockwise seen from above, so the field turns clockwise on the screen). */
export function orbitAbout(pos: P3, look: P3, yawDeg: number): P3 {
  const a = (yawDeg * Math.PI) / 180, cs = Math.cos(a), sn = Math.sin(a);
  const dx = pos.x - look.x, dz = pos.z - look.z;
  return { x: look.x + dx * cs + dz * sn, y: pos.y, z: look.z - dx * sn + dz * cs };
}

/**
 * The camera's place with the dial's turn: the rig's shot (`pos` looking at `look`) taken `yawDeg` round, then brought
 * in along its line of sight to stay in front of the stands (`standsClear`; Classic has no stands model). Square (under
 * `squareDeg`): the rig's own place, untouched.
 */
export function dialedPos(shot: { pos: P3; look: P3 }, yawDeg: number, cam: CameraConfig, field: { size: FieldSize; yardM: number }, c: CameraDialConfig = DEFAULT_CAMERA_DIAL): P3 {
  if (Math.abs(yawDeg) < c.squareDeg) return shot.pos;
  const p = orbitAbout(shot.pos, shot.look, yawDeg);
  const dx = p.x - shot.look.x, dy = p.y - shot.look.y, dz = p.z - shot.look.z;
  const flat = Math.hypot(dx, dz), dist = Math.hypot(flat, dy);
  if (flat < 1e-6 || dist < 1e-6) return p;
  const elevDeg = (Math.atan2(dy, flat) * 180) / Math.PI;
  const d = standsClear(cam, { x: shot.look.x, z: shot.look.z, size: field.size, yardM: field.yardM }, { x: dx / flat, z: dz / flat }, elevDeg, dist);
  const k = d / dist;
  return { x: shot.look.x + dx * k, y: shot.look.y + dy * k, z: shot.look.z + dz * k };
}
