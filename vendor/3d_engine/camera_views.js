/**
 * Camera views: named presets, an Adjust layer (zoom, height, where the subject sits on screen) and three saved
 * Custom views. Pure (no three.js, no DOM): src/camera_views_ui.js draws the full-screen Adjust mode and the storage.
 *
 * Ported from football_game src/game/camera_adjust.ts and src/game/custom_views.ts (same owner; the decisions are in
 * football_game docs/decisions/camera.md). Changes for the engine: the presets, the subject's name ("Line" for
 * football) and the storage key come from the game (`cameraViewsConfig(game)`), and the football "line of
 * scrimmage" value is the generic `subjectPct`. A camera dial turn (`yawDeg`) is kept, optional.
 *
 *   const C = cameraViewsConfig({ id: 'my-game', presets: { tight: 'Tight', wide: 'Wide' }, subjectLabel: 'Hero' });
 *   let views = parseCustomViews(JSON.parse(stored), C);           // defensive: a broken value is an empty slot
 *   const pos = overrideCamera(presetPos, presetLook, viewAdjust(pickedView(views), C), C);
 *   camera.projectionMatrix.elements[9] += subjectProjectionShift(adjust.subjectPct, C);
 *
 * Presentation only: nothing here reaches a simulation, replay or record.
 */

/** Adjust ranges and readouts (football_game CAM_ADJUST, 2026-12-13). */
export const CAM_ADJUST = {
  zoom: { min: 0.1, max: 3, step: 0.01 }, // the camera's distance from its look point, x the preset's
  height: { min: -30, max: 150, step: 0.5 }, // metres added to the camera's y after the zoom (the look point stays)
  subject: { min: 0, max: 100, step: 1, default: 33 }, // % of the screen height, up from the bottom, the look point sits at
  // Zoom and height sliders show only the first third of their range (J: the rest was useless); a saved value is
  // held to the full range, so an old save above the slider's top loads as saved.
  sliderFraction: 1 / 3,
  zoomDigits: 2,
  heightDigits: 1,
  zoomPrefix: 'x',
  heightSuffix: ' m',
  subjectSuffix: '%',
};

/** Defaults for a game's views; `cameraViewsConfig` fills in the game's own. */
export const CAMERA_VIEWS = {
  presets: { tight: 'Tight', wide: 'Wide', auto: 'Auto' }, // name -> label, in cycle order
  subjectLabel: 'Subject', // the game names its subject (football: 'Line')
  labels: ['Custom 1', 'Custom 2', 'Custom 3'],
  emptyLabel: 'Empty',
  saveLabel: 'Save to',
  overwriteLabel: 'Overwrite',
  savedLabel: 'Saved to',
  doneLabel: 'Done',
  zoomLabel: 'Zoom',
  heightLabel: 'Height',
  squareDeg: 0.5, // a turn this small reads as square
  maxYawDeg: 45, // the dial's range; a stored turn is held within it
  yawDecimals: 1,
  keyPrefix: '3d-engine.camera-views.', // localStorage key = prefix + game id + '.v' + version
  version: 1,
  adjust: CAM_ADJUST,
};

/**
 * A game's fixed Adjust ranges as the sliders show them (Undercover #20, football's model): { zoom: [min, max],
 * heightM: [min, max], subjectPct: [min, max, default] }, each optional. Zoom is a multiple of the chosen camera's
 * distance and height metres added to it, so the same ranges hold whichever camera the player starts from. Given ranges
 * are the sliders' whole travel (sliderFraction 1): the game's numbers are what the player gets.
 */
export function cameraRanges(r = {}) {
  const out = { sliderFraction: 1 };
  const pair = (v, name) => {
    if (!Array.isArray(v) || v.length < 2 || !v.every(Number.isFinite) || !(v[0] < v[1])) throw new Error(`cameraRanges: ${name} needs [min, max] with min < max`);
    return v;
  };
  if (r.zoom) { const [min, max] = pair(r.zoom, 'zoom'); out.zoom = { ...CAM_ADJUST.zoom, min, max }; }
  if (r.heightM) { const [min, max] = pair(r.heightM, 'heightM'); out.height = { ...CAM_ADJUST.height, min, max }; }
  if (r.subjectPct) {
    const [min, max, d = CAM_ADJUST.subject.default] = pair(r.subjectPct, 'subjectPct');
    out.subject = { ...CAM_ADJUST.subject, min, max, default: clampTo(d, min, max) };
  }
  return out;
}

