/**
 * A condition's and an outcome's chip: a button that says it in words; a tap opens the picker (`../../picker.ts`) and
 * focus comes back to the chip. DOM only.
 */
import { conditionSpec, conditionWords, outcomeSpec, outcomeWords, type CustomRule, type RuleCondition } from '../../../../../engine/src';
import { el } from '../../../ui';
import { CONDITION_ITEMS, OUTCOME_ITEMS, openPicker, type PickItem } from '../../picker';

/** This format's class: its part of the tab, its own page and every sheet it opens (idea.css). */
export const SCOPE = 'hr-idea';

/** A chip that shows a condition in words and opens the picker. `changed` runs after every pick. */
export function conditionChip(c: RuleCondition, changed: () => void, items: readonly PickItem[] = CONDITION_ITEMS): HTMLButtonElement {
  const b = el('button', { className: 'sb-chip' });
  b.type = 'button';
  b.setAttribute('aria-haspopup', 'dialog');
  const paint = (): void => { b.replaceChildren(el('span', { text: conditionWords(c) }), el('span', { className: 'sb-chip-caret', text: '▾' })); b.setAttribute('aria-label', `Condition: ${conditionWords(c)}. Change`); };
  paint();
  b.addEventListener('click', () => openPicker({
    scope: SCOPE, title: 'When…', items, current: c.id, param: (id) => conditionSpec(id)?.param, value: { n: c.n, role: c.role },
    pick: (id, v) => { c.id = id; delete c.n; delete c.role; if (v.n !== undefined) c.n = v.n; if (v.role) c.role = v.role; paint(); changed(); },
    onClose: () => b.focus(),
  }));
  return b;
}

/** The outcome's chip. */
export function outcomeChip(r: CustomRule, changed: () => void): HTMLButtonElement {
  const b = el('button', { className: 'sb-chip out' });
  b.type = 'button';
  b.setAttribute('aria-haspopup', 'dialog');
  const paint = (): void => { b.replaceChildren(el('span', { text: outcomeWords(r.then) }), el('span', { className: 'sb-chip-caret', text: '▾' })); b.setAttribute('aria-label', `Outcome: ${outcomeWords(r.then)}. Change`); };
  paint();
  b.addEventListener('click', () => openPicker({
    scope: SCOPE, title: 'Then…', items: OUTCOME_ITEMS, current: r.then.id, param: (id) => outcomeSpec(id)?.param, value: { n: r.then.n },
    pick: (id, v) => { r.then = v.n !== undefined ? { id, n: v.n } : { id }; paint(); changed(); },
    onClose: () => b.focus(),
  }));
  return b;
}
