/**
 * The throw control (J, 2026-12-11; tap the default from 2026-12-13, so the key is v2: an old saved choice does not keep the flick): Tap (src/game/tap_throw.ts), Flick (src/game/flick_throw.ts) or Slingshot (controls.ts
 * `slingSpot`). Settings and the in-game gear sheet; localStorage, anything unreadable is the default.
 */
import { el } from '../ui';
import type { KeyValue } from '../teams/store';
import { parseThrowControl, THROW_CONTROLS, type ThrowControl } from '../../game/flick_throw';

export const THROW_CONTROL = {
  key: 'football-game.throw-control.v2',
  heading: 'Throw control',
  labels: { tap: 'Tap', flick: 'Flick', sling: 'Slingshot' } satisfies Record<ThrowControl, string>,
  note: 'Tap: tap the field or a glowing dot to throw there; hold for a bullet. Flick: start on the QB and flick toward the spot; faster is harder. Slingshot: pull back and let go.',
};

export function loadThrowControl(store: KeyValue | null): ThrowControl {
  try { return parseThrowControl(store?.getItem(THROW_CONTROL.key) ?? null); } catch { return parseThrowControl(null); }
}

export function saveThrowControl(store: KeyValue | null, c: ThrowControl): void {
  try { store?.setItem(THROW_CONTROL.key, c); } catch { /* storage full or blocked: the choice holds for this game */ }
}

/** One row of three (the controls-side panel's look). */
export function throwControlPanel(initial: ThrowControl, onChange: (c: ThrowControl) => void): HTMLElement {
  let current = initial;
  const buttons: HTMLButtonElement[] = [];
  const paint = () => {
    for (const b of buttons) {
      const on = b.dataset['control'] === current;
      b.className = on ? 'diff-opt on' : 'diff-opt';
      b.setAttribute('aria-checked', String(on));
      b.tabIndex = on ? 0 : -1;
    }
  };
  for (const c of THROW_CONTROLS) {
    const b = el('button', { className: 'diff-opt', text: THROW_CONTROL.labels[c], onClick: () => { current = c; paint(); onChange(c); } });
    b.type = 'button';
    b.dataset['control'] = c;
    b.setAttribute('role', 'radio');
    buttons.push(b);
  }
  const seg = el('div', { className: 'diff-seg' }, buttons);
  seg.setAttribute('role', 'radiogroup');
  seg.setAttribute('aria-labelledby', 'throw-control-label');
  const label = el('h3', { className: 'diff-label', text: THROW_CONTROL.heading });
  label.id = 'throw-control-label';
  paint();
  return el('div', { className: 'diff-panel throw-control-panel' }, [el('div', { className: 'diff-row' }, [label, seg, el('p', { className: 'diff-blurb', text: THROW_CONTROL.note })])]);
}
