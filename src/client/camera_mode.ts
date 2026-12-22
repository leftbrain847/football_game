/**
 * The camera choice on the game screen (J, 2026-12-21): Tight, Medium or Wide, the presets of
 * src/game/camera_presets.ts. This is the stored choice and its panel. Stored in localStorage under the key the old
 * Tight / Wide / Auto choice used (read back through `CAMERA_PRESETS.legacy`); changed live from the gear, the HUD's
 * camera button or the C key.
 */
import { CAMERA_PRESETS, nextCameraPreset, parseCameraPreset, type CameraPresetId } from '../game/camera_presets';
import { CAMERA_STYLES, type CameraStyle } from '../game/config';
import { el } from './ui';
import type { KeyValue } from './teams/store';

const PRESET_IDS: readonly CameraPresetId[] = CAMERA_PRESETS.list.map((p) => p.id);

export const CAMERA_CHOICE = {
  /** The choices in the order the HUD button and the C key cycle them. */
  options: PRESET_IDS,
  default: CAMERA_PRESETS.default,
  key: 'football-game.camera.v1',
  heading: 'Camera',
  labels: Object.fromEntries(CAMERA_PRESETS.list.map((p) => [p.id, p.label])) as Record<CameraPresetId, string>,
  note: 'Tight is closest to the line, Wide is farthest back, Medium sits between them.',
};

/** A stored value back as one of the options (an old Tight, Wide or Auto by the presets' map; anything else: the default). */
export function parseCameraMode(raw: unknown): CameraPresetId {
  return parseCameraPreset(raw);
}

export function loadCameraMode(store: KeyValue | null): CameraPresetId {
  try { return parseCameraMode(store?.getItem(CAMERA_CHOICE.key) ?? null); } catch { return CAMERA_CHOICE.default; }
}

export function saveCameraMode(store: KeyValue | null, m: CameraPresetId): void {
  try { store?.setItem(CAMERA_CHOICE.key, m); } catch { /* storage full or blocked: the choice holds for this game */ }
}

/** The next choice round the cycle (Tight → Medium → Wide → Tight). */
export function nextCameraMode(m: CameraPresetId): CameraPresetId {
  return nextCameraPreset(m);
}

/** The choice as a row of buttons (the difficulty panel's look and keys). */
export function cameraPanel(initial: CameraPresetId, onChange: (m: CameraPresetId) => void): HTMLElement {
  let current = initial;
  const buttons: HTMLButtonElement[] = [];
  const paint = () => {
    for (const b of buttons) {
      const on = b.dataset['camera'] === current;
      b.className = on ? 'diff-opt on' : 'diff-opt';
      b.setAttribute('aria-checked', String(on));
      b.tabIndex = on ? 0 : -1;
    }
  };
  const choose = (m: CameraPresetId) => { current = m; paint(); onChange(m); };
  for (const m of PRESET_IDS) {
    const b = el('button', { className: 'diff-opt', text: CAMERA_CHOICE.labels[m], onClick: () => choose(m) });
    b.type = 'button';
    b.dataset['camera'] = m;
    b.setAttribute('role', 'radio');
    buttons.push(b);
  }
  const seg = el('div', { className: 'diff-seg' }, buttons);
  seg.setAttribute('role', 'radiogroup');
  seg.setAttribute('aria-labelledby', 'camera-label');
  seg.addEventListener('keydown', (e) => {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    e.stopPropagation();
    const i = PRESET_IDS.indexOf(current);
    const next = PRESET_IDS[Math.min(PRESET_IDS.length - 1, Math.max(0, i + step))]!;
    if (next !== current) { choose(next); buttons.find((b) => b.dataset['camera'] === next)?.focus(); }
  });
  const label = el('h3', { className: 'diff-label', text: CAMERA_CHOICE.heading });
  label.id = 'camera-label';
  paint();
  return el('div', { className: 'diff-row diff-camera' }, [label, seg, el('p', { className: 'diff-blurb', text: CAMERA_CHOICE.note })]);
}

/** The all-22 radar (src/game/pointers.ts `RADAR`): a gear-sheet toggle, off unless stored on. */
export const RADAR_CHOICE = {
  key: 'football-game.radar.v1',
  heading: 'All-22 radar',
  labels: { off: 'Off', on: 'On' },
  note: 'A mini-field in the corner with all 22 and the open receivers lit. Tap a receiver there to throw to him.',
};

export function loadRadar(store: KeyValue | null): boolean {
  try { return store?.getItem(RADAR_CHOICE.key) === '1'; } catch { return false; }
}

export function saveRadar(store: KeyValue | null, on: boolean): void {
  try { store?.setItem(RADAR_CHOICE.key, on ? '1' : '0'); } catch { /* storage full or blocked: the choice holds for this game */ }
}

