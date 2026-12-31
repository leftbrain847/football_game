/**
 * The insight charts as SVG trees (data): a share stream over seasons, lines over seasons, an era ribbon, horizontal
 * bars and sparklines. Pure: same numbers and width, same drawing. Drawn at the width they will show at (1 unit =
 * 1 CSS pixel), so text stays its real size on a phone and a desk; `box.ts` measures, mounts and redraws on resize.
 * No style attributes (CSP 'self'): every mark carries a class (viz.css colours it: `.s1`–`.s8` the palette's slots,
 * `.so` Other), and text goes in as text. Each chart also says how to hover it (`Hover`: one column per season).
 */
import { h, t, type SvgNode } from '../teams/svg';

export const VIZ = {
  /** Room for axis labels: left, right, top, bottom. */
  pad: { l: 40, r: 14, t: 12, b: 24 },
  /** Most x labels across 100 px of width. */
  xLabelsPer100: 1.4,
  /** Gap between stacked bands and between bars (px). */
  gap: 1.5,
  /** Era ribbon: height and the narrowest segment that gets a label (px). */
  /** `charPx`: a label character's width (12 px text), to cut labels to their segment. */
  ribbon: { h: 44, labelMin: 64, charPx: 6.9 },
  /** Bars: row height, label column share. */
  bars: { row: 30, stackedRow: 38, labelShare: 0.42, charPx: 6.4 },
};

const r1 = (v: number): number => Math.round(v * 10) / 10;

export interface TipRow { slot?: number | 'o'; label: string; value: string }
export interface Hover {
  /** Column centres (px) and the band each covers. */
  xs: number[];
  top: number;
  bottom: number;
  left: number;
  right: number;
  /** The tooltip for column i: a title and rows. */
  tip(i: number): { title: string; rows: TipRow[] };
}
export interface Chart { node: SvgNode; w: number; h: number; hover?: Hover; label: string }

export interface Marker { x: number; label: string; kind?: 'rule' | 'pick' }

/** Seasons to label: evenly spaced, first and last included, as many as fit. */
export function seasonTicks(xs: readonly number[], width: number): number[] {
  const most = Math.max(2, Math.floor((width / 100) * VIZ.xLabelsPer100));
  if (xs.length <= most) return [...xs];
  const out = new Set<number>();
  for (let i = 0; i < most; i++) out.add(xs[Math.round((i * (xs.length - 1)) / (most - 1))]!);
  return [...out];
}

interface Scale { x: (i: number) => number; y: (v: number) => number; x0: number; x1: number; y0: number; y1: number }
function scale(n: number, w: number, hh: number, lo: number, hi: number, pad = VIZ.pad): Scale {
  const x0 = pad.l, x1 = w - pad.r, y0 = hh - pad.b, y1 = pad.t;
  return {
    x: (i) => r1(n <= 1 ? (x0 + x1) / 2 : x0 + (i / (n - 1)) * (x1 - x0)),
    y: (v) => r1(hi === lo ? (y0 + y1) / 2 : y0 - ((v - lo) / (hi - lo)) * (y0 - y1)),
    x0, x1, y0, y1,
  };
}

function xAxis(s: Scale, seasons: readonly number[], w: number, hh: number): SvgNode[] {
  return [
    h('line', { class: 'vz-axis', x1: s.x0, x2: s.x1, y1: s.y0 + 0.5, y2: s.y0 + 0.5 }),
    ...seasonTicks(seasons, w).map((y) => t('text', { class: 'vz-tick', x: s.x(seasons.indexOf(y)), y: hh - 7, 'text-anchor': 'middle' }, String(y))),
  ];
}

function yGrid(s: Scale, values: readonly number[], fmt: (v: number) => string): SvgNode[] {
  return values.flatMap((v) => [
    h('line', { class: 'vz-grid', x1: s.x0, x2: s.x1, y1: s.y(v), y2: s.y(v) }),
    t('text', { class: 'vz-tick', x: s.x0 - 6, y: s.y(v) + 4, 'text-anchor': 'end' }, fmt(v)),
  ]);
}

