/**
 * The full-screen Adjust camera mode and the Custom views' storage, for the browser. The values and rules live in
 * src/camera_views.js (pure); this file only draws and stores. Ported from football_game
 * src/client/game/camera_adjust.ts and custom_views.ts.
 *
 * While open: zoom on the left edge, subject (the game's label) and height on the right, each value printed above
 * its slider, and a bar at the bottom with Done and "Save to / Overwrite Custom 1..3"; a save shows "Saved to ...".
 * The layer stops pointer and touch events, so nothing under it takes taps. The game adds CAMERA_ADJUST_UI.hideClass
 * to its HUD root while open (the hooks tell it when) to hide the rest of the HUD.
 *
 *   injectCameraAdjustCss(document);            // or copy CAMERA_ADJUST_CSS into the game's own stylesheet
 *   const ui = mountCameraAdjust(hudRoot, { views, save, done, change }, C);
 *   ui.open(viewAdjust(pickedView(views), C));
 */
import {
  CAMERA_VIEWS, cameraViewsConfig, clampTo, sliderRange, adjustRanges, zoomText, heightText, subjectText, saveButtonLabel,
  parseStoredCustomViews, storedCustomViews, emptyCustomViews,
} from './camera_views.js';

export const CAMERA_ADJUST_UI = {
  rootClass: 'cam-adjust',
  openClass: 'open',
  hideClass: 'cam-adjust-on', // the game puts this on its HUD root while the mode is open
  styleId: 'cam-adjust-css',
  accent: '#f5c644',
  glass: 'rgba(0, 0, 0, 0.55)',
  blockEvents: ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'touchstart', 'touchmove', 'wheel'],
};

const U = CAMERA_ADJUST_UI;
export const CAMERA_ADJUST_CSS = `
.${U.rootClass} { display: none; position: absolute; inset: 0; z-index: 9; pointer-events: auto; touch-action: none; color: #fff; font: 12px system-ui, sans-serif; }
.${U.rootClass}.${U.openClass} { display: block; }
.${U.hideClass} > :not(.${U.rootClass}) { visibility: hidden; pointer-events: none; }
.${U.rootClass} .ca-side { position: absolute; top: 8px; bottom: 76px; width: 56px; display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 6px 0; border-radius: 12px; background: ${U.glass}; }
.${U.rootClass} .ca-left { left: 8px; }
.${U.rootClass} .ca-right { right: 8px; }
.${U.rootClass} .ca-subject { right: 70px; }
.${U.rootClass} .ca-title { font-size: 11px; font-weight: 700; opacity: 0.85; }
.${U.rootClass} .ca-out { font-size: 14px; font-weight: 700; font-variant-numeric: tabular-nums; white-space: nowrap; }
.${U.rootClass} .ca-range { flex: 1 1 auto; min-height: 0; width: 44px; margin: 0; accent-color: ${U.accent}; writing-mode: vertical-lr; direction: rtl; touch-action: none; }
.${U.rootClass} .ca-bar { position: absolute; left: 72px; right: 134px; bottom: 12px; display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 6px; }
.${U.rootClass} .ca-bar button { min-height: 44px; min-width: 44px; padding: 0 10px; border: 0; border-radius: 10px; background: ${U.glass}; color: #fff; }
.${U.rootClass} .ca-status { flex: 0 0 100%; text-align: center; font-size: 11px; opacity: 0.85; min-height: 14px; }
`;

/** Adds the mode's stylesheet to `doc` once. */
export function injectCameraAdjustCss(doc) {
  if (!doc || doc.getElementById?.(U.styleId)) return;
  const s = doc.createElement('style');
  s.id = U.styleId;
  s.textContent = CAMERA_ADJUST_CSS;
  doc.head.appendChild(s);
}