/** The radar toggle: Off / On, the camera choice's look. */
export function radarPanel(initial: boolean, onChange: (on: boolean) => void): HTMLElement {
  let current = initial;
  const buttons: HTMLButtonElement[] = [];
  const paint = () => {
    for (const b of buttons) {
      const on = (b.dataset['radar'] === '1') === current;
      b.className = on ? 'diff-opt on' : 'diff-opt';
      b.setAttribute('aria-checked', String(on));
      b.tabIndex = on ? 0 : -1;
    }
  };
  for (const v of [false, true]) {
    const b = el('button', { className: 'diff-opt', text: v ? RADAR_CHOICE.labels.on : RADAR_CHOICE.labels.off, onClick: () => { current = v; paint(); onChange(v); } });
    b.type = 'button';
    b.dataset['radar'] = v ? '1' : '0';
    b.setAttribute('role', 'radio');
    buttons.push(b);
  }
  const seg = el('div', { className: 'diff-seg' }, buttons);
  seg.setAttribute('role', 'radiogroup');
  seg.setAttribute('aria-labelledby', 'radar-label');
  const label = el('h3', { className: 'diff-label', text: RADAR_CHOICE.heading });
  label.id = 'radar-label';
  paint();
  return el('div', { className: 'diff-row diff-radar' }, [label, seg, el('p', { className: 'diff-blurb', text: RADAR_CHOICE.note })]);
}

/**
 * Which camera (J, 2026-12-11: "a light for when all other lights go out"): TV, the broadcast camera (the default), or
 * Classic, the camera from before it, for every player. Stored on this device; every 3D view reads it as it opens
 * (the game screen, the pause menu's replay, Film Room's Watch in 3D; `screenForPage` in src/game/camera.ts). A
 * `?camera=` flag in the URL wins over it (a tester comparing).
 */
export const CAMERA_STYLE_CHOICE = {
  key: 'football-game.camera-style.v1',
  heading: 'Camera style',
  labels: { tv: 'TV', classic: 'Classic' } as Record<CameraStyle, string>,
  note: 'TV is the broadcast camera, high behind the offense. Classic is the camera from before it: there if TV ever lets you down.',
};

/** A stored value back as a style; anything else (or nothing stored): null, the game's default. */
export function parseCameraStyle(raw: unknown): CameraStyle | null {
  return (CAMERA_STYLES as readonly unknown[]).includes(raw) ? (raw as CameraStyle) : null;
}

export function loadCameraStyle(store: KeyValue | null): CameraStyle | null {
  try { return parseCameraStyle(store?.getItem(CAMERA_STYLE_CHOICE.key) ?? null); } catch { return null; }
}

/** The style this device's player chose (`loadCameraStyle` on localStorage; null if none, or storage is blocked). For the 3D views that open without the Settings storage at hand. */
export function chosenCameraStyle(): CameraStyle | null {
  try { return loadCameraStyle(globalThis.localStorage ?? null); } catch { return null; }
}

export function saveCameraStyle(store: KeyValue | null, s: CameraStyle): void {
  try { store?.setItem(CAMERA_STYLE_CHOICE.key, s); } catch { /* storage full or blocked: the choice holds until the page reloads */ }
}

/** The choice as a row of buttons (the camera choice's look and keys). */
export function cameraStylePanel(initial: CameraStyle, onChange: (s: CameraStyle) => void): HTMLElement {
  let current = initial;
  const buttons: HTMLButtonElement[] = [];
  const paint = () => {
    for (const b of buttons) {
      const on = b.dataset['style'] === current;
      b.className = on ? 'diff-opt on' : 'diff-opt';
      b.setAttribute('aria-checked', String(on));
      b.tabIndex = on ? 0 : -1;
    }
  };
  const choose = (s: CameraStyle) => { current = s; paint(); onChange(s); };
  for (const s of CAMERA_STYLES) {
    const b = el('button', { className: 'diff-opt', text: CAMERA_STYLE_CHOICE.labels[s], onClick: () => choose(s) });
    b.type = 'button';
    b.dataset['style'] = s;
    b.setAttribute('role', 'radio');
    buttons.push(b);
  }
  const seg = el('div', { className: 'diff-seg' }, buttons);
  seg.setAttribute('role', 'radiogroup');
  seg.setAttribute('aria-labelledby', 'camera-style-label');
  seg.addEventListener('keydown', (e) => {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    e.stopPropagation();
    const i = CAMERA_STYLES.indexOf(current);
    const next = CAMERA_STYLES[Math.min(CAMERA_STYLES.length - 1, Math.max(0, i + step))]!;
    if (next !== current) { choose(next); buttons.find((b) => b.dataset['style'] === next)?.focus(); }
  });
  const label = el('h3', { className: 'diff-label', text: CAMERA_STYLE_CHOICE.heading });
  label.id = 'camera-style-label';
  paint();
  return el('div', { className: 'diff-row diff-camera-style' }, [label, seg, el('p', { className: 'diff-blurb', text: CAMERA_STYLE_CHOICE.note })]);
}
