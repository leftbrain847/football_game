/**
 * Turning the camera. Since 2026-12-31 a swipe on open field does it (J: "I want the cam dial gone and swipe overtaking
 * it"; `swipeYaw`): there is no dial on the screen, and everything below about the turn itself stands.
 *
 * The camera dial, as it was (J, 2026-12-12: "during passing, the non-dominant hand needs a camera dial"; docs/decisions/camera.md).
 * A ring the thumb turns round its centre, before and after the snap: the camera goes round the play the same way the
 * thumb goes (clockwise on the screen, the field turns clockwise), on the vertical through the point the camera looks
 * at, so whatever the camera frames stays framed. The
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
  /** Degrees the camera turns per pixel a swipe goes sideways: to the right, the field turns clockwise (as the run stick does before the snap). */
  swipeDegPerPx: number;
  /** Degrees the camera turns per degree the thumb goes round the dial. */
  gain: number;
  /** A thumb this close to the dial's centre (px) turns nothing (the angle there jumps). */
  deadPx: number;
  /**
   * J (2026-12-22): a tap is the field's (a receiver's routes before the snap, a pass after it), a swipe turns the
   * camera. A thumb that has moved this far (px) is a swipe: tap to throw's own slop, so
   * whatever is no tap is a turn.
   */
  swipePx: number;
  /**
   * A thumb still down when a hold would throw a bullet is holding still only if it has moved no more than this (px).
   * More is a slow turn: it turns the camera and throws nothing.
   */
  stillPx: number;
  /** A press that moves at most this far (px) and lifts within `tapMs` is a tap (`dialTapped`). The screen no longer squares the camera on one (J, 2026-12-22: "drop tap to straighten"). */
  tapMovePx: number;
  tapMs: number;
  /** A yaw this small (degrees) is square: the camera is left as the rig put it. */
  squareDeg: number;
  /**
   * Where the rig's own place is already past the stands as measured from the look point (the rig measures from the
   * ball), a turn lets the camera keep that much extra only near square, gone by this many degrees: from there on a
   * turned camera never sits past its turned clearance, and just off square nothing jumps.
   */
  pastStandsFadeDeg: number;
}

