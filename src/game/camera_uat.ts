/**
 * TEMP-UAT (J, 2026-12-13): pure helpers for the Camera UAT panel (src/client/game/camera_uat.ts). J drives the
 * camera's zoom and height by hand and reads the live numbers back, to hand over new Wide / Tight preset values.
 * Nothing here is read unless the panel is used: the defaults (zoom 1, height 0) leave the shot untouched.
 */
export interface Vec3 { x: number; y: number; z: number }
export interface CamUat { zoom: number; heightM: number }

export const CAM_UAT: {
  zoom: { min: number; max: number; fine: number; coarse: number };
  height: { min: number; max: number; fine: number; coarse: number };
  digits: number;
} = {
  // zoom is the camera's distance from its look point, as a multiple of the preset's (below 1 = closer in).
  zoom: { min: 0.1, max: 3, fine: 0.01, coarse: 0.1 },
  // height is metres added to the camera's y after the zoom (the look point stays put).
  height: { min: -30, max: 150, fine: 0.5, coarse: 5 },
  digits: 2,
};

export const CAM_UAT_DEFAULT: CamUat = { zoom: 1, heightM: 0 };

export function clampTo(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.min(max, Math.max(min, v));
}

/** `v` stepped by `delta` and held in range; rounded to the step's own decimals so 0.1 + 0.1 + 0.1 reads 0.3. */
export function stepValue(v: number, delta: number, min: number, max: number): number {
  const places = Math.max(0, -Math.floor(Math.log10(Math.abs(delta) || 1)));
  return Number(clampTo(v + delta, min, max).toFixed(places + 1));
}

/** The shot's camera moved along its line of sight to `zoom` x the distance, then raised by `heightM`. Defaults: unchanged. */
export function overrideCamera(pos: Vec3, look: Vec3, o: CamUat): Vec3 {
  const z = clampTo(o.zoom, CAM_UAT.zoom.min, CAM_UAT.zoom.max);
  return { x: look.x + (pos.x - look.x) * z, y: look.y + (pos.y - look.y) * z + o.heightM, z: look.z + (pos.z - look.z) * z };
}

export const isDefault = (o: CamUat): boolean => o.zoom === CAM_UAT_DEFAULT.zoom && o.heightM === CAM_UAT_DEFAULT.heightM;

export interface CamReadout {
  preset: string;
  orientation: 'landscape' | 'portrait';
  width: number;
  height: number;
  pos: Vec3;
  look: Vec3;
  fov: number;
  zoom: number;
  heightM: number;
}

export const orientationOf = (w: number, h: number): 'landscape' | 'portrait' => (w >= h ? 'landscape' : 'portrait');

const n = (v: number): string => v.toFixed(CAM_UAT.digits);
const v3 = (p: Vec3): string => `${n(p.x)}, ${n(p.y)}, ${n(p.z)}`;

/** The panel's lines, one per row. */
export function readoutLines(r: CamReadout): string[] {
  return [
    `view ${r.preset} ${r.orientation} ${r.width}x${r.height}`,
    `pos  ${v3(r.pos)}`,
    `look ${v3(r.look)}`,
    `fov  ${n(r.fov)}  zoom x${n(r.zoom)}  up ${n(r.heightM)} m`,
  ];
}

/** One plain-text line for the clipboard: everything J needs to hand back as a preset. */
export function copyLine(r: CamReadout): string {
  return `camera ${r.preset} ${r.orientation} ${r.width}x${r.height} pos=${v3(r.pos)} look=${v3(r.look)} fov=${n(r.fov)} zoom=${n(r.zoom)} heightM=${n(r.heightM)}`;
}
