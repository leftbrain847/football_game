/**
 * The "Moves to try" setting (src/game/next/tips.ts): at the line, one move you haven't used yet. On unless stored off;
 * the Settings screen and the in-game gear sheet.
 */
import { el } from './ui';
import type { KeyValue } from './teams/store';

export const TIPS_CHOICE = {
  key: 'football-game.tips-on.v1',
  heading: 'Moves to try',
  labels: { off: 'Off', on: 'On' },
  note: 'Before a snap, how to do one move you have never used. Use it once and it is not said again.',
};

/** On unless stored off. */
export function loadTipsOn(store: KeyValue | null): boolean {
  try { return store?.getItem(TIPS_CHOICE.key) !== '0'; } catch { return true; }
}

export function saveTipsOn(store: KeyValue | null, on: boolean): void {
  try { store?.setItem(TIPS_CHOICE.key, on ? '1' : '0'); } catch { /* storage full or blocked: the choice holds for this game */ }
}

/** The toggle: Off / On, as the other game settings look. */
export function tipsPanel(initial: boolean, onChange: (on: boolean) => void): HTMLElement {
  const label = el('h3', { className: 'diff-label', text: TIPS_CHOICE.heading });
  label.id = 'tips-label';
  const buttons = [false, true].map((v) => {
    const b = el('button', { className: 'diff-opt', text: v ? TIPS_CHOICE.labels.on : TIPS_CHOICE.labels.off, onClick: () => { paint(v); onChange(v); } });
    b.type = 'button';
    b.setAttribute('role', 'radio');
    return b;
  });
  const paint = (now: boolean): void => buttons.forEach((b, i) => {
    const on = (i === 1) === now;
    b.className = on ? 'diff-opt on' : 'diff-opt';
    b.setAttribute('aria-checked', String(on));
    b.tabIndex = on ? 0 : -1;
  });
  paint(initial);
  const seg = el('div', { className: 'diff-seg' }, buttons);
  seg.setAttribute('role', 'radiogroup');
  seg.setAttribute('aria-labelledby', label.id);
  return el('div', { className: 'diff-row' }, [label, seg, el('p', { className: 'diff-blurb', text: TIPS_CHOICE.note })]);
}
