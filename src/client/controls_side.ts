/**
 * Which side the steering stick sits on (J, 2026-12-07: "L and R stick / d pad to flip. All game modes."): stick left
 * and d-pad right (the default, J 2026-12-21), or mirrored for a left-handed player. Settings and the in-game gear
 * sheet; localStorage, anything unreadable is the default (`DEFAULT_CONTROLS_SIDE`, src/game/two_thumbs.ts). The key is
 * v2 so everyone starts on the new sides once; a v1 pick stays stored, unread.
 */
import { el } from './ui';
import type { KeyValue } from './teams/store';
import { CONTROLS_SIDES, DEFAULT_CONTROLS_SIDE, type ControlsSide } from '../game/two_thumbs';

export const CONTROLS_SIDE = {
  key: 'football-game.controls-side.v2',
  heading: 'Stick and d-pad',
  labels: { stickRight: 'Stick right', stickLeft: 'Stick left' } satisfies Record<ControlsSide, string>,
  note: 'Which thumb runs: the d-pad and camera sit on the other side. Stick left is standard. Every game mode.',
};

export function parseControlsSide(raw: string | null): ControlsSide {
  return (CONTROLS_SIDES as readonly string[]).includes(raw ?? '') ? (raw as ControlsSide) : DEFAULT_CONTROLS_SIDE;
}

export function loadControlsSide(store: KeyValue | null): ControlsSide {
  try { return parseControlsSide(store?.getItem(CONTROLS_SIDE.key) ?? null); } catch { return DEFAULT_CONTROLS_SIDE; }
}

export function saveControlsSide(store: KeyValue | null, side: ControlsSide): void {
  try { store?.setItem(CONTROLS_SIDE.key, side); } catch { /* storage full or blocked: the choice holds for this game */ }
}

/** One row of two (the pace panel's look). */
export function controlsSidePanel(initial: ControlsSide, onChange: (s: ControlsSide) => void): HTMLElement {
  let current = initial;
  const buttons: HTMLButtonElement[] = [];
  const paint = () => {
    for (const b of buttons) {
      const on = b.dataset['side'] === current;
      b.className = on ? 'diff-opt on' : 'diff-opt';
      b.setAttribute('aria-checked', String(on));
      b.tabIndex = on ? 0 : -1;
    }
  };
  for (const s of CONTROLS_SIDES) {
    const b = el('button', { className: 'diff-opt', text: CONTROLS_SIDE.labels[s], onClick: () => { current = s; paint(); onChange(s); } });
    b.type = 'button';
    b.dataset['side'] = s;
    b.setAttribute('role', 'radio');
    buttons.push(b);
  }
  const seg = el('div', { className: 'diff-seg' }, buttons);
  seg.setAttribute('role', 'radiogroup');
  seg.setAttribute('aria-labelledby', 'controls-side-label');
  const label = el('h3', { className: 'diff-label', text: CONTROLS_SIDE.heading });
  label.id = 'controls-side-label';
  paint();
  return el('div', { className: 'diff-panel controls-side-panel' }, [el('div', { className: 'diff-row' }, [label, seg, el('p', { className: 'diff-blurb', text: CONTROLS_SIDE.note })])]);
}
