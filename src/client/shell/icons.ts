/** The navigation's icons: 24-unit line drawings as SVG data (currentColor, 1.75 stroke), so they follow the text colour. */
import { h, type SvgNode } from '../teams/svg';
import type { Route } from './routes';

const icon = (...paths: SvgNode[]): SvgNode =>
  h('svg', { viewBox: '0 0 24 24', width: 24, height: 24, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.75, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', focusable: 'false' }, paths);
const p = (d: string): SvgNode => h('path', { d });

export const NAV_ICONS: Record<Route, SvgNode> = {
  // A ball on its side.
  play: icon(p('M4.5 19.5c-1.2-4.6.4-9.3 4-12.6 3.4-3.1 7.4-3.9 11-3.4 1.2 4.6-.4 9.3-4 12.6-3.4 3.1-7.4 3.9-11 3.4z'), p('M9 15l6-6'), p('M10.5 11.5l2 2'), p('M12.5 9.5l2 2')),
  // Bars rising: the league over time.
  league: icon(p('M4 20h16'), p('M6.5 16.5v-4'), p('M11 16.5V8'), p('M15.5 16.5v-6'), p('M20 16.5V5')),
  // A shield.
  team: icon(p('M12 3l7 2.6v5.6c0 4.6-3 8.3-7 9.8-4-1.5-7-5.2-7-9.8V5.6L12 3z'), p('M9 11.5l2 2 4-4')),
  // A list of players: a face and its line, twice.
  roster: icon(h('circle', { cx: 7, cy: 7.5, r: 2.5 }), h('circle', { cx: 7, cy: 16.5, r: 2.5 }), p('M13 7.5h7'), p('M13 16.5h7')),
  // A frame of film with a play mark.
  film: icon(h('rect', { x: 3.5, y: 5, width: 17, height: 14, rx: 2.5 }), p('M10.5 9.2l4.5 2.8-4.5 2.8z'), p('M7 5v14')),
  // A play drawn: Xs and a route arrow.
  design: icon(p('M4 18l3-3m0 3l-3-3'), p('M7 13c2-5 6-8 11-8'), p('M15 4.5L18.5 5 17 8.5'), h('circle', { cx: 17, cy: 17, r: 2.5 })),
};
