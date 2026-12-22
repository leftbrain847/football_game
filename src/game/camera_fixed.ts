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
  /** The stands are looked for every this many metres along the way to the camera (fine, so it glides as the ball moves). */
  standsStepM: number;
}

export const FIXED_CAMERA: FixedCameraConfig = {
  landscape: { distM: 70.2, elevDeg: 24.25, acrossTan: 0.4004 },
  portrait: { distM: 119.4, elevDeg: 41.64, acrossTan: 0.2342 },
  landscapeAspect: 1,
  maxFovDeg: 80,
  standsStepM: 0.05,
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
}

/** Where the camera stands and its lens (degrees, top to bottom). */
export function fixedCamera(i: FixedCameraInput, cam: CameraConfig, c: FixedCameraConfig = FIXED_CAMERA): { pos: P3; fovDeg: number } {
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
  const dist = Math.min(want, Math.max(clear, (want * tan) / widest));
  const up = clampTo(i.adjust.heightM, CAM_ADJUST.height.min, CAM_ADJUST.height.max);
  return {
    pos: { x: look.x + away.x * dist * Math.cos(e), y: look.y + dist * Math.sin(e) + up, z: look.z + away.z * dist * Math.cos(e) },
    fovDeg: (Math.atan((tan * want) / dist) * 360) / Math.PI,
  };
}