/** The saved views from storage (localStorage or any { getItem }); broken, blocked or missing: nothing saved. */
export function loadCustomViews(store, C = cameraViewsConfig()) {
  try { return parseStoredCustomViews(store?.getItem(C.key) ?? null, C); } catch { return emptyCustomViews(C); }
}

/** Stores the views; a full or blocked storage is ignored (the views hold for this session). */
export function saveCustomViews(store, v, C = cameraViewsConfig()) {
  try { store?.setItem(C.key, JSON.stringify(storedCustomViews(v, C))); } catch { /* storage full or blocked */ }
}

/**
 * Mounts the mode (hidden) in `parent`. hooks: views() -> the saved views now; save(i, adjust); done();
 * change(adjust) (optional: each slider move, to apply live). Returns { open(adjust), close(), value(), root }.
 */
export function mountCameraAdjust(parent, hooks, C = CAMERA_VIEWS) {
  const doc = parent.ownerDocument;
  const A = C.adjust;
  const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  let cur = null;
  const outs = { zoom: el('output', 'ca-out'), heightM: el('output', 'ca-out'), subjectPct: el('output', 'ca-out') };
  const fmt = { zoom: (v) => zoomText(v, C), heightM: (v) => heightText(v, C), subjectPct: (v) => subjectText(v, C) };
  const ranges = adjustRanges(C);
  const inputs = {};
  const show = () => {
    if (!cur) return;
    for (const k of Object.keys(outs)) { outs[k].textContent = fmt[k](cur[k]); inputs[k].value = String(cur[k]); }
  };
  const slider = (key, title) => {
    const r = ranges[key], input = el('input', 'ca-range');
    input.type = 'range';
    input.min = String(r.min); input.max = String(r.max); input.step = String(r.step);
    input.setAttribute('orient', 'vertical');
    input.setAttribute('aria-label', title);
    input.addEventListener('input', () => {
      if (!cur) return;
      cur = { ...cur, [key]: clampTo(Number(input.value), r.min, r.max) };
      show();
      hooks.change?.(cur);
    });
    inputs[key] = input;
    return input;
  };
  const side = (cls, title, key) => {
    const d = el('div', `ca-side ${cls}`);
    d.append(el('span', 'ca-title', title), outs[key], slider(key, title));
    return d;
  };
  const status = el('span', 'ca-status', '');
  status.setAttribute('aria-live', 'polite');
  const saves = C.labels.map((label, i) => {
    const b = el('button', 'ca-save');
    b.type = 'button';
    b.addEventListener('click', () => {
      if (!cur) return;
      hooks.save(i, cur);
      status.textContent = `${C.savedLabel} ${label}`;
      paintSaves();
    });
    return b;
  });
  const paintSaves = () => { const v = hooks.views(); saves.forEach((b, i) => { b.textContent = saveButtonLabel(v, i, C); }); };
  const done = el('button', 'ca-done', C.doneLabel);
  done.type = 'button';
  done.addEventListener('click', () => hooks.done());
  const bar = el('div', 'ca-bar');
  bar.append(done, ...saves, status);
  const root = el('div', U.rootClass);
  root.append(side('ca-left', C.zoomLabel, 'zoom'), side('ca-right', C.heightLabel, 'heightM'), side('ca-subject', C.subjectLabel, 'subjectPct'), bar);
  for (const ev of U.blockEvents) root.addEventListener(ev, (e) => e.stopPropagation());
  parent.appendChild(root);
  return {
    root,
    open(v) {
      cur = { zoom: clampTo(v.zoom, A.zoom.min, A.zoom.max), heightM: clampTo(v.heightM, A.height.min, A.height.max), subjectPct: clampTo(v.subjectPct, A.subject.min, A.subject.max) };
      status.textContent = '';
      paintSaves(); show();
      root.classList.add(U.openClass);
      parent.classList?.add(U.hideClass);
    },
    close() { cur = null; root.classList.remove(U.openClass); parent.classList?.remove(U.hideClass); },
    value: () => cur,
  };
}
