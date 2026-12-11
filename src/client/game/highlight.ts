/**
 * The Highlight choice (rules in src/game/highlight.ts): its storage and its row in the gear sheet (the toy look's row).
 */
import { HIGHLIGHT, parseHighlight, type HighlightStyle } from '../../game/highlight';
import type { KeyValue } from '../teams/store';
import { el } from '../ui';

export function loadHighlight(store: KeyValue | null): HighlightStyle {
  try { return parseHighlight(store?.getItem(HIGHLIGHT.key) ?? null); } catch { return parseHighlight(null); }
}

export function saveHighlight(store: KeyValue | null, style: HighlightStyle): void {
  try { store?.setItem(HIGHLIGHT.key, style.id); } catch { /* storage full or blocked: the choice holds for this session */ }
}

/** The choice as a row of buttons in the gear sheet. */
export function highlightPanel(initial: HighlightStyle, onChange: (s: HighlightStyle) => void): HTMLElement {
  let current = initial;
  const blurb = el('p', { className: 'diff-blurb', text: `${current.note} ${HIGHLIGHT.applies}` });
  const buttons = HIGHLIGHT.styles.map((s) => {
    const b = el('button', { className: 'diff-opt', text: s.label, onClick: () => { current = s; paint(); onChange(s); } });
    b.type = 'button';
    b.dataset['highlight'] = s.id;
    b.setAttribute('role', 'radio');
    return b;
  });
  const paint = (): void => {
    for (const b of buttons) {
      const on = b.dataset['highlight'] === current.id;
      b.className = on ? 'diff-opt on' : 'diff-opt';
      b.setAttribute('aria-checked', String(on));
    }
    blurb.textContent = `${current.note} ${HIGHLIGHT.applies}`;
  };
  const seg = el('div', { className: 'diff-seg toy-seg' }, buttons);
  seg.setAttribute('role', 'radiogroup');
  seg.setAttribute('aria-labelledby', 'highlight-label');
  const label = el('h3', { className: 'diff-label', text: HIGHLIGHT.heading });
  label.id = 'highlight-label';
  paint();
  return el('div', { className: 'diff-row diff-highlight' }, [label, seg, blurb]);
}
