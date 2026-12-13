/**
 * The camera picker in the game's ⚙ sheet with the player's saved views (J, 2026-12-11; src/game/custom_views.ts):
 * Tight, Wide and Auto as before, then Custom 1, 2 and 3, and a row that saves the camera as dialed now into a slot
 * ("Save to Custom 1"; a used slot's button reads "Overwrite Custom 1"). Empty slots read "Empty" and cannot be picked.
 * The slots and the pick are kept on this device (localStorage) and read back through `parseCustomViews`.
 */
import { CUSTOM_VIEWS, describeCustomView, parseCustomViews, saveButtonLabel, storedCustomViews, type CustomViews } from '../../game/custom_views';
import { CAMERA_MODES, type CameraMode } from '../../game/camera';
import { DEFAULT_CAMERA_DIAL } from '../../game/camera_dial';
import { CAMERA_CHOICE } from '../camera_mode';
import { el } from '../ui';
import type { KeyValue } from '../teams/store';

export const CUSTOM_VIEWS_COPY = {
  saveHeading: 'Save this camera',
  saveNote: 'A Custom view keeps Tight, Wide or Auto, the camera dial’s turn and the zoom and height from Adjust camera, as they are now. Saving to a used slot replaces it.',
  adjust: 'Adjust camera',
  adjustNote: 'Opens the field full screen with a zoom and a height slider.',
};

export function loadCustomViews(store: KeyValue | null): CustomViews {
  try {
    const raw = store?.getItem(CUSTOM_VIEWS.key);
    return parseCustomViews(raw ? JSON.parse(raw) : null, DEFAULT_CAMERA_DIAL, CUSTOM_VIEWS);
  } catch {
    return parseCustomViews(null);
  }
}

export function saveCustomViews(store: KeyValue | null, v: CustomViews): void {
  try { store?.setItem(CUSTOM_VIEWS.key, JSON.stringify(storedCustomViews(v))); } catch { /* storage full or blocked: the views hold for this game */ }
}

/** What the picker reads and does; the screen owns the state (the slots, the pick, the camera choice and the dial). */
export interface ViewPicker {
  mode(): CameraMode;
  views(): CustomViews;
  pickMode(m: CameraMode): void;
  pickSlot(i: number): void;
  save(i: number): void;
  /** Opens the full-screen Adjust camera mode (the screen closes the sheet first). */
  adjust(): void;
}

/** The camera choice with the Custom slots and their save buttons (the difficulty rows' look). */
export function viewPickerPanel(p: ViewPicker): HTMLElement {
  const modeButtons: HTMLButtonElement[] = [];
  const slotButtons: { b: HTMLButtonElement; sub: HTMLElement }[] = [];
  const saveButtons: HTMLButtonElement[] = [];
  const paint = () => {
    const v = p.views();
    for (const b of modeButtons) {
      const on = v.pick === null && b.dataset['camera'] === p.mode();
      b.className = on ? 'diff-opt on' : 'diff-opt';
      b.setAttribute('aria-checked', String(on));
    }
    slotButtons.forEach(({ b, sub }, i) => {
      const view = v.slots[i] ?? null;
      const on = v.pick === i && !!view;
      b.className = `diff-opt fl-opt cv-opt${on ? ' on' : ''}${view ? '' : ' cv-empty'}`;
      b.disabled = !view;
      b.setAttribute('aria-checked', String(on));
      sub.textContent = describeCustomView(view);
      b.setAttribute('aria-label', `${CUSTOM_VIEWS.labels[i]}: ${describeCustomView(view)}`);
    });
    saveButtons.forEach((b, i) => { b.textContent = saveButtonLabel(v, i); });
  };
  for (const m of CAMERA_MODES) {
    const b = el('button', { className: 'diff-opt', text: CAMERA_CHOICE.labels[m], onClick: () => { p.pickMode(m); paint(); } });
    b.type = 'button';
    b.dataset['camera'] = m;
    b.setAttribute('role', 'radio');
    modeButtons.push(b);
  }
  CUSTOM_VIEWS.labels.forEach((label, i) => {
    const sub = el('span', { className: 'fl-name cv-sub' });
    const b = el('button', { className: 'diff-opt fl-opt cv-opt', onClick: () => { p.pickSlot(i); paint(); } }, [el('span', { className: 'cv-name', text: label }), sub]);
    b.type = 'button';
    b.dataset['slot'] = String(i);
    b.setAttribute('role', 'radio');
    slotButtons.push({ b, sub });
    const s = el('button', { className: 'diff-opt cv-save', onClick: () => { p.save(i); paint(); } });
    s.type = 'button';
    s.dataset['save'] = String(i);
    saveButtons.push(s);
  });
  const modes = el('div', { className: 'diff-seg' }, modeButtons);
  const slots = el('div', { className: 'diff-seg cv-slots' }, slotButtons.map((x) => x.b));
  const group = el('div', { className: 'cv-group' }, [modes, slots]);
  group.setAttribute('role', 'radiogroup');
  group.setAttribute('aria-labelledby', 'camera-label');
  const label = el('h3', { className: 'diff-label', text: CAMERA_CHOICE.heading });
  label.id = 'camera-label';
  const saveLabel = el('h3', { className: 'diff-label cv-save-label', text: CUSTOM_VIEWS_COPY.saveHeading });
  const saves = el('div', { className: 'diff-seg cv-saves' }, saveButtons);
  const adjust = el('button', { className: 'diff-opt cv-adjust', text: CUSTOM_VIEWS_COPY.adjust, onClick: () => p.adjust() });
  adjust.type = 'button';
  paint();
  return el('div', { className: 'diff-row diff-camera cv-row' }, [
    label, group, el('p', { className: 'diff-blurb', text: CAMERA_CHOICE.note }),
    el('div', { className: 'diff-seg cv-adjust-row' }, [adjust]), el('p', { className: 'diff-blurb', text: CUSTOM_VIEWS_COPY.adjustNote }),
    saveLabel, saves, el('p', { className: 'diff-blurb', text: CUSTOM_VIEWS_COPY.saveNote }),
  ]);
}