function markers(s: Scale, seasons: readonly number[], ms: readonly Marker[]): SvgNode[] {
  return ms.flatMap((m) => {
    const i = seasons.indexOf(m.x);
    if (i < 0) return [];
    const x = s.x(i) - (seasons.length > 1 ? (s.x(1) - s.x(0)) / 2 : 0);
    return [h('line', { class: `vz-marker ${m.kind ?? 'rule'}`, x1: r1(x), x2: r1(x), y1: s.y1 - 4, y2: s.y0 }), h('circle', { class: `vz-marker-dot ${m.kind ?? 'rule'}`, cx: r1(x), cy: s.y1 - 4, r: 3 }, [t('title', {}, m.label)])];
  });
}

const pct = (v: number): string => `${Math.round(v * 100)}%`;

export interface StreamInput {
  seasons: number[];
  series: { key: string; label: string; slot: number; values: number[] }[];
  other: number[];
  markers?: Marker[];
  label: string;
  /** A key drawn on top, the rest dimmed. */
  focus?: string;
}

/**
 * Shares over seasons stacked to 100%: the largest series at the bottom, Other on top. Bands are separated by a
 * thin surface gap; a focused series stays bright and the rest dim.
 */
export function streamChart(o: StreamInput, w: number, hh = 240): Chart {
  const n = o.seasons.length, s = scale(n, w, hh, 0, 1);
  const layers = [...o.series.map((x) => ({ slot: String(x.slot), label: x.label, key: x.key, v: x.values })), { slot: 'o', label: 'Other', key: '', v: o.other }];
  const base = new Array<number>(n).fill(0);
  const bands: SvgNode[] = [];
  const step = n > 1 ? (s.x(1) - s.x(0)) / 2 : (s.x1 - s.x0) / 2;
  const xl = (i: number): number => (i === 0 ? s.x0 : s.x(i)), xr = (i: number): number => (i === n - 1 ? s.x1 : s.x(i));
  for (const L of layers) {
    const lo = base.slice(), hi = base.map((b, i) => Math.min(1, b + (L.v[i] ?? 0)));
    hi.forEach((v, i) => { base[i] = v; });
    if (L.v.every((v) => !v)) continue;
    const top = hi.map((v, i) => `${xl(i)},${s.y(v)} ${xr(i)},${s.y(v)}`), bot = lo.map((v, i) => `${xr(i)},${s.y(v)} ${xl(i)},${s.y(v)}`).reverse();
    // Steps, not curves: each season is its own column of truth.
    const pts = n === 1 ? [`${s.x0},${s.y(hi[0]!)}`, `${s.x1},${s.y(hi[0]!)}`, `${s.x1},${s.y(lo[0]!)}`, `${s.x0},${s.y(lo[0]!)}`].join(' ') : [...top, ...bot].join(' ');
    const dim = o.focus !== undefined && o.focus !== L.key ? ' dim' : '';
    bands.push(h('polygon', { class: `vz-band ${L.slot === 'o' ? 'so' : `s${L.slot}`}${dim}`, points: pts }, [t('title', {}, L.label)]));
  }
  void step;
  const node = h('svg', { class: 'vz vz-stream', viewBox: `0 0 ${w} ${hh}`, width: w, height: hh, role: 'img', 'aria-label': o.label }, [
    ...yGrid(s, [0, 0.5, 1], pct),
    h('g', { class: 'vz-bands' }, bands),
    ...xAxis(s, o.seasons, w, hh),
    ...markers(s, o.seasons, o.markers ?? []),
  ]);
  return {
    node, w, h: hh, label: o.label,
    hover: {
      xs: o.seasons.map((_, i) => s.x(i)), top: s.y1, bottom: s.y0, left: s.x0, right: s.x1,
      tip: (i) => ({
        title: String(o.seasons[i]),
        rows: [...layers].map((L) => ({ slot: L.slot === 'o' ? ('o' as const) : Number(L.slot), label: L.label, value: pct(L.v[i] ?? 0), v: L.v[i] ?? 0 }))
          .filter((r) => r.v >= 0.005).sort((a, b) => b.v - a.v).map(({ v: _, ...r }) => r),
      }),
    },
  };
}

export interface LineInput {
  seasons: number[];
  series: { label: string; slot: number; values: (number | null)[] }[];
  fmt: (v: number) => string;
  label: string;
  min?: number;
  max?: number;
  zero?: boolean;
  markers?: Marker[];
  /** A season to ring (the one a page is about). */
  ring?: number;
  /** How sure the first series is: a shaded band this far each side of its values (null: none there). In the tooltip too. */
  error?: (number | null)[];
}

