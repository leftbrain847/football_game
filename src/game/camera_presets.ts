/**
 * The camera choices the player sees (J, 2026-12-21; docs/decisions/camera.md): Tight, Medium and Wide, in every
 * gameplay mode. Each is one config object: a base framing (one of the rig's own shots, `CameraMode`) with a zoom,
 * height and line-of-scrimmage position on top, the same three values the Adjust camera sliders set
 * (src/game/camera_adjust.ts). The values are J's, dialed with the phone sideways; both orientations use the same
 * ones. Saved Custom views (src/game/custom_views.ts) keep their own values and take nothing from these.
 * Under the Classic camera style no preset value applies: each choice is one of Classic's own shots (`classic`), drawn as
 * it was before the presets.
 * Presentation only.
 */
import type { CameraMode } from './camera';
import { CAM_ADJUST_DEFAULT, type CamAdjust } from './camera_adjust';
import type { CameraStyle } from './config';

export type CameraPresetId = 'tight' | 'medium' | 'wide';

/** `zoom` x the base shot's distance from its look point, `heightM` added, the look point `losPct` % up the screen. */
export interface CameraPreset extends CamAdjust {
  id: CameraPresetId;
  label: string;
  /** The rig's shot the values sit on. */
  base: CameraMode;
}

export interface CameraPresetsConfig {
  /** In the order the camera button and the C key cycle them. */
  list: readonly CameraPreset[];
  /** A device with nothing stored. */
  default: CameraPresetId;
  /** Oklahoma Run opens on this one, whatever is stored (it always opened on its own framing, the old Auto). */
  drill: CameraPresetId;
  /** A stored choice from before the trio (the old Tight, Wide, Auto) -> the preset it becomes. */
  legacy: Readonly<Record<string, CameraPresetId>>;
  /** Under the Classic camera: the shot of Classic's own each choice is. */
  classic: Readonly<Record<CameraPresetId, CameraMode>>;
}

/** The base shot under all three: the Auto framing. J did not name one, so it is this one value. */
const BASE: CameraMode = 'auto';

export const CAMERA_PRESETS: CameraPresetsConfig = {
  list: [
    { id: 'tight', label: 'Tight', base: BASE, zoom: 0.26, heightM: 1, losPct: 33 },
    { id: 'medium', label: 'Medium', base: BASE, zoom: 0.39, heightM: 1, losPct: 33 },
    { id: 'wide', label: 'Wide', base: BASE, zoom: 0.68, heightM: 1, losPct: 33 },
  ],
  default: 'medium',
  drill: 'medium',
  legacy: { tight: 'tight', wide: 'wide', auto: 'medium' },
  classic: { tight: 'tight', medium: 'auto', wide: 'wide' },
};

export function cameraPreset(id: CameraPresetId, c: CameraPresetsConfig = CAMERA_PRESETS): CameraPreset {
  return c.list.find((p) => p.id === id) ?? c.list.find((p) => p.id === c.default)!;
}

/** A stored value back as a preset id: an id as it is, an old choice by `legacy`, anything else the default. */
export function parseCameraPreset(raw: unknown, c: CameraPresetsConfig = CAMERA_PRESETS): CameraPresetId {
  const now = c.list.find((p) => p.id === raw);
  if (now) return now.id;
  return typeof raw === 'string' && Object.prototype.hasOwnProperty.call(c.legacy, raw) ? c.legacy[raw]! : c.default;
}

/** The preset's zoom, height and line position, as the Adjust camera's values. */
export function presetAdjust(id: CameraPresetId, c: CameraPresetsConfig = CAMERA_PRESETS): CamAdjust {
  const p = cameraPreset(id, c);
  return { zoom: p.zoom, heightM: p.heightM, losPct: p.losPct };
}

/**
 * What a choice draws under this camera style: the rig's shot, and the values on top of it. TV: the preset's base and
 * values. Classic: its own shot, with no preset value (the Adjust camera's defaults, which change nothing).
 */
export function presetFraming(id: CameraPresetId, style: CameraStyle, c: CameraPresetsConfig = CAMERA_PRESETS): { mode: CameraMode; adjust: CamAdjust } {
  if (style === 'classic') return { mode: c.classic[id], adjust: { ...CAM_ADJUST_DEFAULT } };
  return { mode: cameraPreset(id, c).base, adjust: presetAdjust(id, c) };
}

/** The next preset round the cycle. */
export function nextCameraPreset(id: CameraPresetId, c: CameraPresetsConfig = CAMERA_PRESETS): CameraPresetId {
  return c.list[(c.list.findIndex((p) => p.id === id) + 1) % c.list.length]!.id;
}

/** The preset that draws exactly this framing and these values, if any (a Custom slot saved from one reads by its name). */
export function matchingPreset(base: CameraMode, a: CamAdjust, c: CameraPresetsConfig = CAMERA_PRESETS): CameraPreset | null {
  return c.list.find((p) => p.base === base && p.zoom === a.zoom && p.heightM === a.heightM && p.losPct === a.losPct) ?? null;
}
