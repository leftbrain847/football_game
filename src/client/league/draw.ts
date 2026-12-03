/**
 * The League screens' small charts, as SVG trees (../teams/svg.ts mounts them): a line over the seasons and bars per
 * season. Pure: same numbers, same drawing. No style attributes (the CSP forbids them): every mark carries a class
 * (league.css colours it from the theme), and text goes in as text.
 */
import { h, t, type SvgNode } from '../teams/svg';

export const CHART = {
  /** viewBox size; the SVG scales to its box's width. */
  w: 320,
  h: 120,
  /** Room for the axis labels: left, right, top, bottom. */
  pad: { l: 38, r: 18, t: 10, b: 20 },
  /** Most year labels on the x axis (the first and last always show). */
  xLabels: 5,
};

export interface Point { x: number; y: number }

const r1 = (v: number): number => Math.round(v * 10) / 10;

/** Year labels to show: evenly spaced, first and last included. */
export function xTicks(xs: readonly number[], most: number = CHART.xLabels): number[] {
  if (xs.length <= most) return [...xs];
  const out = new Set<number>();
  for (let i = 0; i < most; i++) out.add(xs[Math.round((i * (xs.length - 1)) / (most - 1))]!);
  return [...out];
}

interface Frame { sx: (x: number) => number; sy: (y: number) => number; lo: number; hi: number }

/** `band`: each x gets an equal slot and sits in its middle (bars), else the first and last x touch the edges (lines). */
function frame(xs: readonly number[], lo: number, hi: number, band = false): Frame {
  const { w, h: hh, pad } = CHART, x0 = Math.min(...xs), x1 = Math.max(...xs), span = w - pad.l - pad.r;
  const slots = x1 - x0 + 1;
  const sx = (x: number): number => r1(band ? pad.l + ((x - x0 + 0.5) / slots) * span : x1 === x0 ? pad.l + span / 2 : pad.l + ((x - x0) / (x1 - x0)) * span);
  const sy = (y: number): number => r1(hi === lo ? hh / 2 : hh - pad.b - ((y - lo) / (hi - lo)) * (hh - pad.t - pad.b));
  return { sx, sy, lo, hi };
}

function axes(f: Frame, xs: readonly number[], fmt: (v: number) => string, label: string): SvgNode[] {
  const { w, h: hh, pad } = CHART;
  return [
    h('line', { class: 'lg-axis', x1: pad.l, x2: w - pad.r, y1: hh - pad.b, y2: hh - pad.b }),
    t('text', { class: 'lg-tick', x: pad.l - 4, y: f.sy(f.hi) + 4, 'text-anchor': 'end' }, fmt(f.hi)),
    t('text', { class: 'lg-tick', x: pad.l - 4, y: f.sy(f.lo) + 4, 'text-anchor': 'end' }, fmt(f.lo)),
    ...xTicks(xs).map((x) => t('text', { class: 'lg-tick', x: f.sx(x), y: hh - 5, 'text-anchor': 'middle' }, String(x))),
    t('title', {}, label),
  ];
}

/**
 * A line over the seasons. `zero` draws a baseline at 0 when the range crosses it (points added can go negative).
 * An empty series draws nothing but its frame.
 */
export function lineChart(points: readonly Point[], o: { label: string; fmt?: (v: number) => string; min?: number; max?: number; zero?: boolean }): SvgNode {
  const fmt = o.fmt ?? ((v: number) => String(r1(v)));
  const ys = points.map((p) => p.y), xs = points.map((p) => p.x);
  let lo = o.min ?? Math.min(...ys), hi = o.max ?? Math.max(...ys);
  if (o.zero) { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
  if (!points.length) { lo = 0; hi = 1; }
  const f = frame(xs.length ? xs : [0, 1], lo, hi);
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${f.sx(p.x)},${f.sy(p.y)}`).join(' ');
  return h('svg', { viewBox: `0 0 ${CHART.w} ${CHART.h}`, class: 'lg-chart', role: 'img', 'aria-label': o.label }, [
    ...axes(f, xs, fmt, o.label),
    o.zero && lo < 0 && hi > 0 ? h('line', { class: 'lg-zero', x1: CHART.pad.l, x2: CHART.w - CHART.pad.r, y1: f.sy(0), y2: f.sy(0) }) : null,
    points.length > 1 ? h('path', { class: 'lg-line', d: path }) : null,
    ...points.map((p) => h('circle', { class: 'lg-dot', cx: f.sx(p.x), cy: f.sy(p.y), r: 2.5 })),
  ]);
}

/** Bars per season (teams running a play, say), from 0. */
export function barChart(points: readonly Point[], o: { label: string; max?: number }): SvgNode {
  const xs = points.map((p) => p.x), hi = Math.max(1, o.max ?? 0, ...points.map((p) => p.y));
  const f = frame(xs.length ? xs : [0, 1], 0, hi, true);
  const span = CHART.w - CHART.pad.l - CHART.pad.r, slots = xs.length ? Math.max(...xs) - Math.min(...xs) + 1 : 1;
  const bw = r1(Math.max(2, Math.min(18, (span / slots) * 0.6)));
  return h('svg', { viewBox: `0 0 ${CHART.w} ${CHART.h}`, class: 'lg-chart', role: 'img', 'aria-label': o.label }, [
    ...axes(f, xs, (v) => String(Math.round(v)), o.label),
    ...points.map((p) => h('rect', { class: 'lg-bar', x: r1(f.sx(p.x) - bw / 2), y: f.sy(p.y), width: bw, height: r1(f.sy(0) - f.sy(p.y)) })),
  ]);
}
