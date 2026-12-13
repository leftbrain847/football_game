/**
 * Pure helpers for the full-screen "Adjust camera" mode (J, 2026-12-13; src/client/game/camera_adjust.ts): two sliders,
 * zoom and height, over the active preset. The values can be saved into a Custom view (src/game/custom_views.ts). The
 * defaults (zoom 1, height 0) leave the shot exactly as the preset drew it. Presentation only: nothing here reaches the
 * simulation, the replays or any record.
 */
export interface Vec3 { x: number; y: number; z: number }
export interface CamAdjust { zoom: number; heightM: number; /** Where the line of scrimmage sits on the screen, percent up from the bottom (0 bottom .. 100 top). */ losPct: number }

export interface CamAdjustConfig {
  /** Zoom is the camera's distance from its look point as a multiple of the preset's (below 1 = closer in). */
  zoom: { min: number; max: number; step: number };
  /** Height is metres added to the camera's y after the zoom (the look point stays put). */
  height: { min: number; max: number; step: number };
  /** The line-of-scrimmage slider (J, 2026-12-13): the % of the screen's height, up from the bottom, the shot's look point is drawn at. */
  los: { min: number; max: number; step: number; default: number };
  /**
   * The zoom and height sliders keep only the first `sliderFraction` of the range above (min .. min + (max - min) x fraction;
   * J, 2026-12-13: the rest was useless). The range above stays the bound a SAVED value is held to, so an old save above
   * the slider's top still loads and draws as saved.
   */
  sliderFraction: number;
  /** Decimals each value is printed with (the slider's readout and a Custom slot's label). */
  zoomDigits: number;
  heightDigits: number;
  /** The slider readouts' units. */
  zoomPrefix: string;
  heightSuffix: string;
  losSuffix: string;
}

export const CAM_ADJUST: CamAdjustConfig = {
  zoom: { min: 0.1, max: 3, step: 0.01 },
  height: { min: -30, max: 150, step: 0.5 },
  los: { min: 0, max: 100, step: 1, default: 33 },
  sliderFraction: 1 / 3,
  zoomDigits: 2,
  heightDigits: 1,
  zoomPrefix: 'x',
  heightSuffix: ' m',
  losSuffix: '%',
};

export const CAM_ADJUST_DEFAULT: CamAdjust = { zoom: 1, heightM: 0, losPct: CAM_ADJUST.los.default };

/** A slider's range: the first `sliderFraction` of `r` (min .. min + (max - min) x fraction). */
export function sliderRange(r: { min: number; max: number; step: number }, c: CamAdjustConfig = CAM_ADJUST): { min: number; max: number; step: number } {
  return { min: r.min, max: r.min + (r.max - r.min) * c.sliderFraction, step: r.step };
}

/** The value a slider at `t` (0 = its bottom .. 1 = its top) stands for, within its first-third range. */
export function sliderValue(r: { min: number; max: number; step: number }, t: number, c: CamAdjustConfig = CAM_ADJUST): number {
  const s = sliderRange(r, c);
  return s.min + (s.max - s.min) * clampTo(t, 0, 1);
}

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

export const isDefault = (o: CamAdjust): boolean => o.zoom === CAM_ADJUST_DEFAULT.zoom && o.heightM === CAM_ADJUST_DEFAULT.heightM && o.losPct === CAM_ADJUST_DEFAULT.losPct;

/**
 * The projection's vertical offset (added to its element [9], the y-from-z term) that draws the shot's look point (the
 * line of scrimmage) `losPct` % of the screen's height up from the bottom, instead of the middle: the look point's
 * normalized y is 2 x frac - 1, and this term moves it by minus the term.
 */
export function losProjectionShift(losPct: number, c: CamAdjustConfig = CAM_ADJUST): number {
  const frac = clampTo(losPct, c.los.min, c.los.max) / 100;
  return 1 - 2 * frac;
}

/** The zoom as printed above its slider: "x1.23". */
export const zoomText = (zoom: number, c: CamAdjustConfig = CAM_ADJUST): string => `${c.zoomPrefix}${zoom.toFixed(c.zoomDigits)}`;

/** The height as printed above its slider: "12.5 m". */
export const heightText = (heightM: number, c: CamAdjustConfig = CAM_ADJUST): string => `${heightM.toFixed(c.heightDigits)}${c.heightSuffix}`;

/** The line-of-scrimmage value as printed above its slider: "33%". */
export const losText = (losPct: number, c: CamAdjustConfig = CAM_ADJUST): string => `${Math.round(losPct)}${c.losSuffix}`;