export const DEFAULT_CAMERA_DIAL: CameraDialConfig = {
  maxYawDeg: 60,
  swipeDegPerPx: 0.3,
  gain: 1,
  deadPx: 8,
  swipePx: 14,
  stillPx: 4,
  tapMovePx: 8,
  tapMs: 300,
  squareDeg: 0.01,
  pastStandsFadeDeg: 15,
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

/** The camera's yaw (degrees) after a swipe went `dxPx` sideways (right: clockwise), held within ±`maxYawDeg`. Up and down turn nothing. */
export const swipeYaw = (yawDeg: number, dxPx: number, c: CameraDialConfig = DEFAULT_CAMERA_DIAL): number =>
  Math.min(c.maxYawDeg, Math.max(-c.maxYawDeg, yawDeg + dxPx * c.swipeDegPerPx));

/** A press on the dial that barely moved and lifted quickly. The screen has not used it since 2026-12-22 (it squared the camera). */
export const dialTapped = (heldMs: number, movedPx: number, c: CameraDialConfig = DEFAULT_CAMERA_DIAL): boolean => movedPx <= c.tapMovePx && heldMs <= c.tapMs;

type P3 = { x: number; y: number; z: number };

/** `pos` taken `yawDeg` round the vertical through `look` (positive: anticlockwise seen from above, so the field turns clockwise on the screen). */
export function orbitAbout(pos: P3, look: P3, yawDeg: number): P3 {
  const a = (yawDeg * Math.PI) / 180, cs = Math.cos(a), sn = Math.sin(a);
  const dx = pos.x - look.x, dz = pos.z - look.z;
  return { x: look.x + dx * cs + dz * sn, y: pos.y, z: look.z - dx * sn + dz * cs };
}

/**
 * A stick's direction on the screen (x right, y up: the way a run or defense stick reads its thumb) as a direction on
 * the field (the offense's frame), with the camera turned `yawDeg`: the field shows turned that way on the screen
 * (clockwise for positive), so screen up is the field's up turned back the other way. Stick up is up on the screen.
 * Square (under `squareDeg`), `v` itself.
 */
export function screenToField(v: Vec, yawDeg: number, c: CameraDialConfig = DEFAULT_CAMERA_DIAL): Vec {
  if (Math.abs(yawDeg) < c.squareDeg) return v;
  const a = (yawDeg * Math.PI) / 180, cs = Math.cos(a), sn = Math.sin(a);
  return { x: v.x * cs - v.y * sn, y: v.x * sn + v.y * cs };
}

/**
 * The run or defense stick's heading with the camera turned: its thumb direction (`heading`, already field-up) turned
 * by `screenToField`; a thumb in the dead zone (`knob` within `deadZonePx`) keeps the stick's own resting heading (a
 * run stick's is straight downfield, whatever the camera).
 */
export function stickHeading(st: { heading: Vec; knob: Vec }, deadZonePx: number, yawDeg: number, c: CameraDialConfig = DEFAULT_CAMERA_DIAL): Vec {
  return Math.hypot(st.knob.x, st.knob.y) <= deadZonePx ? st.heading : screenToField(st.heading, yawDeg, c);
}

/**
 * A stick sample in screen terms (x right, y down, as the pocket stick reads it) turned so that what it moves on the
 * field is up on the screen (`screenToField`). Square, `s` itself.
 */
export function screenSampleToField<S extends { x: number; y: number }>(s: S, yawDeg: number, c: CameraDialConfig = DEFAULT_CAMERA_DIAL): S {
  if (Math.abs(yawDeg) < c.squareDeg) return s;
  const f = screenToField({ x: s.x, y: -s.y }, yawDeg, c);
  return { ...s, x: f.x, y: -f.y };
}

/**
 * The camera's place with the dial's turn: the rig's shot (`pos` looking at `look`) taken `yawDeg` round, then brought
 * in along its line of sight to the turned way's clearance (`standsClear` from the look point; Classic has no stands
 * model), keeping near square only whatever the rig's own place already had past it (`pastStandsFadeDeg`). Square
 * (under `squareDeg`): the rig's own place, untouched.
 */
export function dialedPos(shot: { pos: P3; look: P3 }, yawDeg: number, cam: CameraConfig, field: { size: FieldSize; yardM: number }, c: CameraDialConfig = DEFAULT_CAMERA_DIAL): P3 {
  if (Math.abs(yawDeg) < c.squareDeg) return shot.pos;
  const p = orbitAbout(shot.pos, shot.look, yawDeg);
  const dx = p.x - shot.look.x, dy = p.y - shot.look.y, dz = p.z - shot.look.z;
  const flat = Math.hypot(dx, dz), dist = Math.hypot(flat, dy);
  if (flat < 1e-6 || dist < 1e-6) return p;
  const elevDeg = (Math.atan2(dy, flat) * 180) / Math.PI;
  const at = { x: shot.look.x, z: shot.look.z, size: field.size, yardM: field.yardM };
  // The rig cleared the stands from the ball, not from the point it looks at, so its own place may already read as
  // past them from here (`square` under `dist`; square 0: the stands right at the look point). That extra is kept
  // only near square, fading out by `pastStandsFadeDeg`: a turn just off square moves nothing, and past the fade the
  // turned camera is never farther than the turned way's clearance (`turned`).
  const clear = (x: number, z: number) => standsClear(cam, at, { x: x / flat, z: z / flat }, elevDeg, dist);
  const square = clear(shot.pos.x - shot.look.x, shot.pos.z - shot.look.z), turned = clear(dx, dz);
  const keep = Math.max(0, 1 - Math.abs(yawDeg) / Math.max(1e-6, c.pastStandsFadeDeg));
  const d = Math.min(dist, turned + Math.max(0, dist - square) * keep);
  const k = d / dist;
  return { x: shot.look.x + dx * k, y: shot.look.y + dy * k, z: shot.look.z + dz * k };
}
