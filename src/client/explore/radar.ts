/**
 * The player card's ratings radar, as plain SVG data (pure, tested without a browser): the athletic core plus the
 * ratings his position leans on most, his shape over the league-average starter's at his position.
 */
import type { RatingKey } from '../../../engine/src';
import { baselineOf, POSITION_SPECS, type Position } from '../../franchise';
import { RATING_LABELS } from '../../franchise/explore';
import { h, t, type SvgNode } from '../teams/svg';

export const RADAR = {
  /** Always on the radar. */
  core: ['speed', 'acceleration', 'agility', 'strength'] as readonly RatingKey[],
  /** Axes in all. */
  axes: 8,
  size: 240,
  /** Radius of 100, as a share of half the size. */
  reach: 0.66,
  rings: [25, 50, 75, 100],
};

/** The axes for a position: the core, then its most weighted ratings. */
export function radarAxes(pos: Position): RatingKey[] {
  const out = [...RADAR.core];
  const ranked = (Object.entries(POSITION_SPECS[pos].overall) as [RatingKey, number][]).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  for (const [k] of ranked) if (out.length < RADAR.axes && !out.includes(k)) out.push(k);
  for (const k of ['awareness', 'hands', 'tackling', 'elusiveness'] as RatingKey[]) if (out.length < RADAR.axes && !out.includes(k)) out.push(k);
  return out;
}

const r1 = (v: number): number => Math.round(v * 10) / 10;

/** Point of a value (0–100) on axis i of n. Angles from the top, clockwise. */
export function radarPoint(i: number, n: number, value: number, size = RADAR.size): [number, number] {
  const c = size / 2, r = (Math.max(0, Math.min(100, value)) / 100) * c * RADAR.reach, a = (i / n) * 2 * Math.PI;
  return [r1(c + r * Math.sin(a)), r1(c - r * Math.cos(a))];
}

const poly = (vals: number[]): string => vals.map((v, i) => radarPoint(i, vals.length, v).join(',')).join(' ');

/** The radar for one player's (known) ratings. */
export function radarSvg(pos: Position, value: (k: RatingKey) => number): SvgNode {
  const axes = radarAxes(pos), n = axes.length, s = RADAR.size, c = s / 2;
  return h('svg', { viewBox: `0 0 ${s} ${s}`, class: 'xr', role: 'img', 'aria-label': `Ratings: ${axes.map((k) => `${RATING_LABELS[k][0]} ${Math.round(value(k))}`).join(', ')}` }, [
    ...RADAR.rings.map((v) => h('polygon', { points: poly(axes.map(() => v)), class: 'xr-ring' })),
    ...axes.map((_, i) => { const [x, y] = radarPoint(i, n, 100); return h('line', { x1: c, y1: c, x2: x, y2: y, class: 'xr-ring' }); }),
    h('polygon', { points: poly(axes.map((k) => baselineOf(pos, k))), class: 'xr-avg' }),
    h('polygon', { points: poly(axes.map(value)), class: 'xr-him' }),
    ...axes.map((k, i) => {
      const [x, y] = radarPoint(i, n, 128);
      return t('text', { x, y, class: 'xr-lbl', 'text-anchor': 'middle', 'dominant-baseline': 'middle' }, `${RATING_LABELS[k][1]} ${Math.round(value(k))}`);
    }),
  ]);
}
