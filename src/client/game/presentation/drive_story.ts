/**
 * The drive story's two strips (src/game/presentation/drive_story.ts): a finished drive's summary and the stakes of the
 * next snap, as a broadcast lower third edged in the team's colour. Display only: they take no taps, and the caller
 * places them. Text goes in as text.
 */
import { el } from '../../ui';
import type { DownCard, DriveCard } from '../../../game/presentation/drive_story';
import './drive_story.css';

/** Each team's colour, by team (0: you), as `#rrggbb` or `#rgb`; anything else leaves the stylesheet's neutral edge. */
export type DriveColors = readonly [string, string];

/** A result longer than this many letters is set a size down upright. */
const LONG_TITLE = 12;
const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

function strip(kind: 'drive' | 'down', team: 0 | 1, colors: DriveColors, label: string, children: Node[]): HTMLElement {
  const node = el('div', { className: `ds-strip ds-${kind}` }, children);
  if (HEX.test(colors[team])) node.style.setProperty('--ds-team', colors[team]);
  node.setAttribute('role', 'status');
  node.setAttribute('aria-label', label);
  return node;
}

export function driveCardEl(card: DriveCard, colors: DriveColors): HTMLElement {
  const spoken = [card.label, card.title, ...card.stats.map((s) => `${s.value} ${s.label}`), ...card.detail].join(', ');
  return strip('drive', card.team, colors, spoken, [
    el('div', { className: 'ds-head' }, [
      el('span', { className: 'ds-kicker', text: card.label }),
      el('span', { className: card.title.length > LONG_TITLE ? 'ds-title ds-long' : 'ds-title', text: card.title }),
    ]),
    el('div', { className: 'ds-stats' }, card.stats.map((s) => el('span', { className: 'ds-stat' }, [
      el('b', { className: 'ds-num', text: s.value }),
      el('span', { className: 'ds-unit', text: s.label }),
    ]))),
    el('div', { className: 'ds-detail' }, card.detail.map((d) => el('span', { className: 'ds-part', text: d }))),
  ]);
}

export function downCardEl(card: DownCard, colors: DriveColors): HTMLElement {
  return strip('down', card.team, colors, [card.kicker, card.title, ...(card.fact ? [card.fact] : [])].join(', '), [
    el('div', { className: 'ds-head' }, [
      el('span', { className: 'ds-kicker', text: card.kicker }),
      el('span', { className: 'ds-title', text: card.title }),
    ]),
    ...(card.fact ? [el('div', { className: 'ds-fact', text: card.fact })] : []),
  ]);
}
