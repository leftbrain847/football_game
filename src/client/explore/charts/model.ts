/**
 * The explorer's charts as pure data (tested without a browser): scatter points and axes, a column's distribution,
 * and unit ratings by team. The renderers (canvas and SVG) only draw what these return.
 */
import { POSITION_SPECS, type Position } from '../../../franchise';
import { sortedIndex, type Filter, type Table } from '../../../franchise/explore';

export const CHARTS = {
  /** Plot margins in px: left for y labels, bottom for x labels. */
  margin: { top: 10, right: 10, bottom: 28, left: 36 },
  /** Dot radius and the tap radius around it, px. */
  dot: 3,
  hit: 18,
  /** Bins in a histogram. */
  bins: 24,
  /** Axis ticks wanted (a nice step is picked near this). */
  ticks: 5,
  /** Smallest box (px) that counts as a box select rather than a tap. */
  minBox: 12,
  /**
   * Who starts per unit, by position and count: a team's unit rating is the mean overall of its best players there
   * (a 4-3 base with three receivers).
   */
  units: [
    { id: 'QB', label: 'QB', starters: { QB: 1 } },
    { id: 'skill', label: 'Skill', starters: { RB: 1, WR: 3, TE: 1 } },
    { id: 'OL', label: 'OL', starters: { OT: 2, OG: 2, C: 1 } },
    { id: 'DL', label: 'DL', starters: { DE: 2, DT: 2 } },
    { id: 'LB', label: 'LB', starters: { LB: 3 } },
    { id: 'DB', label: 'DB', starters: { CB: 2, S: 2 } },
    { id: 'ST', label: 'K/P', starters: { K: 1, P: 1 } },
  ] as readonly { id: string; label: string; starters: Partial<Record<Position, number>> }[],
} as const;

/** Colour groups for scatter dots: at most three categorical hues stay distinguishable in a scatter. */
export type ColourBy = 'side' | 'team';
export const SIDES = ['offense', 'defense', 'special'] as const;

export interface Scale { min: number; max: number; ticks: number[] }

/** A nice axis: round ticks covering [lo, hi]. */
export function niceScale(lo: number, hi: number, want: number = CHARTS.ticks): Scale {
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return { min: 0, max: 1, ticks: [0, 1] };
  if (lo === hi) { lo -= 1; hi += 1; }
  const raw = (hi - lo) / Math.max(1, want), mag = 10 ** Math.floor(Math.log10(raw)), f = raw / mag;
  const step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * mag;
  const min = Math.floor(lo / step) * step, max = Math.ceil(hi / step) * step, ticks: number[] = [];
  for (let v = min; v <= max + step / 2; v += step) ticks.push(Math.round(v * 1e6) / 1e6);
  return { min, max, ticks };
}

export interface Point { row: number; x: number; y: number; group: number }
export interface ScatterModel {
  points: Point[];
  x: Scale;
  y: Scale;
  /** Plot area in px. */
  plot: { x0: number; y0: number; x1: number; y1: number };
}

/**
 * Dots for rows on two numeric columns (rows missing either are left out). `group`: 0/1/2 by side, or for `team`
 * 0 = the highlighted team, 1 = everyone else. Points are ordered so group 0 draws last (on top).
 */
export function scatterModel(t: Table, rows: ArrayLike<number>, xCol: string, yCol: string, w: number, h: number, colourBy: ColourBy, team: string | null): ScatterModel {
  const xa = t.num.get(xCol), ya = t.num.get(yCol), pos = t.text.get('pos')!, teams = t.text.get('team')!;
  const m = CHARTS.margin, plot = { x0: m.left, y0: m.top, x1: w - m.right, y1: h - m.bottom };
  if (!xa || !ya) return { points: [], x: niceScale(0, 1), y: niceScale(0, 1), plot };
  // Scales from the whole league, so filtering doesn't rescale the axes under your thumb.
  const xs = sortedIndex(t, xCol).values, ys = sortedIndex(t, yCol).values;
  const x = niceScale(xs[0] ?? 0, xs[xs.length - 1] ?? 1), y = niceScale(ys[0] ?? 0, ys[ys.length - 1] ?? 1);
  const px = (v: number): number => plot.x0 + ((v - x.min) / (x.max - x.min)) * (plot.x1 - plot.x0);
  const py = (v: number): number => plot.y1 - ((v - y.min) / (y.max - y.min)) * (plot.y1 - plot.y0);
  const points: Point[] = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i]!, vx = xa[r]!, vy = ya[r]!;
    if (Number.isNaN(vx) || Number.isNaN(vy)) continue;
    const group = colourBy === 'team' ? (teams[r] === team ? 0 : 1) : SIDES.indexOf(POSITION_SPECS[pos[r] as Position].side);
    points.push({ row: r, x: px(vx), y: py(vy), group });
  }
  points.sort((a, b) => b.group - a.group || a.row - b.row);
  return { points, x, y, plot };
}

