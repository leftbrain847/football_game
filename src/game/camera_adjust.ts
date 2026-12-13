/**
 * Pure helpers for the full-screen "Adjust camera" mode (J, 2026-12-13; src/client/game/camera_adjust.ts): two sliders,
 * zoom and height, over the active preset. The values can be saved into a Custom view (src/game/custom_views.ts). The
 * defaults (zoom 1, height 0) leave the shot exactly as the preset drew it. Presentation only: nothing here reaches the
 * simulation, the replays or any record.
 */
export interface Vec3 { x: number; y: number; z: number }
export interface CamAdjust { zoom: number; heightM: number }

export interface CamAdjustConfig {
  /** Zoom is the camera's distance from its look point as a multiple of the preset's (below 1 = closer in). */
  zoom: { min: number; max: number; step: number };
  /** Height is metres added to the camera's y after the zoom (the look point stays put). */
  height: { min: number; max: number; step: number };
  /** Decimals each value is printed with (the slider's readout and a Custom slot's label). */
  zoomDigits: number;
  heightDigits: number;
  /** The slider readouts' units. */
  zoomPrefix: string;
  heightSuffix: string;
}

export const CAM_ADJUST: CamAdjustConfig = {
  zoom: { min: 0.1, max: 3, step: 0.01 },
  height: { min: -30, max: 150, step: 0.5 },
  zoomDigits: 2,
  heightDigits: 1,
  zoomPrefix: 'x',
  heightSuffix: ' m',
};

export const CAM_ADJUST_DEFAULT: CamAdjust = { zoom: 1, heightM: 0 };

export function clampTo(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.min(max, Math.max(min, v));
}

/** The shot's camera moved along its line of sight to `zoom` x the distance, then raised by `heightM`. Defaults: unchanged. */
export function overrideCamera(pos: Vec3, look: Vec3, o: CamAdjust, c: CamAdjustConfig = CAM_ADJUST): Vec3 {
  const z = clampTo(o.zoom, c.zoom.min, c.zoom.max);
  const h = clampTo(o.heightM, c.height.min, c.height.max);
  return { x: look.x + (pos.x - look.x) * z, y: look.y + (pos.y - look.y) * z + h, z: look.z + (pos.z - look.z) * z };
}

export const isDefault = (o: CamAdjust): boolean => o.zoom === CAM_ADJUST_DEFAULT.zoom && o.heightM === CAM_ADJUST_DEFAULT.heightM;

/** The zoom as printed above its slider: "x1.23". */
export const zoomText = (zoom: number, c: CamAdjustConfig = CAM_ADJUST): string => `${c.zoomPrefix}${zoom.toFixed(c.zoomDigits)}`;

/** The height as printed above its slider: "12.5 m". */
export const heightText = (heightM: number, c: CamAdjustConfig = CAM_ADJUST): string => `${heightM.toFixed(c.heightDigits)}${c.heightSuffix}`;
