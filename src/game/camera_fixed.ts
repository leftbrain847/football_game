/**
 * The fixed camera (J, 2026-12-21; docs/decisions/camera.md, "One fixed camera"): the one shot every camera preset and
 * every slider number is measured from. It stands the same distance and angle from the ball on every play and in every
 * mode; nothing on the field (the players, their routes, a run or a pass, a lesson) changes its distance, angle or lens.
 * The numbers are the shot J dialed his three zooms on, sideways and upright. What it follows (the ball, the carrier)
 * is still the rig's (`look`), as is the rig's slight turn toward a ball near a sideline.
 * Presentation only. Pure.
 */
import { orbitAbout } from './camera_dial';
import { clampTo, CAM_ADJUST, type CamAdjust } from './camera_adjust';
import { standsClear } from './camera';
import type { CameraConfig } from './config';
import type { FieldSize } from './frame';

type P3 = { x: number; y: number; z: number };

export interface FixedShot {
  /** The camera's distance from the look point (metres) at zoom x1, and how far it looks down (degrees). */
  distM: number;
  elevDeg: number;
  /** The lens: the tangent of half the angle it sees ACROSS the screen, so every phone shows the same width of field. */
  acrossTan: number;
}

export interface FixedCameraConfig {
  landscape: FixedShot;
  portrait: FixedShot;
  /** Width / height from which the screen counts as sideways. */
  landscapeAspect: number;
  /** Near a goal line the camera stands in front of the stands, and the lens opens to keep the players the same size: to at most this (degrees, top to bottom). */
  maxFovDeg: number;
  /** A camera lowered below its own height never stands nearer the grass than this, metres. */
  minEyeM: number;
  /** The stands are looked for every this many metres along the way to the camera. */
  standsStepM: number;
  /**
   * As the ball moves, the way to the camera can meet the next tier of the stands all at once. The camera glides there:
   * time constants (seconds) for coming in and for going back out. A look point that jumps more than `cutM` in a frame
   * (a new line-up) is a cut: no glide.
   */
  glide: { inS: number; outS: number; cutM: number };
}

export const FIXED_CAMERA: FixedCameraConfig = {
  landscape: { distM: 70.2, elevDeg: 24.25, acrossTan: 0.4004 },
  portrait: { distM: 119.4, elevDeg: 41.64, acrossTan: 0.2342 },
  landscapeAspect: 1,
  maxFovDeg: 80,
  minEyeM: 3,
  standsStepM: 0.05,
  glide: { inS: 0.25, outS: 0.6, cutM: 3 },
};

export interface FixedCameraInput {
  /** The rig's shot this frame: what it looks at, and which way it stands from there. */
  shot: { pos: P3; look: P3 };
  /** The camera dial's turn (degrees). */
  yawDeg: number;
  adjust: CamAdjust;
  /** Width / height. */
  aspect: number;
  field: { size: FieldSize; yardM: number };
  /** The last frame's (`held` of its answer) and the seconds since: the camera glides on from there. Absent: at once. */
  from?: { held: FixedCameraHeld; dtS: number } | null;
}

/** What the next frame glides on from: how much of its full distance the camera stood at, and what it looked at. */
export interface FixedCameraHeld { share: number; look: P3 }

/** Where the camera stands and its lens (degrees, top to bottom). */
export function fixedCamera(i: FixedCameraInput, cam: CameraConfig, c: FixedCameraConfig = FIXED_CAMERA): { pos: P3; fovDeg: number; held: FixedCameraHeld } {
  const S = i.aspect >= c.landscapeAspect ? c.landscape : c.portrait;
  const { look } = i.shot;
  const e = (S.elevDeg * Math.PI) / 180;
  const from = orbitAbout(i.shot.pos, look, i.yawDeg);
  const flat = Math.hypot(from.x - look.x, from.z - look.z) || 1;
  const away = { x: (from.x - look.x) / flat, z: (from.z - look.z) / flat };
  const want = S.distM * clampTo(i.adjust.zoom, CAM_ADJUST.zoom.min, CAM_ADJUST.zoom.max);
  const fine = { ...cam, stands: { ...cam.stands, stepM: c.standsStepM } };
  const clear = standsClear(fine, { x: look.x, z: look.z, size: i.field.size, yardM: i.field.yardM }, away, S.elevDeg, want);
  // The lens that keeps the look point's size from nearer; past the widest lens the camera stays back that far instead.
  const tan = S.acrossTan / i.aspect, widest = Math.tan((c.maxFovDeg * Math.PI) / 360);
  let share = Math.min(1, Math.max(clear / want, tan / widest));
  const h = i.from?.held;
  if (i.from && h && Math.hypot(look.x - h.look.x, look.z - h.look.z) <= c.glide.cutM) {
    const t = share < h.share ? c.glide.inS : c.glide.outS;
    share = h.share + (share - h.share) * (1 - Math.exp(-Math.max(0, i.from.dtS) / t));
  }
  const dist = want * share;
  // A lowered camera brought in by the stands (near a goal line) would go under the grass: it stops this far over it.
  const stands = look.y + dist * Math.sin(e), up = Math.max(clampTo(i.adjust.heightM, CAM_ADJUST.height.min, CAM_ADJUST.height.max), Math.min(0, c.minEyeM - stands));
  return {
    pos: { x: look.x + away.x * dist * Math.cos(e), y: stands + up, z: look.z + away.z * dist * Math.cos(e) },
    fovDeg: (Math.atan(tan / share) * 360) / Math.PI,
    held: { share, look: { ...look } },
  };
}