/** The dot nearest a tap, within the hit radius (top-most wins ties). */
export function hitTest(m: ScatterModel, x: number, y: number, radius: number = CHARTS.hit): number | null {
  let best: number | null = null, bestD = radius * radius;
  for (const p of m.points) { const d = (p.x - x) ** 2 + (p.y - y) ** 2; if (d <= bestD) { bestD = d; best = p.row; } }
  return best;
}

/** A dragged box as two range filters (data units), so a box select saves with the view like any filter. */
export function boxFilters(m: ScatterModel, xCol: string, yCol: string, a: { x: number; y: number }, b: { x: number; y: number }, whole: { x: boolean; y: boolean } = { x: false, y: false }): Filter[] {
  const { plot, x, y } = m;
  const vx = (p: number): number => x.min + ((p - plot.x0) / (plot.x1 - plot.x0)) * (x.max - x.min);
  const vy = (p: number): number => y.min + ((plot.y1 - p) / (plot.y1 - plot.y0)) * (y.max - y.min);
  // Ends rounded outward (to whole numbers on whole-number columns), so every dot inside the box stays in.
  const lo = (v: number, w: boolean): number => (w ? Math.floor(v) : Math.floor(v * 10) / 10);
  const hi = (v: number, w: boolean): number => (w ? Math.ceil(v) : Math.ceil(v * 10) / 10);
  return [
    { kind: 'range', col: xCol, min: lo(vx(Math.min(a.x, b.x)), whole.x), max: hi(vx(Math.max(a.x, b.x)), whole.x) },
    { kind: 'range', col: yCol, min: lo(vy(Math.max(a.y, b.y)), whole.y), max: hi(vy(Math.min(a.y, b.y)), whole.y) },
  ];
}

export interface Histogram {
  edges: number[];
  /** Per bin: the whole league, the current filter's rows, and your team's. */
  league: number[];
  shown: number[];
  mine: number[];
}

/** A column's distribution over the league, with the shown rows and your players as overlays. */
export function histogram(t: Table, col: string, shown: ArrayLike<number>, bins: number = CHARTS.bins): Histogram {
  const a = t.num.get(col), teams = t.text.get('team')!;
  const empty = { edges: [0, 1], league: [0], shown: [0], mine: [0] };
  if (!a) return empty;
  const vals = sortedIndex(t, col).values;
  if (!vals.length) return empty;
  const lo = vals[0]!, hi = vals[vals.length - 1]!, ints = Array.from(vals).every(Number.isInteger);
  // Whole-number columns get whole-number bins (no empty slivers between integers).
  const width = ints ? Math.max(1, Math.ceil((hi - lo + 1) / bins)) : (hi - lo || 1) / bins;
  const n = ints ? Math.ceil((hi - lo + 1) / width) : bins;
  const edges = Array.from({ length: n + 1 }, (_, i) => lo + i * width);
  const bin = (v: number): number => Math.min(n - 1, Math.floor((v - lo) / width));
  const league = new Array<number>(n).fill(0), on = new Array<number>(n).fill(0), mine = new Array<number>(n).fill(0);
  for (let r = 0; r < t.n; r++) { const v = a[r]!; if (Number.isNaN(v)) continue; const b = bin(v); league[b]!++; if (teams[r] === t.userTeamId) mine[b]!++; }
  for (let i = 0; i < shown.length; i++) { const v = a[shown[i]!]!; if (!Number.isNaN(v)) on[bin(v)]!++; }
  return { edges, league, shown: on, mine };
}

/** The range filter for one histogram bin (inclusive ends, so whole-number bins don't overlap). */
export function binFilter(h: Histogram, col: string, i: number, wholeNumbers: boolean): Filter {
  const lo = h.edges[i]!, hi = h.edges[i + 1]!;
  return { kind: 'range', col, min: lo, max: wholeNumbers ? hi - 1 : hi };
}

export interface TeamUnits { team: string; units: Record<string, number>; overall: number }

/** Unit ratings per team: the mean overall of each unit's starters (its best players at those positions). */
export function teamUnits(t: Table): TeamUnits[] {
  const pos = t.text.get('pos')!, team = t.text.get('team')!, ovr = t.num.get('ovr')!;
  const by = new Map<string, Map<string, number[]>>();
  for (let r = 0; r < t.n; r++) {
    if (team[r] === 'FA') continue;
    let m = by.get(team[r]!);
    if (!m) by.set(team[r]!, (m = new Map()));
    const l = m.get(pos[r]!);
    if (l) l.push(ovr[r]!); else m.set(pos[r]!, [ovr[r]!]);
  }
  const out: TeamUnits[] = [];
  for (const [tm, m] of [...by].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    const units: Record<string, number> = {};
    for (const u of CHARTS.units) {
      const picked: number[] = [];
      for (const [p, k] of Object.entries(u.starters) as [Position, number][]) picked.push(...(m.get(p) ?? []).slice().sort((a, b) => b - a).slice(0, k));
      units[u.id] = picked.length ? Math.round(picked.reduce((s, v) => s + v, 0) / picked.length) : NaN;
    }
    const vals = Object.values(units).filter((v) => !Number.isNaN(v));
    out.push({ team: tm, units, overall: Math.round(vals.reduce((s, v) => s + v, 0) / (vals.length || 1)) });
  }
  return out;
}
