/**
 * Draws a camera's look point (the line of scrimmage) `losPct` % up the screen instead of at the middle (J, 2026-12-13;
 * pure shift in src/game/camera_adjust.ts `losProjectionShift`). Call after `updateProjectionMatrix` each frame; the
 * inverse follows, so taps and screen points agree. `weight` (0..1) scales the shift from the middle (1: all of it);
 * the replay's Close-up fades it out so a face stays centred.
 */
import { losProjectionShift } from '../../game/camera_adjust';

export function applyLosShift(camera: any, losPct: number, weight = 1): void {
  camera.projectionMatrix.elements[9] += losProjectionShift(losPct) * weight;
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
}
