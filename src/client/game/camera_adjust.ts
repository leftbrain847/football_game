/**
 * The full-screen "Adjust camera" mode (J, 2026-12-13), opened from the ⚙ sheet's camera row: the rest of the HUD
 * hides (`.game.cam-adjust`), three vertical sliders sit on the screen's edges (zoom left; height and line of scrimmage right) with their
 * value printed above each, and a Done button with Save to Custom 1 / 2 / 3 sit at the bottom. No pan, no lens.
 * Ranges and the value text come from `CAM_ADJUST` (src/game/camera_adjust.ts). The values apply live through
 * `overrideCamera`; Done without a save drops them (the preset or picked Custom view is back).
 */
import './camera_adjust.css';
import { el } from '../ui';
import { CAM_ADJUST, CAM_ADJUST_DEFAULT, clampTo, heightText, losText, sliderRange, zoomText, type CamAdjust } from '../../game/camera_adjust';
import { CUSTOM_VIEWS, saveButtonLabel, type CustomViews } from '../../game/custom_views';

export const CAM_ADJUST_COPY = {
  zoom: 'Zoom',
  height: 'Height',
  los: 'Line',
  done: 'Done',
  saved: 'Saved to',
};

export interface CameraAdjustHooks {
  /** The saved views now (the save buttons say Save or Overwrite). */
  views(): CustomViews;
  /** Save the shown values into slot `i`. */
  save(i: number, v: CamAdjust): void;
  /** Done: the screen leaves the mode. */
  done(): void;
}

export interface CameraAdjust {
  /** Show the mode starting from `v`. */
  open(v: CamAdjust): void;
  close(): void;
  /** The values on the sliders while open, else null. */
  value(): CamAdjust | null;
}

export function mountCameraAdjust(parent: HTMLElement, hooks: CameraAdjustHooks): CameraAdjust {
  let cur: CamAdjust | null = null;
  const zoomOut = el('output', { className: 'ca-out', text: zoomText(CAM_ADJUST_DEFAULT.zoom) });
  const heightOut = el('output', { className: 'ca-out', text: heightText(CAM_ADJUST_DEFAULT.heightM) });
  const losOut = el('output', { className: 'ca-out', text: losText(CAM_ADJUST_DEFAULT.losPct) });
  const range = (title: string, r: { min: number; max: number; step: number }, on: (v: number) => void): HTMLInputElement => {
    const input = el('input', { className: 'ca-range' });
    input.type = 'range';
    // The zoom and height sliders show the first third of their range (`sliderRange`); a value above it (an old save) stays as saved.
    const sr = sliderRange(r);
    input.min = String(sr.min);
    input.max = String(sr.max);
    input.step = String(sr.step);
    input.setAttribute('orient', 'vertical');
    input.setAttribute('aria-label', title);
    input.addEventListener('input', () => on(clampTo(Number(input.value), sr.min, sr.max)));
    return input;
  };
  const show = (): void => {
    if (!cur) return;
    zoomOut.textContent = zoomText(cur.zoom);
    heightOut.textContent = heightText(cur.heightM);
    losOut.textContent = losText(cur.losPct);
    losIn.value = String(cur.losPct);
    zoomIn.value = String(cur.zoom);
    heightIn.value = String(cur.heightM);
  };
  const zoomIn = range(CAM_ADJUST_COPY.zoom, CAM_ADJUST.zoom, (v) => { if (cur) { cur = { ...cur, zoom: v }; show(); } });
  const heightIn = range(CAM_ADJUST_COPY.height, CAM_ADJUST.height, (v) => { if (cur) { cur = { ...cur, heightM: v }; show(); } });
  // The line of scrimmage slider keeps its whole range (0 = the bottom of the screen .. 100 = the top).
  const losIn = el('input', { className: 'ca-range' });
  losIn.type = 'range';
  losIn.min = String(CAM_ADJUST.los.min);
  losIn.max = String(CAM_ADJUST.los.max);
  losIn.step = String(CAM_ADJUST.los.step);
  losIn.setAttribute('orient', 'vertical');
  losIn.setAttribute('aria-label', CAM_ADJUST_COPY.los);
  losIn.addEventListener('input', () => { if (cur) { cur = { ...cur, losPct: clampTo(Number(losIn.value), CAM_ADJUST.los.min, CAM_ADJUST.los.max) }; show(); } });
  const status = el('span', { className: 'ca-status', text: '' });
  status.setAttribute('aria-live', 'polite');
  const saveButtons = CUSTOM_VIEWS.labels.map((_, i) => {
    const b = el('button', {
      className: 'ghost small ca-save',
      onClick: () => {
        if (!cur) return;
        hooks.save(i, cur);
        status.textContent = `${CAM_ADJUST_COPY.saved} ${CUSTOM_VIEWS.labels[i] ?? ''}`.trim();
        paintSaves();
      },
    });
    b.type = 'button';
    return b;
  });
  const paintSaves = (): void => { const v = hooks.views(); saveButtons.forEach((b, i) => { b.textContent = saveButtonLabel(v, i); }); };
  const done = el('button', { className: 'ghost small ca-done', text: CAM_ADJUST_COPY.done, onClick: () => hooks.done() });
  done.type = 'button';
  const side = (cls: string, title: string, out: HTMLElement, input: HTMLElement): HTMLElement =>
    el('div', { className: `ca-side ${cls}` }, [el('span', { className: 'ca-title', text: title }), out, input]);
  const root = el('div', { className: 'cam-adjust' }, [
    side('ca-left', CAM_ADJUST_COPY.zoom, zoomOut, zoomIn),
    side('ca-right', CAM_ADJUST_COPY.height, heightOut, heightIn),
    side('ca-los', CAM_ADJUST_COPY.los, losOut, losIn),
    el('div', { className: 'ca-bar' }, [done, ...saveButtons, status]),
  ]);
  // The field is not touched while this is up: everything under it is hidden and takes no taps.
  for (const ev of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'touchstart', 'touchmove'] as const) root.addEventListener(ev, (e) => e.stopPropagation());
  parent.appendChild(root);
  return {
    open(v) { cur = { zoom: clampTo(v.zoom, CAM_ADJUST.zoom.min, CAM_ADJUST.zoom.max), heightM: clampTo(v.heightM, CAM_ADJUST.height.min, CAM_ADJUST.height.max), losPct: clampTo(v.losPct, CAM_ADJUST.los.min, CAM_ADJUST.los.max) }; status.textContent = ''; paintSaves(); show(); root.classList.add('open'); },
    close() { cur = null; root.classList.remove('open'); },
    value: () => cur,
  };
}
