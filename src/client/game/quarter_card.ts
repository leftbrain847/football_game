/**
 * The quarter report card (src/game/quarter_report.ts) on the game screen: your offense, your moves, your defense and
 * the coach's tips for the quarter just ended. A tap anywhere on it, or Continue (focused, so Enter or Space), goes on.
 * Text goes in as text; colors are design tokens (quarter_card.css).
 */
import { el } from '../ui';
import { DEFAULT_QUARTER_REPORT, type QuarterReport, type QuarterReportWords, type ReportRow } from '../../game/quarter_report';
import './quarter_card.css';

export const QUARTER_CARD_WORDS = { go: 'Continue ▸' };

function block(head: string, rows: readonly ReportRow[], kind: string): HTMLElement[] {
  if (!rows.length) return [];
  return [el('section', { className: `qr-block qr-${kind}` }, [
    el('h3', { className: 'qr-head', text: head }),
    el('dl', { className: 'qr-rows' }, rows.flatMap((r) => [el('dt', { className: 'qr-label', text: r.label }), el('dd', { className: `qr-value ${r.tone}`, text: r.value })])),
  ])];
}

/** The card; `onGo` once, on the first tap or Continue. */
export function quarterCard(r: QuarterReport, onGo: () => void, w: QuarterReportWords = DEFAULT_QUARTER_REPORT.words): HTMLElement {
  let gone = false;
  const go = (e?: Event): void => {
    e?.stopPropagation();
    if (gone) return;
    gone = true;
    onGo();
  };
  const btn = el('button', { className: 'next qr-go', text: QUARTER_CARD_WORDS.go, onClick: go });
  btn.type = 'button';
  const tips = r.tips.length ? [el('section', { className: 'qr-block qr-tips' }, [
    el('h3', { className: 'qr-head', text: w.tipsHead }),
    el('ul', { className: 'qr-tip-list' }, r.tips.map((t) => el('li', { className: 'qr-tip', text: t }))),
  ])] : [];
  const card = el('div', { className: 'qr-card', onClick: go }, [
    el('div', { className: 'qr-title', text: r.title }),
    el('div', { className: 'qr-body' }, [...block(w.offense, r.offense, 'offense'), ...block(w.movesHead, r.moves, 'moves'), ...block(w.defense, r.defense, 'defense'), ...block(w.theyHead, r.they, 'they'), ...tips]),
    btn,
  ]);
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-label', r.title);
  queueMicrotask(() => btn.focus({ preventScroll: true }));
  return card;
}