/** A game's config: the defaults with the game's presets, subject label, id (the storage key), fixed `ranges` (see cameraRanges) and overrides. */
export function cameraViewsConfig(game = {}) {
  const { id = 'game', adjust, ranges, ...rest } = game;
  const A = { ...CAM_ADJUST, ...(ranges ? cameraRanges(ranges) : {}), ...(adjust || {}) };
  const C = { ...CAMERA_VIEWS, ...rest, adjust: A };
  C.key = `${C.keyPrefix}${id}.v${C.version}`;
  return C;
}

const DEFAULT_CFG = cameraViewsConfig();
const presetNames = (C) => Object.keys(C.presets);

export function clampTo(v, min, max) {
  if (!Number.isFinite(v)) return min;
  return Math.min(max, Math.max(min, v));
}

/** The Adjust values that leave the preset's shot unchanged. */
export const adjustDefault = (C = DEFAULT_CFG) => ({ zoom: 1, heightM: 0, subjectPct: C.adjust.subject.default });

export const isDefaultAdjust = (o, C = DEFAULT_CFG) => {
  const d = adjustDefault(C);
  return o.zoom === d.zoom && o.heightM === d.heightM && o.subjectPct === d.subjectPct;
};

/** A slider's range: the first `sliderFraction` of `r`. */
export function sliderRange(r, C = DEFAULT_CFG) {
  return { min: r.min, max: r.min + (r.max - r.min) * C.adjust.sliderFraction, step: r.step };
}

/** The ranges the Adjust sliders show: { zoom, heightM, subjectPct }, each { min, max, step }. Fixed by the config alone. */
export const adjustRanges = (C = DEFAULT_CFG) => ({ zoom: sliderRange(C.adjust.zoom, C), heightM: sliderRange(C.adjust.height, C), subjectPct: C.adjust.subject });

/** The value a slider at `t` (0 bottom .. 1 top) stands for. */
export function sliderValue(r, t, C = DEFAULT_CFG) {
  const s = sliderRange(r, C);
  return s.min + (s.max - s.min) * clampTo(t, 0, 1);
}

/** The preset's camera moved along its line of sight to `zoom` x the distance, then raised `heightM`. */
export function overrideCamera(pos, look, o, C = DEFAULT_CFG) {
  const A = C.adjust;
  const z = clampTo(o.zoom, A.zoom.min, A.zoom.max);
  const h = clampTo(o.heightM, A.height.min, A.height.max);
  return { x: look.x + (pos.x - look.x) * z, y: look.y + (pos.y - look.y) * z + h, z: look.z + (pos.z - look.z) * z };
}

/**
 * The projection's vertical offset (add to its element [9]) that draws the look point `subjectPct` % up from the
 * bottom of the screen instead of the middle.
 */
export function subjectProjectionShift(subjectPct, C = DEFAULT_CFG) {
  const r = C.adjust.subject;
  return 1 - 2 * (clampTo(subjectPct, r.min, r.max) / 100);
}

export const zoomText = (zoom, C = DEFAULT_CFG) => `${C.adjust.zoomPrefix}${zoom.toFixed(C.adjust.zoomDigits)}`;
export const heightText = (h, C = DEFAULT_CFG) => `${h.toFixed(C.adjust.heightDigits)}${C.adjust.heightSuffix}`;
export const subjectText = (p, C = DEFAULT_CFG) => `${Math.round(p)}${C.adjust.subjectSuffix}`;

// -------------------------------------------------------------------------------------------------------------------
// Custom views

/** A view's Adjust values, the defaults where it has none. */
export function viewAdjust(view, C = DEFAULT_CFG) {
  const d = adjustDefault(C);
  return { zoom: view?.zoom ?? d.zoom, heightM: view?.heightM ?? d.heightM, subjectPct: view?.subjectPct ?? d.subjectPct };
}

function adjustField(v, key, C) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return undefined;
  const A = C.adjust;
  const r = key === 'zoom' ? A.zoom : key === 'heightM' ? A.height : A.subject;
  const k = 1 / r.step;
  const rounded = Math.round(clampTo(v, r.min, r.max) * k) / k;
  const out = rounded === 0 ? 0 : rounded;
  return out === adjustDefault(C)[key] ? undefined : out;
}

/** Every slot empty, none picked. */
export const emptyCustomViews = (C = DEFAULT_CFG) => ({ slots: C.labels.map(() => null), pick: null });

/** A turn held within the dial's range, rounded; anything not a finite number: null. */
export function clampYaw(yaw, C = DEFAULT_CFG) {
  if (typeof yaw !== 'number' || !Number.isFinite(yaw)) return null;
  const k = 10 ** C.yawDecimals;
  const r = Math.round(clampTo(yaw, -C.maxYawDeg, C.maxYawDeg) * k) / k;
  return r === 0 ? 0 : r;
}

