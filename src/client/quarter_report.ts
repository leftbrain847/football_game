/**
 * The quarter report setting (src/game/quarter_report.ts): a card at the end of each quarter of a clocked game summing
 * up your play. On unless stored off; the Settings screen and the in-game gear sheet.
 */
import { el } from './ui';
import type { KeyValue } from './teams/store';

export const QUARTER_REPORT_CHOICE = {
  key: 'football-game.quarter-report.v1',
  heading: 'Quarter report',
  labels: { off: 'Off', on: 'On' },
  note: 'At the end of each quarter, a card with your runs, throws, moves and your defense, counted from the snaps you played, and a few tips.',
};

/** On unless stored off. */
export function loadQuarterReport(store: KeyValue | null): boolean {
  try { return store?.getItem(QUARTER_REPORT_CHOICE.key) !== '0'; } catch { return true; }
}

export function saveQuarterReport(store: KeyValue | null, on: boolean): void {
  try { store?.setItem(QUARTER_REPORT_CHOICE.key, on ? '1' : '0'); } catch { /* storage full or blocked: the choice holds for this game */ }
}

/** The toggle: Off / On, as the other game settings look. */
export function quarterReportPanel(initial: boolean, onChange: (on: boolean) => void): HTMLElement {
  let current = initial;
  const buttons: HTMLButtonElement[] = [];
  const paint = () => {
    for (const b of buttons) {
      const on = (b.dataset['qr'] === '1') === current;
      b.className = on ? 'diff-opt on' : 'diff-opt';
      b.setAttribute('aria-checked', String(on));
      b.tabIndex = on ? 0 : -1;
    }
  };
  for (const v of [false, true]) {
    const b = el('button', { className: 'diff-opt', text: v ? QUARTER_REPORT_CHOICE.labels.on : QUARTER_REPORT_CHOICE.labels.off, onClick: () => { current = v; paint(); onChange(v); } });
    b.type = 'button';
    b.dataset['qr'] = v ? '1' : '0';
    b.setAttribute('role', 'radio');
    buttons.push(b);
  }
  const seg = el('div', { className: 'diff-seg' }, buttons);
  seg.setAttribute('role', 'radiogroup');
  seg.setAttribute('aria-labelledby', 'qr-label');
  const label = el('h3', { className: 'diff-label', text: QUARTER_REPORT_CHOICE.heading });
  label.id = 'qr-label';
  paint();
  return el('div', { className: 'diff-row diff-qr' }, [label, seg, el('p', { className: 'diff-blurb', text: QUARTER_REPORT_CHOICE.note })]);
}
