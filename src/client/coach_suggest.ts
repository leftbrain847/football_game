/**
 * The Coach's suggestion setting (src/game/coach_suggest.ts): your staff's top calls for the situation in the play
 * picker of a franchise game. On unless stored off; the Settings screen and the in-game gear sheet.
 */
import { el } from './ui';
import type { KeyValue } from './teams/store';

export const SUGGEST_CHOICE = {
  key: 'football-game.coach-suggest.v1',
  heading: "Coach's suggestion",
  labels: { off: 'Off', on: 'On' },
  note: "In franchise games, your coach's top calls for the down and distance, with what his film says each is worth.",
};

/** On unless stored off. */
export function loadSuggest(store: KeyValue | null): boolean {
  try { return store?.getItem(SUGGEST_CHOICE.key) !== '0'; } catch { return true; }
}

export function saveSuggest(store: KeyValue | null, on: boolean): void {
  try { store?.setItem(SUGGEST_CHOICE.key, on ? '1' : '0'); } catch { /* storage full or blocked: the choice holds for this game */ }
}

/** The toggle: Off / On, as the other game settings look. */
export function suggestPanel(initial: boolean, onChange: (on: boolean) => void): HTMLElement {
  let current = initial;
  const buttons: HTMLButtonElement[] = [];
  const paint = () => {
    for (const b of buttons) {
      const on = (b.dataset['suggest'] === '1') === current;
      b.className = on ? 'diff-opt on' : 'diff-opt';
      b.setAttribute('aria-checked', String(on));
      b.tabIndex = on ? 0 : -1;
    }
  };
  for (const v of [false, true]) {
    const b = el('button', { className: 'diff-opt', text: v ? SUGGEST_CHOICE.labels.on : SUGGEST_CHOICE.labels.off, onClick: () => { current = v; paint(); onChange(v); } });
    b.type = 'button';
    b.dataset['suggest'] = v ? '1' : '0';
    b.setAttribute('role', 'radio');
    buttons.push(b);
  }
  const seg = el('div', { className: 'diff-seg' }, buttons);
  seg.setAttribute('role', 'radiogroup');
  seg.setAttribute('aria-labelledby', 'suggest-label');
  const label = el('h3', { className: 'diff-label', text: SUGGEST_CHOICE.heading });
  label.id = 'suggest-label';
  paint();
  return el('div', { className: 'diff-row diff-suggest' }, [label, seg, el('p', { className: 'diff-blurb', text: SUGGEST_CHOICE.note })]);
}
