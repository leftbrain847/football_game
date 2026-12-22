/**
 * The camera choices the player sees (J, 2026-12-21; docs/decisions/camera.md): Tight, Medium and Wide, in every
 * gameplay mode. Each is one config object: a base (the fixed camera, src/game/camera_fixed.ts) with a zoom,
 * height and line-of-scrimmage position on top, the same three values the Adjust camera sliders set
 * (src/game/camera_adjust.ts). The values are J's, dialed with the phone sideways; both orientations use the same
 * ones. Saved Custom views (src/game/custom_views.ts) keep their own values and take nothing from these.
 * Under the Classic camera style no preset value applies: each choice is one of Classic's own shots (`classic`), drawn as
 * it was before the presets.
 * Presentation only.
 */
import { CAMERA_MODES, type CameraMode } from './camera';
import { CAM_ADJUST_DEFAULT, type CamAdjust } from './camera_adjust';
import type { CameraStyle } from './config';

export type CameraPresetId = 'tight' | 'medium' | 'wide';

/** What a view is drawn from: the fixed camera (src/game/camera_fixed.ts), or one of the rig's own shots (an old Custom view, Classic). */
export const VIEW_BASES = ['fixed', ...CAMERA_MODES] as const;
export type ViewBase = (typeof VIEW_BASES)[number];

/** `zoom` x the base shot's distance from its look point, `heightM` added, the look point `losPct` % up the screen. */
export interface CameraPreset extends CamAdjust {
  id: CameraPresetId;
  label: string;
  /** The shot the values sit on. */
  base: ViewBase;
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

/**
 * The one reference every slider number is measured from: the fixed camera. J (2026-12-21) did not want a number to mean
 * something else depending on the camera picked when he opened the sliders, nor on the play: the rig's Auto framing (the
 * base for a few hours that day) refits its lens and place to the men and routes on the field, so x0.39 was a wide shot
 * in the first lesson and a close one on a full formation.
 */
const BASE: ViewBase = 'fixed';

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
export function presetFraming(id: CameraPresetId, style: CameraStyle, c: CameraPresetsConfig = CAMERA_PRESETS): { mode: ViewBase; adjust: CamAdjust } {
  if (style === 'classic') return { mode: c.classic[id], adjust: { ...CAM_ADJUST_DEFAULT } };
  return { mode: cameraPreset(id, c).base, adjust: presetAdjust(id, c) };
}

/**
 * Where the Adjust camera opens: always on the one reference (`BASE`), so x0.39 is the same shot whichever view was
 * picked. A Custom view saved on an old Tight or Wide has numbers measured from that shot, which would mislead here, so
 * the sliders open on the default preset instead; the slot keeps drawing as saved until it is saved over. Classic keeps
 * its own shots.
 */
export function adjustFrom(mode: ViewBase, adjust: CamAdjust, style: CameraStyle, c: CameraPresetsConfig = CAMERA_PRESETS): { mode: ViewBase; adjust: CamAdjust } {
  if (style === 'classic' || mode === BASE) return { mode, adjust };
  return { mode: BASE, adjust: presetAdjust(c.default, c) };
}

/**
 * What a Custom view is drawn from under TV. One dialed with the sliders over the Auto framing was dialed in the same
 * numbers as the presets, so it is drawn on the fixed camera too: the same number, the same picture. An untouched Auto,
 * Tight or Wide view (no slider moved) keeps the rig's own shot. Classic: as saved.
 */
export function viewBase(mode: ViewBase, adjust: CamAdjust, style: CameraStyle): ViewBase {
  if (style === 'classic') return mode === 'fixed' ? 'auto' : mode;
  return mode === 'auto' && (adjust.zoom !== CAM_ADJUST_DEFAULT.zoom || adjust.heightM !== CAM_ADJUST_DEFAULT.heightM || adjust.losPct !== CAM_ADJUST_DEFAULT.losPct) ? BASE : mode;
}

/** The next preset round the cycle. */
export function nextCameraPreset(id: CameraPresetId, c: CameraPresetsConfig = CAMERA_PRESETS): CameraPresetId {
  return c.list[(c.list.findIndex((p) => p.id === id) + 1) % c.list.length]!.id;
}

/** The preset that draws exactly this framing and these values, if any (a Custom slot saved from one reads by its name). */
export function matchingPreset(base: ViewBase, a: CamAdjust, c: CameraPresetsConfig = CAMERA_PRESETS): CameraPreset | null {
  return c.list.find((p) => p.base === base && p.zoom === a.zoom && p.heightM === a.heightM && p.losPct === a.losPct) ?? null;
}
