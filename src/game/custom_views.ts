/**
 * The player's saved camera views (J, 2026-12-11; docs/decisions/camera.md): three slots, Custom 1, 2 and 3. A slot
 * keeps the camera as it was dialed when saved: its base (`ViewBase`: the fixed camera, or an old save's Tight, Wide or Auto), the camera dial's
 * turn and the zoom, height and line position (optional: a save from before has none, which reads as zoom 1, height 0).
 * Picked like any other view. A slot takes nothing from the camera presets (src/game/camera_presets.ts): it holds its
 * own values. The Classic style stays as it is.
 *
 * Presentation only: nothing here reaches the simulation, the replays or any record. Pure; stored by
 * src/client/game/custom_views.ts. Everything read back is checked (`parseCustomViews`): a broken, old or out of range
 * value becomes an empty slot or a turn held within the dial's range, never a crash.
 */
import { CAMERA_PRESETS, matchingPreset, VIEW_BASES, type CameraPresetId, type ViewBase } from './camera_presets';
import { DEFAULT_CAMERA_DIAL, type CameraDialConfig } from './camera_dial';
import { CAM_ADJUST, CAM_ADJUST_DEFAULT, clampTo, heightText, losText, zoomText, type CamAdjust } from './camera_adjust';

export interface CustomViewsConfig {
  /** The slots' names, in order; their count is the number of slots (J: three). */
  labels: readonly string[];
  /** What an empty slot reads as (it cannot be picked). */
  emptyLabel: string;
  /** The save button's word on an empty slot, and on a used one (the save replaces what was there). */
  saveLabel: string;
  overwriteLabel: string;
  /** How a slot's camera choice reads in its description. */
  modeLabels: Record<ViewBase, string>;
  /** A turn this small (degrees) reads as square. */
  squareDeg: number;
  /** Saved turns are kept to this many decimal places (a stored value stays short and exact). */
  yawDecimals: number;
  /** localStorage key, and the shape's version inside it (another version reads as nothing saved). */
  key: string;
  version: number;
}

export const CUSTOM_VIEWS: CustomViewsConfig = {
  labels: ['Custom 1', 'Custom 2', 'Custom 3'],
  emptyLabel: 'Empty',
  saveLabel: 'Save to',
  overwriteLabel: 'Overwrite',
  modeLabels: { tight: 'Tight', wide: 'Wide', auto: 'Auto', fixed: 'Fixed' },
  squareDeg: 0.5,
  yawDecimals: 1,
  key: 'football-game.camera-custom.v1',
  version: 1,
};

/**
 * One saved view: the camera choice and the dial's turn (degrees, `camera_dial.ts`'s sign), and the Adjust camera's
 * zoom, height and line-of-scrimmage position. `zoom`, `heightM` and `losPct` are kept only when they differ from the
 * defaults (1, 0 and 33); read them with `viewAdjust`. An old save has no `losPct`: it loads with the default.
 */
export interface CustomView { mode: ViewBase; yawDeg: number; zoom?: number; heightM?: number; losPct?: number; /** Saved with the seconds dial on its lock: every snap in this view starts locked (./presnap_camera.ts `HOLD_LOCK`). */ lock?: true }

/** A view's zoom and height, the defaults (the shot unchanged) where it has none or there is no view. */
export function viewAdjust(view: CustomView | null): CamAdjust {
  return { zoom: view?.zoom ?? CAM_ADJUST_DEFAULT.zoom, heightM: view?.heightM ?? CAM_ADJUST_DEFAULT.heightM, losPct: view?.losPct ?? CAM_ADJUST_DEFAULT.losPct };
}

/** A stored zoom or height held in its range; missing or not a number: the default (the field stays out of the view). */
function adjustField(v: unknown, key: 'zoom' | 'heightM' | 'losPct'): number | undefined {
  if (typeof v !== 'number' || !Number.isFinite(v)) return undefined;
  // The bound is the full range, not the sliders' first third: an old save above the slider's top still loads as saved.
  const r = key === 'zoom' ? CAM_ADJUST.zoom : key === 'heightM' ? CAM_ADJUST.height : CAM_ADJUST.los;
  const held = clampTo(v, r.min, r.max);
  const k = 1 / r.step;
  const rounded = Math.round(held * k) / k;
  const out = rounded === 0 ? 0 : rounded;
  return out === CAM_ADJUST_DEFAULT[key] ? undefined : out;
}