/** Up to four lines over the seasons (gaps where a season has no value), a zero line when the range crosses it. */
export function lineChart(o: LineInput, w: number, hh = 180): Chart {
  const err = (o.error ?? []).flatMap((e, i) => { const v = o.series[0]?.values[i]; return e === null || v === null || v === undefined ? [] : [{ i, lo: v - e, hi: v + e }]; });
  const vals = [...o.series.flatMap((x) => x.values).filter((v): v is number => v !== null), ...err.flatMap((e) => [e.lo, e.hi])];
  let lo = o.min ?? (vals.length ? Math.min(...vals) : 0), hi = o.max ?? (vals.length ? Math.max(...vals) : 1);
  if (o.zero) { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
  if (hi === lo) { hi += 1; lo -= o.min === undefined ? 1 : 0; }
  const padY = (hi - lo) * 0.08;
  if (o.min === undefined) lo -= padY;
  if (o.max === undefined) hi += padY;
  const n = o.seasons.length, s = scale(n, w, hh, lo, hi);
  // The band in runs of neighbouring seasons (a season alone gets none: there is no width to shade).
  const runs: (typeof err)[] = [];
  for (const e of err) { const r = runs[runs.length - 1]; if (r && r[r.length - 1]!.i === e.i - 1) r.push(e); else runs.push([e]); }
  const band = runs.filter((r) => r.length > 1).map((r) => h('polygon', { class: `vz-err s${o.series[0]!.slot}`, points: [...r.map((e) => `${s.x(e.i)},${s.y(e.hi)}`), ...[...r].reverse().map((e) => `${s.x(e.i)},${s.y(e.lo)}`)].join(' ') }));
  const lines = o.series.map((x) => {
    const segs: string[][] = [];
    x.values.forEach((v, i) => { if (v === null) { segs.push([]); return; } (segs[segs.length - 1] ?? segs[segs.push([]) - 1]!).push(`${s.x(i)},${s.y(v)}`); });
    const last = x.values.reduce<number>((k, v, i) => (v !== null ? i : k), -1);
    return h('g', { class: `vz-line-g s${x.slot}` }, [
      ...segs.filter((g) => g.length > 1).map((g) => h('polyline', { class: `vz-line s${x.slot}`, points: g.join(' ') })),
      ...segs.filter((g) => g.length === 1).map((g) => { const [cx, cy] = g[0]!.split(','); return h('circle', { class: `vz-dot s${x.slot}`, cx: cx!, cy: cy!, r: 2.5 }); }),
      ...(last >= 0 ? [h('circle', { class: `vz-end s${x.slot}`, cx: s.x(last), cy: s.y(x.values[last]!), r: 3.5 })] : []),
    ]);
  });
  const ticks = [lo + padY * (o.min === undefined ? 1 : 0), hi - padY * (o.max === undefined ? 1 : 0)];
  const ringI = o.ring !== undefined ? o.seasons.indexOf(o.ring) : -1;
  const node = h('svg', { class: 'vz vz-lines', viewBox: `0 0 ${w} ${hh}`, width: w, height: hh, role: 'img', 'aria-label': o.label }, [
    ...yGrid(s, ticks, o.fmt),
    ...(o.zero && lo < 0 && hi > 0 ? [h('line', { class: 'vz-zero', x1: s.x0, x2: s.x1, y1: s.y(0), y2: s.y(0) })] : []),
    ...(ringI >= 0 ? [h('rect', { class: 'vz-ring', x: r1(s.x(ringI) - 6), y: s.y1, width: 12, height: r1(s.y0 - s.y1), rx: 3 })] : []),
    ...band,
    ...lines,
    ...xAxis(s, o.seasons, w, hh),
    ...markers(s, o.seasons, o.markers ?? []),
  ]);
  return {
    node, w, h: hh, label: o.label,
    hover: {
      xs: o.seasons.map((_, i) => s.x(i)), top: s.y1, bottom: s.y0, left: s.x0, right: s.x1,
      tip: (i) => ({ title: String(o.seasons[i]), rows: o.series.map((x, k) => { const e = k === 0 ? o.error?.[i] : null; return { slot: x.slot, label: x.label, value: x.values[i] === null ? '–' : `${o.fmt(x.values[i]!)}${e ? ` ±${o.fmt(e).replace('+', '')}` : ''}` }; }) }),
    },
  };
}

/** Text cut to fit `px` at `charPx` a character (with an ellipsis), or '' when not even a few characters fit. */
export function fit(text: string, px: number, charPx: number): string {
  const n = Math.floor(px / charPx);
  if (text.length <= n) return text;
  return n < 4 ? '' : `${text.slice(0, n - 1).trimEnd()}…`;
}

/**
 * A label's shorter forms, longest first: as it is, without its parenthetical ("Cover 3 (Nickel)" → "Cover 3"), its
 * blitzers as "+2", then only its first part ("Slant · medium · quick" → "Slant"). Whole words only, never cut.
 */
export function shortForms(label: string): string[] {
  const noParen = label.replace(/\s*\([^)]*\)\s*$/, '');
  const blitz = noParen.replace(/, (\d+) blitzing$/, ' +$1');
  const first = blitz.split(' · ')[0]!;
  return [...new Set([label, noParen, blitz, first].filter((x) => x.length))];
}