/** One stored slot back as a view; anything broken (unknown preset, bad turn): null. */
export function parseCustomView(raw, C = DEFAULT_CFG) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (typeof raw.preset !== 'string' || !presetNames(C).includes(raw.preset)) return null;
  const yawDeg = raw.yawDeg === undefined ? 0 : clampYaw(raw.yawDeg, C);
  if (yawDeg === null) return null;
  const out = { preset: raw.preset, yawDeg };
  for (const k of ['zoom', 'heightM', 'subjectPct']) {
    const v = adjustField(raw[k], k, C);
    if (v !== undefined) out[k] = v;
  }
  return out;
}

/** The stored value back as slots: another version or shape reads as nothing saved; each slot checked alone. */
export function parseCustomViews(raw, C = DEFAULT_CFG) {
  const none = emptyCustomViews(C);
  if (!raw || typeof raw !== 'object' || raw.v !== C.version || !Array.isArray(raw.slots)) return none;
  const slots = C.labels.map((_, i) => parseCustomView(raw.slots[i], C));
  const p = raw.pick;
  const pick = Number.isInteger(p) && p >= 0 && p < slots.length && slots[p] ? p : null;
  return { slots, pick };
}

/** A stored string (or null) back as slots; JSON that does not parse reads as nothing saved. */
export function parseStoredCustomViews(text, C = DEFAULT_CFG) {
  if (typeof text !== 'string') return emptyCustomViews(C);
  try { return parseCustomViews(JSON.parse(text), C); } catch { return emptyCustomViews(C); }
}

/** The value to store (`parseCustomViews` reads it back the same). */
export const storedCustomViews = (v, C = DEFAULT_CFG) => ({ v: C.version, slots: v.slots, pick: v.pick });

/** The camera as dialed now saved into slot `i` and picked; a bad slot or value changes nothing. */
export function saveCustomView(v, i, now, C = DEFAULT_CFG) {
  if (!Number.isInteger(i) || i < 0 || i >= v.slots.length) return v;
  const view = parseCustomView(now, C);
  if (!view) return v;
  const slots = v.slots.slice();
  slots[i] = view;
  return { slots, pick: i };
}

export const pickCustomView = (v, i) => (v.slots[i] ? { ...v, pick: i } : v);
export const pickStandardView = (v) => (v.pick === null ? v : { ...v, pick: null });
export const pickedView = (v) => (v.pick === null ? null : v.slots[v.pick] ?? null);

/** A slot as the player reads it ("Wide · +30° · x0.80") or the empty label. */
export function describeCustomView(view, C = DEFAULT_CFG) {
  if (!view) return C.emptyLabel;
  const turn = Math.abs(view.yawDeg) < C.squareDeg ? 'square' : `${view.yawDeg > 0 ? '+' : '−'}${Math.round(Math.abs(view.yawDeg))}°`;
  const a = viewAdjust(view, C), d = adjustDefault(C);
  const extra = [
    ...(a.zoom === d.zoom ? [] : [zoomText(a.zoom, C)]),
    ...(a.heightM === d.heightM ? [] : [heightText(a.heightM, C)]),
    ...(a.subjectPct === d.subjectPct ? [] : [`${C.subjectLabel} ${subjectText(a.subjectPct, C)}`]),
  ];
  return [C.presets[view.preset], turn, ...extra].join(' · ');
}

/** "Save to Custom 1" while empty, "Overwrite Custom 1" once used. */
export const saveButtonLabel = (v, i, C = DEFAULT_CFG) => `${v.slots[i] ? C.overwriteLabel : C.saveLabel} ${C.labels[i] ?? ''}`.trim();

/** The next view round the cycle: each preset in order, then each used slot, then the first preset again. */
export function nextView(preset, v, C = DEFAULT_CFG) {
  const order = [...presetNames(C).map((p) => ({ kind: 'preset', preset: p })), ...v.slots.flatMap((s, i) => (s ? [{ kind: 'custom', slot: i }] : []))];
  const at = v.pick !== null && v.slots[v.pick]
    ? order.findIndex((s) => s.kind === 'custom' && s.slot === v.pick)
    : order.findIndex((s) => s.kind === 'preset' && s.preset === preset);
  return order[(at + 1) % order.length];
}

/** The camera a game opens with: the stored pick, or the preset square. `square`: a guided run ignores the pick. */
export function openingView(stored, preset, square = false) {
  if (square) return { preset, yawDeg: 0, views: pickStandardView(stored) };
  const v = pickedView(stored);
  return v ? { preset: v.preset, yawDeg: v.yawDeg, views: stored } : { preset, yawDeg: 0, views: stored };
}
