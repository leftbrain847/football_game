/**
 * The question before a quick game or a mini game starts, asked only when the device's rules are bent: what changed, and
 * which rules to play. DOM only (the kit's sheet); the list is quick_rules.ts.
 */
import { sheet } from '../kit';
import type { KeyValue } from '../teams/store';
import { el } from '../ui';
import { quickRulesSummary } from './quick_rules';
import './design.css';

export const ASK_WORDS = {
  title: 'Use your adjusted rules?',
  lede: 'You have changed these rules for quick games:',
  adjusted: 'Adjusted rules',
  standard: 'Standard rules',
  /** Under a list too long to show at once (phones hide the scrollbar until you scroll). */
  more: (n: number): string => `${n} changes in all: scroll the list to see them.`,
};

export type RulesPick = 'adjusted' | 'standard';

/**
 * 'standard' at once, with no pop-up, when nothing is bent. Otherwise the sheet; closing it (✕, Escape, a tap outside)
 * answers null: don't start. `note`: a line on what the adjusted rules mean for this mode.
 */
export function askRules(store: KeyValue | null, opts: { note?: string } = {}): Promise<RulesPick | null> {
  const rules = quickRulesSummary(store);
  if (!rules.bent) return Promise.resolve('standard');
  return new Promise((resolve) => {
    const had = document.activeElement as HTMLElement | null;
    let done = false;
    const answer = (pick: RulesPick | null): void => {
      if (done) return;
      done = true;
      resolve(pick);
    };
    const s = sheet(ASK_WORDS.title, () => { answer(null); had?.focus?.({ preventScroll: true }); });
    const choose = (pick: RulesPick) => (): void => { answer(pick); s.close(); };
    const listBox = el('ul', { className: 'dh-ask-list' }, rules.lines.map((t) => el('li', { text: t })));
    listBox.setAttribute('tabindex', '0');
    listBox.setAttribute('aria-label', ASK_WORDS.lede);
    const adjusted = el('button', { className: 'dh-ask-adjusted', text: ASK_WORDS.adjusted, onClick: choose('adjusted') });
    s.body.replaceChildren(
      el('p', { className: 'ui-note', text: ASK_WORDS.lede }),
      listBox,
      ...(opts.note ? [el('p', { className: 'ui-note dh-ask-note', text: opts.note })] : []),
      el('div', { className: 'dh-ask-actions' }, [adjusted, el('button', { className: 'ghost', text: ASK_WORDS.standard, onClick: choose('standard') })]),
    );
    if (listBox.scrollHeight > listBox.clientHeight) listBox.insertAdjacentElement('afterend', el('p', { className: 'ui-note dh-ask-more', text: ASK_WORDS.more(rules.lines.length) }));
    adjusted.focus({ preventScroll: true });
  });
}
