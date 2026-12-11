/**
 * TEMP-UAT (J, 2026-12-11): the "Throw tuning" panel, for J to tune the flick throw himself during user testing; it
 * goes once he has. To delete: this file, throw_tuning.css, and its one mount in screen.ts (search TEMP-UAT); the
 * throw then reads `DEFAULT_FLICK_TUNING` (src/game/flick_throw.ts).
 *
 * A small collapsible panel with one slider per dial (`FLICK_TUNING_SLIDERS`) and Reset. Values are stored on this
 * device and apply at once; Reset puts J's defaults back. Shown in game and in Learn to play.
 */
import './throw_tuning.css';
import { el } from '../ui';
import type { KeyValue } from '../teams/store';
import { DEFAULT_FLICK_TUNING, FLICK_TUNING_SLIDERS, parseFlickTuning, type FlickTuning } from '../../game/flick_throw';

export const THROW_TUNING_STORE = { key: 'football-game.throw-tuning.v1', heading: 'Throw tuning', reset: 'Reset' };

export function loadThrowTuning(store: KeyValue | null): FlickTuning {
  try { return parseFlickTuning(store?.getItem(THROW_TUNING_STORE.key) ?? null); } catch { return { ...DEFAULT_FLICK_TUNING }; }
}

export function saveThrowTuning(store: KeyValue | null, t: FlickTuning): void {
  try { store?.setItem(THROW_TUNING_STORE.key, JSON.stringify(t)); } catch { /* storage full or blocked: holds for this game */ }
}

/** The panel, open at `initial`; each change is stored and handed to `onChange` (used from the next flick). */
export function throwTuningPanel(store: KeyValue | null, initial: FlickTuning, onChange: (t: FlickTuning) => void): HTMLElement {
  let current = { ...initial };
  const rows = FLICK_TUNING_SLIDERS.map((s) => {
    const out = el('output', { text: String(current[s.key]) });
    const input = el('input');
    input.type = 'range';
    input.min = String(s.min);
    input.max = String(s.max);
    input.step = String(s.step);
    input.value = String(current[s.key]);
    input.setAttribute('aria-label', s.label);
    input.addEventListener('input', () => {
      current = { ...current, [s.key]: Number(input.value) };
      out.textContent = input.value;
      saveThrowTuning(store, current);
      onChange(current);
    });
    return { s, input, out, row: el('label', {}, [el('span', { text: s.label }), out, input]) };
  });
  const reset = el('button', {
    className: 'ghost small tt-reset',
    text: THROW_TUNING_STORE.reset,
    onClick: () => {
      current = { ...DEFAULT_FLICK_TUNING };
      for (const r of rows) {
        r.input.value = String(current[r.s.key]);
        r.out.textContent = String(current[r.s.key]);
      }
      saveThrowTuning(store, current);
      onChange(current);
    },
  });
  reset.type = 'button';
  const panel = el('details', { className: 'throw-tuning' }, [el('summary', { text: THROW_TUNING_STORE.heading }), el('div', { className: 'tt-body' }, [...rows.map((r) => r.row), reset])]);
  // Touches on the panel stay off the field.
  for (const ev of ['pointerdown', 'pointermove', 'pointerup'] as const) panel.addEventListener(ev, (e) => e.stopPropagation());
  return panel;
}

/**
 * The one mount (TEMP-UAT): loads the stored tuning, puts the panel on `parent` and returns the tuning to start from;
 * each change goes to `onChange`. The screen's only use of this file: delete the call and the import with it.
 */
export function mountThrowTuning(parent: HTMLElement, store: KeyValue | null, onChange: (t: FlickTuning) => void): FlickTuning {
  const t = loadThrowTuning(store);
  parent.appendChild(throwTuningPanel(store, t, onChange));
  return t;
}