/** The slots (null: empty) and which one is picked now (null: one of the standard views). */
export interface CustomViews { slots: (CustomView | null)[]; pick: number | null }

/** Nothing saved: every slot empty, none picked. */
export function emptyCustomViews(c: CustomViewsConfig = CUSTOM_VIEWS): CustomViews {
  return { slots: c.labels.map(() => null), pick: null };
}

/** A turn held within the dial's range and rounded to `yawDecimals`; anything not a finite number: null. */
export function clampYaw(yaw: unknown, dial: CameraDialConfig = DEFAULT_CAMERA_DIAL, c: CustomViewsConfig = CUSTOM_VIEWS): number | null {
  if (typeof yaw !== 'number' || !Number.isFinite(yaw)) return null;
  const held = Math.min(dial.maxYawDeg, Math.max(-dial.maxYawDeg, yaw));
  const k = 10 ** c.yawDecimals;
  const r = Math.round(held * k) / k;
  return r === 0 ? 0 : r; // never -0
}

/** One stored slot back as a view; anything broken: null (empty). */
export function parseCustomView(raw: unknown, dial: CameraDialConfig = DEFAULT_CAMERA_DIAL, c: CustomViewsConfig = CUSTOM_VIEWS): CustomView | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (!(VIEW_BASES as readonly unknown[]).includes(r['mode'])) return null;
  const yawDeg = clampYaw(r['yawDeg'], dial, c);
  if (yawDeg === null) return null;
  const zoom = adjustField(r['zoom'], 'zoom');
  const heightM = adjustField(r['heightM'], 'heightM');
  const losPct = adjustField(r['losPct'], 'losPct');
  return { mode: r['mode'] as ViewBase, yawDeg, ...(zoom === undefined ? {} : { zoom }), ...(heightM === undefined ? {} : { heightM }), ...(losPct === undefined ? {} : { losPct }), ...(r['lock'] === true ? { lock: true as const } : {}) };
}

/**
 * The stored value back as slots: another version or shape, nothing saved; each slot checked on its own (a broken one
 * is empty, the others kept); the pick kept only if it names a used slot.
 */
export function parseCustomViews(raw: unknown, dial: CameraDialConfig = DEFAULT_CAMERA_DIAL, c: CustomViewsConfig = CUSTOM_VIEWS): CustomViews {
  const none = emptyCustomViews(c);
  if (!raw || typeof raw !== 'object') return none;
  const r = raw as Record<string, unknown>;
  if (r['v'] !== c.version || !Array.isArray(r['slots'])) return none;
  const stored = r['slots'] as unknown[];
  const slots = c.labels.map((_, i) => parseCustomView(stored[i], dial, c));
  const p = r['pick'];
  const pick = typeof p === 'number' && Number.isInteger(p) && p >= 0 && p < slots.length && slots[p] ? p : null;
  return { slots, pick };
}

/** The value to store (`parseCustomViews` reads it back the same). */
export function storedCustomViews(v: CustomViews, c: CustomViewsConfig = CUSTOM_VIEWS): { v: number; slots: (CustomView | null)[]; pick: number | null } {
  return { v: c.version, slots: v.slots, pick: v.pick };
}

/**
 * The camera as dialed now saved into slot `i` (replacing whatever it held) and picked. A slot out of range or a
 * broken turn changes nothing.
 */
export function saveCustomView(v: CustomViews, i: number, now: { mode: ViewBase; yawDeg: number; zoom?: number; heightM?: number; losPct?: number; lock?: boolean }, dial: CameraDialConfig = DEFAULT_CAMERA_DIAL, c: CustomViewsConfig = CUSTOM_VIEWS): CustomViews {
  if (!Number.isInteger(i) || i < 0 || i >= v.slots.length) return v;
  const view = parseCustomView(now, dial, c);
  if (!view) return v;
  const slots = v.slots.slice();
  slots[i] = view;
  return { slots, pick: i };
}

/** Slot `i` picked, if it holds a view (an empty slot cannot be picked: nothing changes). */
export function pickCustomView(v: CustomViews, i: number): CustomViews {
  return v.slots[i] ? { ...v, pick: i } : v;
}

/** One of the standard views picked: no slot is. */
export function pickStandardView(v: CustomViews): CustomViews {
  return v.pick === null ? v : { ...v, pick: null };
}