/** The longest short form of `label` that fits whole in `px`, or '' (the legend and the tap carry it then). */
export function fitWhole(label: string, px: number, charPx: number): string {
  return shortForms(label).find((x) => x.length * charPx <= px) ?? '';
}

export interface RibbonSeg { from: number; to: number; slot: number; label: string; sub?: string }

/** The eras as one ribbon across the seasons: a segment per era in its family's colour, labelled where it fits. */
export function eraRibbon(segs: readonly RibbonSeg[], seasons: readonly number[], w: number, label: string, ms: readonly Marker[] = []): Chart {
  const hh = VIZ.ribbon.h + 22, pad = { ...VIZ.pad, l: 8, r: 8, t: 4, b: 22 };
  const n = seasons.length, first = seasons[0] ?? 0, span = Math.max(1, n);
  const x = (season: number): number => r1(pad.l + ((season - first) / span) * (w - pad.l - pad.r));
  const kids: SvgNode[] = segs.map((g, k) => {
    const x0 = x(g.from) + (k ? VIZ.gap : 0), x1 = x(g.to + 1) - VIZ.gap, wd = Math.max(1, r1(x1 - x0));
    return h('g', { class: `vz-era ${g.slot ? `s${g.slot}` : 'open'}`, 'data-i': k }, [
      h('rect', { class: 'vz-era-bar', x: x0, y: pad.t, width: wd, height: VIZ.ribbon.h, rx: 4 }),
      ...(wd >= VIZ.ribbon.labelMin ? [
        t('text', { class: 'vz-era-label', x: r1(x0 + 8), y: pad.t + 18 }, fitWhole(g.label, wd - 14, VIZ.ribbon.charPx)),
        ...(g.sub ? [t('text', { class: 'vz-era-sub', x: r1(x0 + 8), y: pad.t + 34 }, fitWhole(g.sub, wd - 14, VIZ.ribbon.charPx))] : []),
      ] : []),
      t('title', {}, `${g.label}${g.sub ? `, ${g.sub}` : ''}`),
    ]);
  });
  const ticks = seasonTicks(seasons, w).map((y) => t('text', { class: 'vz-tick', x: r1(x(y) + (w - pad.l - pad.r) / span / 2), y: hh - 6, 'text-anchor': 'middle' }, String(y)));
  // Markers as short ticks above and below the ribbon, so they never cross a label.
  const mk = ms.flatMap((m) => [
    h('line', { class: `vz-marker ${m.kind ?? 'rule'}`, x1: x(m.x), x2: x(m.x), y1: pad.t - 3, y2: pad.t + 6 }, [t('title', {}, m.label)]),
    h('line', { class: `vz-marker ${m.kind ?? 'rule'}`, x1: x(m.x), x2: x(m.x), y1: pad.t + VIZ.ribbon.h - 6, y2: pad.t + VIZ.ribbon.h + 3 }),
  ]);
  return { node: h('svg', { class: 'vz vz-ribbon', viewBox: `0 0 ${w} ${hh}`, width: w, height: hh, role: 'img', 'aria-label': label }, [...kids, ...mk, ...ticks]), w, h: hh, label };
}

