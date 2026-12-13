/**
 * The defense designer's field as SVG data (pure, no DOM): the line, the ball, all eleven defenders where the design
 * (or the package) puts them, each with his seat number, his position and, if he has one, the letter of his job; a
 * man moved off the package's spot is marked, the men a broken rule names are lit, and a cover job shows a line to its
 * area. Field yards are SVG units with downfield up (y is negated), the same frame as the offense's designer.
 * Classes only (designer.css), text as text.
 */
import type { DefenseArea } from '../../../engine/src';
import type { DefenseDesign } from '../../league/adapt/defense_design';
import type { Pt } from '../../league/adapt/legality/types';
import { h, t, type SvgNode } from '../teams/svg';
import { DEFENSE_UI, spotOf, type DefenseSeat } from './defense';

/** The SVG's viewBox. */
export const defenseViewBox = (ui = DEFENSE_UI): string => `${-ui.halfWidth} ${-ui.ahead} ${ui.halfWidth * 2} ${ui.ahead + ui.behind}`;

/** Where each defender's mark is (field yards), by seat index. */
export const defenseCentres = (d: DefenseDesign, seats: readonly DefenseSeat[]): { index: number; at: Pt }[] => seats.map((s) => ({ index: s.index, at: spotOf(d, seats, s.index) }));

/** Who a finger at `at` touches: the nearest mark within its tap circle, else null (open grass). */
export function defenderAt(d: DefenseDesign, seats: readonly DefenseSeat[], at: Pt, ui = DEFENSE_UI): number | null {
  let best: number | null = null, bestD = ui.manR * 1.8;
  for (const c of defenseCentres(d, seats)) {
    const dist = Math.hypot(c.at.x - at.x, c.at.y - at.y);
    if (dist <= bestD) { best = c.index; bestD = dist; }
  }
  return best;
}

export interface DefenseDraw {
  selected: number | null;
  /** Seat ids (`d<i>`) to light up: the ones a broken rule names. */
  highlight?: readonly string[];
  areas: Record<string, DefenseArea>;
}

export function drawDefense(d: DefenseDesign, seats: readonly DefenseSeat[], s: DefenseDraw, ui = DEFENSE_UI): SvgNode {
  const lines: SvgNode[] = [];
  for (let y = 5; y <= ui.ahead; y += 5) lines.push(h('line', { class: 'dz-yard', x1: -ui.halfWidth, x2: ui.halfWidth, y1: -y, y2: -y }));
  const lit = new Set(s.highlight ?? []);
  const tie: SvgNode[] = [];
  const men = seats.map((seat) => {
    const i = seat.index, m = d.men[i], at = spotOf(d, seats, i), duty = m?.duty ?? null;
    const area = duty?.kind === 'cover' ? s.areas[duty.area] : undefined;
    if (area) tie.push(h('line', { class: 'dzd-tie', x1: at.x, y1: -at.y, x2: area.x, y2: -area.y }), h('circle', { class: 'dzd-area', cx: area.x, cy: -area.y, r: 1 }));
    return h('g', { class: `dz-man dzd${s.selected === i ? ' on' : ''}${lit.has(seat.id) ? ' hl' : ''}${m?.at ? ' moved' : ''}`, 'data-seat': i, transform: `translate(${at.x},${-at.y})` }, [
      h('circle', { class: 'dz-hit', r: ui.manR * 1.8 }),
      h('circle', { class: `dz-body dzd-${seat.role.toLowerCase()}`, r: ui.manR }),
      t('text', { class: 'dz-mark', y: 0.5 }, String(i + 1)),
      t('text', { class: 'dz-num', y: ui.manR + 1.2 }, seat.role),
      ...(duty ? [h('g', { class: 'dzd-job', transform: `translate(${ui.manR},${-ui.manR})` }, [h('circle', { r: 0.95 }), t('text', { y: 0.4 }, ui.jobMark[duty.kind])])] : []),
    ]);
  });
  return h('svg', { class: 'dz-field', viewBox: defenseViewBox(ui), role: 'img', 'aria-label': `${d.name || 'New defense'}: ${seats.map((x) => `${x.role} ${x.index + 1}`).join(', ')}` }, [
    h('rect', { class: 'dz-turf', x: -ui.halfWidth, y: -ui.ahead, width: ui.halfWidth * 2, height: ui.ahead + ui.behind }),
    ...lines,
    h('line', { class: 'dz-los', x1: -ui.halfWidth, x2: ui.halfWidth, y1: 0, y2: 0 }),
    h('circle', { class: 'dzd-ball', cx: 0, cy: 0, r: 0.6 }),
    ...tie,
    ...men,
  ]);
}