/** The picked view, if a slot is picked. */
export function pickedView(v: CustomViews): CustomView | null {
  return v.pick === null ? null : v.slots[v.pick] ?? null;
}

/** A slot as the player reads it: what it holds ("Wide · +30°", "Auto · square · x0.80 · 12.5 m") or `emptyLabel`. */
export function describeCustomView(view: CustomView | null, c: CustomViewsConfig = CUSTOM_VIEWS): string {
  if (!view) return c.emptyLabel;
  const turn = Math.abs(view.yawDeg) < c.squareDeg ? 'square' : `${view.yawDeg > 0 ? '+' : '−'}${Math.round(Math.abs(view.yawDeg))}°`;
  const a = viewAdjust(view);
  const extra = [...(a.zoom === CAM_ADJUST_DEFAULT.zoom ? [] : [zoomText(a.zoom)]), ...(a.heightM === CAM_ADJUST_DEFAULT.heightM ? [] : [heightText(a.heightM)]), ...(a.losPct === CAM_ADJUST_DEFAULT.losPct ? [] : [`LOS ${losText(a.losPct)}`]), ...(view.lock ? ['locked'] : [])];
  // A slot saved from a preset untouched reads by the preset's name and zoom ("Tight · square · x0.26"), so it isn't
  // mistaken for a slot holding the rig's own shot of that name ("Tight · square").
  const preset = matchingPreset(view.mode, a);
  if (preset) return `${preset.label} · ${turn} · ${zoomText(preset.zoom)}${view.lock ? ' · locked' : ''}`;
  // The Auto framing is no longer a choice the player sees: a zoomed slot on it, or any on the fixed camera, reads by its values alone.
  const word = view.mode === 'fixed' || (view.mode === 'auto' && a.zoom !== CAM_ADJUST_DEFAULT.zoom) ? [] : [c.modeLabels[view.mode]];
  return [...word, turn, ...extra].join(' · ');
}

/** The save button's words for slot `i`: "Save to Custom 1" while empty, "Overwrite Custom 1" once used. */
export function saveButtonLabel(v: CustomViews, i: number, c: CustomViewsConfig = CUSTOM_VIEWS): string {
  return `${v.slots[i] ? c.overwriteLabel : c.saveLabel} ${c.labels[i] ?? ''}`.trim();
}

/** A view the HUD button and the C key step through: a camera preset, or a used slot. */
export type ViewStep = { kind: 'mode'; mode: CameraPresetId } | { kind: 'custom'; slot: number };

/**
 * The next view round the cycle: the presets (Tight → Medium → Wide), then each used slot in order, then Tight again.
 * Empty slots are skipped; with none used, the cycle is the presets alone.
 */
export function nextView(mode: CameraPresetId, v: CustomViews): ViewStep {
  const order: ViewStep[] = [...CAMERA_PRESETS.list.map((p): ViewStep => ({ kind: 'mode', mode: p.id })), ...v.slots.flatMap((s, i): ViewStep[] => (s ? [{ kind: 'custom', slot: i }] : []))];
  const at = v.pick !== null && v.slots[v.pick] ? order.findIndex((s) => s.kind === 'custom' && s.slot === v.pick) : order.findIndex((s) => s.kind === 'mode' && s.mode === mode);
  return order[(at + 1) % order.length]!;
}

/**
 * The camera a game opens with: the stored pick's choice and turn, or the stored standard choice square. A guided run
 * (the tutorial, play reps: `square`) always opens square on the standard choice; the stored pick is ignored for that
 * run (left in storage, not picked in memory).
 */
export function openingView(stored: CustomViews, mode: ViewBase, square: boolean): { mode: ViewBase; yawDeg: number; views: CustomViews } {
  if (square) return { mode, yawDeg: 0, views: pickStandardView(stored) };
  const v = pickedView(stored);
  return v ? { mode: v.mode, yawDeg: v.yawDeg, views: stored } : { mode, yawDeg: 0, views: stored };
}

/**
 * A camera preset (Tight, Medium or Wide) picked with the camera turned `yawDeg`: from a Custom view the turn was the
 * view's, so it goes square and no slot is picked (`left`: the stored views changed); between standard views the turn
 * is kept, as before.
 */
export function leaveForStandard(v: CustomViews, yawDeg: number): { views: CustomViews; yawDeg: number; left: boolean } {
  return v.pick === null ? { views: v, yawDeg, left: false } : { views: pickStandardView(v), yawDeg: 0, left: true };
}