export interface BarItem { key: string; label: string; value: number; slot?: number; note?: string }

/** Horizontal bars, one row each, label left, value at the bar's end. `signed`: bars grow either way from a centre. */
export function barList(items: readonly BarItem[], w: number, o: { fmt: (v: number) => string; label: string; signed?: boolean; max?: number }): Chart {
  const side = Math.round(w * VIZ.bars.labelShare), vw = 52;
  // Labels go beside the bars when every one fits whole there; else each sits on its own line above its bar.
  const stacked = items.some((i) => fitWhole(i.label, side - 4, VIZ.bars.charPx) !== i.label);
  const row = stacked ? VIZ.bars.stackedRow : VIZ.bars.row, hh = Math.max(row, items.length * row) + 4, lw = stacked ? -8 : side;
  const x0 = lw + 8, x1 = w - vw;
  const hi = o.max ?? Math.max(1e-9, ...items.map((i) => Math.abs(i.value)));
  const mid = o.signed ? r1((x0 + x1) / 2) : x0;
  const sx = (v: number): number => (o.signed ? r1(mid + (v / hi) * ((x1 - x0) / 2)) : r1(x0 + (Math.max(0, v) / hi) * (x1 - x0)));
  const rows = items.map((it, k) => {
    const y = 2 + k * row, a = Math.min(mid, sx(it.value)), b = Math.max(mid, sx(it.value));
    const cls = it.slot ? `s${it.slot}` : o.signed ? (it.value >= 0 ? 'up' : 'down') : 'plain';
    return h('g', { class: 'vz-bar-row', 'data-i': k }, [
      h('rect', { class: 'vz-hit', x: 0, y, width: w, height: row }),
      t('text', { class: 'vz-bar-label', x: 0, y: stacked ? y + 13 : y + row / 2 + 4 }, stacked ? fitWhole(it.label, w - 4, VIZ.bars.charPx) || fit(it.label, w - 4, VIZ.bars.charPx) : it.label),
      h('rect', { class: `vz-bar ${cls}`, x: a, y: stacked ? y + 20 : y + 8, width: Math.max(2, r1(b - a)), height: stacked ? 10 : row - 16, rx: 3 }),
      t('text', { class: 'vz-bar-value', x: w, y: stacked ? y + 29 : y + row / 2 + 4, 'text-anchor': 'end' }, o.fmt(it.value)),
      t('title', {}, `${it.label}: ${o.fmt(it.value)}${it.note ? ` (${it.note})` : ''}`),
    ]);
  });
  return {
    node: h('svg', { class: 'vz vz-bars', viewBox: `0 0 ${w} ${hh}`, width: w, height: hh, role: 'img', 'aria-label': o.label }, [
      ...(o.signed ? [h('line', { class: 'vz-zero', x1: mid, x2: mid, y1: 0, y2: hh })] : []),
      ...rows,
    ]),
    w, h: hh, label: o.label,
  };
}

/** A small line, no axes (a trend beside a number). */
export function sparkline(values: readonly (number | null)[], w = 96, hh = 28, slot = 1, label = ''): Chart {
  const vs = values.filter((v): v is number => v !== null);
  const lo = vs.length ? Math.min(...vs) : 0, hi = vs.length ? Math.max(...vs) : 1;
  const s = scale(values.length, w, hh, lo, hi === lo ? lo + 1 : hi, { l: 2, r: 4, t: 4, b: 4 });
  const pts = values.map((v, i) => (v === null ? null : `${s.x(i)},${s.y(v)}`)).filter((p): p is string => p !== null);
  const last = values.reduce<number>((k, v, i) => (v !== null ? i : k), -1);
  return {
    node: h('svg', { class: 'vz vz-spark', viewBox: `0 0 ${w} ${hh}`, width: w, height: hh, role: 'img', 'aria-label': label }, [
      ...(pts.length > 1 ? [h('polyline', { class: `vz-line s${slot}`, points: pts.join(' ') })] : []),
      ...(last >= 0 ? [h('circle', { class: `vz-end s${slot}`, cx: s.x(last), cy: s.y(values[last]!), r: 2.5 })] : []),
    ]),
    w, h: hh, label,
  };
}
