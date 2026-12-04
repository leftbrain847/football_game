/**
 * The distribution editor: a density strip (the shape a draft class is drawn from) over a clean box plot with five
 * draggable handles, each on its own row: the median as a pin on the strip's base, the 25th / 75th as grips on the box's
 * edges, and the min / max as knobs on a rail below the box, so a max equal to the 75th never sits on top of it. Each handle's value is labelled,
 * the labels pushed apart so they never overlap. The axis can be linear or log (offered for wide ranges); a drag
 * snaps to a sensible unit for the stretch shown; the five fields are checked in order (min ≤ 25th ≤ median ≤ 75th ≤
 * max) and say what's wrong instead of moving the others. The standard is drawn faintly behind. SVG as data
 * (`boxNodes`, pure), mounted with classes only (no style attributes: the CSP allows none).
 */
import { Q75, tidyDist, type Dist } from '../../league/sandbox';
import { h, mount, t, type SvgNode } from '../teams/svg';
import { el } from '../ui';

export const BOX = {
  w: 340, pad: 16,
  /** Rows, top to bottom: value labels, density strip with the median's pin on its base, box, limit rail and its labels, axis ticks. */
  labelY: 11, densTop: 18, densBottom: 40, medY: 42, boxTop: 52, boxBottom: 70, railY: 82, railLabelY: 97, axisY: 104, tickY: 116, h: 120,
  /** Grip and knob sizes. */
  grip: { w: 8, h: 28 }, knob: 6, dot: 7,
  /** A label's width per character (px at the plot's scale) and the gap kept between labels. */
  charW: 5.6, labelGap: 4,
  /** Density strip resolution (points). */
  densityPoints: 96,
  /** Offer a log axis when the limits span at least this ratio (and start above 0). */
  logRatio: 8,
  /** About this many snap steps across the view while dragging. */
  dragSteps: 120,
} as const;

type Key = keyof Dist;
export const KEYS: readonly Key[] = ['min', 'p25', 'median', 'p75', 'max'];
const LABEL: Record<Key, string> = { min: 'Min', p25: '25th', median: 'Median', p75: '75th', max: 'Max' };

export type Scale = 'linear' | 'log';

/** Can this range be drawn on a log axis (and is it worth it)? */
export const logOffered = (limits: readonly [number, number]): boolean => limits[0] > 0 && limits[1] / limits[0] >= BOX.logRatio;

const fwd = (v: number, s: Scale): number => (s === 'log' ? Math.log(Math.max(1e-9, v)) : v);
const back = (u: number, s: Scale): number => (s === 'log' ? Math.exp(u) : u);

/** x for a value on [lo, hi]. */
export const xOf = (v: number, lo: number, hi: number, s: Scale = 'linear'): number =>
  BOX.pad + ((fwd(v, s) - fwd(lo, s)) / Math.max(1e-9, fwd(hi, s) - fwd(lo, s))) * (BOX.w - 2 * BOX.pad);
/** The value at an x. */
export const valueOfX = (x: number, lo: number, hi: number, s: Scale = 'linear'): number =>
  back(fwd(lo, s) + ((x - BOX.pad) / (BOX.w - 2 * BOX.pad)) * (fwd(hi, s) - fwd(lo, s)), s);

/** A round step: 1, 2 or 5 × a power of ten, at least `raw`. */
export function niceStep(raw: number): number {
  if (!(raw > 0) || !Number.isFinite(raw)) return 1;
  const p = 10 ** Math.floor(Math.log10(raw)), m = raw / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
}

/** The unit a drag snaps to: a round step for the stretch shown (about `BOX.dragSteps` across), never finer than `base`. */
export function snapStep(view: readonly [number, number], base: number, at: number, s: Scale = 'linear'): number {
  const span = s === 'log' ? Math.max(base, at * (Math.exp((Math.log(view[1]) - Math.log(view[0])) / BOX.dragSteps) - 1)) : (view[1] - view[0]) / BOX.dragSteps;
  return Math.max(base, niceStep(span));
}

/** `v` snapped to `step` (and to 6 decimals, so 0.1 + 0.2 reads 0.3). */
export const snap = (v: number, step: number): number => Math.round(Math.round(v / step) * step * 1e6) / 1e6;

/** Axis ticks: round values inside [lo, hi] (on a log axis 1-2-5 per decade), about `n` of them. */
export function niceTicks(lo: number, hi: number, s: Scale = 'linear', n = 4): number[] {
  if (!(hi > lo)) return [lo];
  if (s === 'log' && lo > 0) {
    const out: number[] = [];
    for (let e = Math.floor(Math.log10(lo)); e <= Math.ceil(Math.log10(hi)); e++) for (const m of [1, 2, 5]) { const v = m * 10 ** e; if (v >= lo && v <= hi) out.push(v); }
    if (out.length <= n + 2) return out;
    const keep = Math.ceil(out.length / (n + 1));
    return out.filter((_, i) => i % keep === 0);
  }
  const step = niceStep((hi - lo) / n), out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(snap(v, step / 100));
  return out;
}

/**
 * Label centres for labels wanted at `xs` (in order) with `widths`, pushed apart so none overlap (each keeps
 * `BOX.labelGap`) and kept inside [left, right]. Positions move as little as the room allows.
 */
export function spreadLabels(xs: readonly number[], widths: readonly number[], left: number, right: number): number[] {
  const n = xs.length, c = [...xs];
  const half = (i: number): number => widths[i]! / 2;
  for (let pass = 0; pass < 4; pass++) {
    for (let i = 1; i < n; i++) { const need = c[i - 1]! + half(i - 1) + BOX.labelGap + half(i); if (c[i]! < need) c[i] = need; }
    if (n) c[n - 1] = Math.min(c[n - 1]!, right - half(n - 1));
    for (let i = n - 2; i >= 0; i--) { const need = c[i + 1]! - half(i + 1) - BOX.labelGap - half(i); if (c[i]! > need) c[i] = need; }
    if (n) c[0] = Math.max(c[0]!, left + half(0));
  }
  return c;
}

/** The density of the shape at `v` (split normal: each side's spread from its quartile), 0 outside the limits. */
export function densityAt(d: Dist, v: number): number {
  if (v < d.min || v > d.max) return 0;
  const gap = v >= d.median ? d.p75 - d.median : d.median - d.p25;
  if (!(gap > 0)) return 0;
  const sd = gap / Q75, z = (v - d.median) / sd;
  return Math.exp(-0.5 * z * z) / sd;
}

/** The density strip's outline: an area over [view], scaled so its peak fills the strip. */
export function densityPath(d: Dist, view: readonly [number, number], s: Scale = 'linear'): string {
  const n = BOX.densityPoints, pts: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const x = BOX.pad + (i / n) * (BOX.w - 2 * BOX.pad);
    // On a log axis the strip shows how many players land per pixel, so the density is per unit of log value.
    const v = valueOfX(x, view[0], view[1], s), w = densityAt(d, v) * (s === 'log' ? v : 1);
    pts.push([x, w]);
  }
  const peak = Math.max(...pts.map((p) => p[1]));
  if (!(peak > 0)) return '';
  const H = BOX.densBottom - BOX.densTop, f = (v: number): string => v.toFixed(1);
  return `M${f(BOX.pad)},${BOX.densBottom} ${pts.map(([x, w]) => `L${f(x)},${f(BOX.densBottom - (w / peak) * H)}`).join(' ')} L${f(BOX.w - BOX.pad)},${BOX.densBottom} Z`;
}

/** The plot as data: density strip, the standard behind, the box and whiskers, handles, value labels, axis. */
export function boxNodes(d: Dist, std: Dist, view: readonly [number, number], fmt: (v: number) => string, s: Scale = 'linear'): SvgNode {
  const [lo, hi] = view, x = (v: number): number => xOf(Math.min(hi, Math.max(lo, v)), lo, hi, s), mid = (BOX.boxTop + BOX.boxBottom) / 2;
  const box = (q: Dist, cls: string): SvgNode[] => [
    h('line', { x1: x(q.min), x2: x(q.p25), y1: mid, y2: mid, class: `${cls}-whisker` }),
    h('line', { x1: x(q.p75), x2: x(q.max), y1: mid, y2: mid, class: `${cls}-whisker` }),
    h('rect', { x: x(q.p25), y: BOX.boxTop, width: Math.max(1, x(q.p75) - x(q.p25)), height: BOX.boxBottom - BOX.boxTop, rx: 3, class: `${cls}-box` }),
    h('line', { x1: x(q.median), x2: x(q.median), y1: BOX.boxTop, y2: BOX.boxBottom, class: `${cls}-median` }),
  ];
  const label = (k: Key): string => fmt(d[k]);
  const wOf = (k: Key): number => label(k).length * BOX.charW;
  // A value shown once: a quartile that reads the same as the median, or a max the same as the min, isn't labelled again.
  const top = (['p25', 'median', 'p75'] as Key[]).filter((k) => k === 'median' || label(k) !== label('median'));
  const rail = (['min', 'max'] as Key[]).filter((k) => k === 'min' || label(k) !== label('min'));
  const topX = spreadLabels(top.map((k) => x(d[k])), top.map(wOf), 0, BOX.w);
  const railX = spreadLabels(rail.map((k) => x(d[k])), rail.map(wOf), 0, BOX.w);
  const ticks = niceTicks(lo, hi, s);
  const dens = densityPath(d, view, s);
  return h('svg', { viewBox: `0 0 ${BOX.w} ${BOX.h}`, class: 'sb-box', role: 'img', 'aria-label': `Median ${fmt(d.median)}, middle half ${fmt(d.p25)} to ${fmt(d.p75)}, limits ${fmt(d.min)} to ${fmt(d.max)}${s === 'log' ? ' (log scale)' : ''}` }, [
    ...(dens ? [h('path', { d: dens, class: 'sb-density' })] : []),
    h('line', { x1: BOX.pad, x2: BOX.w - BOX.pad, y1: BOX.densBottom, y2: BOX.densBottom, class: 'sb-density-base' }),
    ...box(std, 'sb-std'),
    ...box(d, 'sb-cur'),
    // The limit rail: a cap from each whisker end down to its knob.
    h('line', { x1: x(d.min), x2: x(d.max), y1: BOX.railY, y2: BOX.railY, class: 'sb-rail' }),
    ...rail.map((k) => h('line', { x1: x(d[k]), x2: x(d[k]), y1: mid, y2: BOX.railY, class: 'sb-cap' })),
    h('line', { x1: BOX.pad, x2: BOX.w - BOX.pad, y1: BOX.axisY, y2: BOX.axisY, class: 'sb-axis' }),
    ...ticks.flatMap((v) => [
      h('line', { x1: x(v), x2: x(v), y1: BOX.axisY, y2: BOX.axisY + 3, class: 'sb-axis' }),
      t('text', { x: x(v), y: BOX.tickY, class: 'sb-tick mid' }, fmt(v)),
    ]),
    ...top.map((k, i) => t('text', { x: topX[i]!.toFixed(1), y: BOX.labelY, class: `sb-vlabel v-${k}` }, label(k))),
    ...rail.map((k, i) => t('text', { x: railX[i]!.toFixed(1), y: BOX.railLabelY, class: `sb-vlabel v-${k}` }, label(k))),
    // Handles last, on top: grips on the box edges, the median dot, knobs on the rail.
    ...(['p25', 'p75'] as const).map((k) => h('rect', { x: x(d[k]) - BOX.grip.w / 2, y: mid - BOX.grip.h / 2, width: BOX.grip.w, height: BOX.grip.h, rx: 3, class: `sb-handle h-${k}`, 'data-k': k })),
    h('line', { x1: x(d.median), x2: x(d.median), y1: BOX.medY, y2: BOX.boxTop, class: 'sb-cur-median' }),
    h('circle', { cx: x(d.median), cy: BOX.medY, r: BOX.dot, class: 'sb-handle h-median', 'data-k': 'median' }),
    ...rail.map((k) => h('circle', { cx: x(d[k]), cy: BOX.railY, r: BOX.knob, class: `sb-handle h-${k}`, 'data-k': k })),
  ]);
}

export interface DistEditorOptions {
  title: string;
  help?: string;
  value: Dist;
  standard: Dist;
  limits: readonly [number, number];
  /** The finest unit (what a typed value rounds to). */
  step: number;
  fmt: (v: number) => string;
  onChange: (d: Dist) => void;
  /** A note under the plot for this value ("Speed past 100 counts up to …"). */
  note?: (d: Dist) => string | null;
  /** Start on a log axis (only where `logOffered`). */
  log?: boolean;
}

/**
 * The stretch of the axis shown: the distribution and the standard with room either side, inside the limits (the
 * tripled ranges are far too wide to drag on at full width). Held still during a drag, refit after.
 */
export function viewOf(d: Dist, std: Dist, limits: readonly [number, number], s: Scale = 'linear'): [number, number] {
  const lo = Math.min(d.min, std.min), hi = Math.max(d.max, std.max);
  if (s === 'log' && limits[0] > 0) {
    const a = Math.log(Math.max(limits[0], lo)), b = Math.log(Math.max(limits[0], hi)), pad = Math.max((b - a) * 0.35, 0.05);
    return [Math.max(limits[0], Math.exp(a - pad)), Math.min(limits[1], Math.exp(b + pad))];
  }
  const pad = Math.max((hi - lo) * 0.35, 1);
  return [Math.max(limits[0], lo - pad), Math.min(limits[1], hi + pad)];
}

/** `k` set to `v`, the handles past it pushed along so the order holds (dragging the 75th past the max moves the max). */
export function pushed(d: Dist, k: Key, v: number): Dist {
  const out = { ...d, [k]: v }, i = KEYS.indexOf(k);
  KEYS.forEach((x, j) => { if (j > i) out[x] = Math.max(out[x], v); else if (j < i) out[x] = Math.min(out[x], v); });
  return out;
}

/**
 * What's wrong with typing `v` into field `k`, in plain words (null: fine). Checked in order against the neighbours
 * (min ≤ 25th ≤ median ≤ 75th ≤ max) and the limits; a typed value never moves another number.
 */
export function fieldProblem(d: Dist, k: Key, v: number, limits: readonly [number, number], fmt: (v: number) => string): string | null {
  if (!Number.isFinite(v)) return `${LABEL[k]}: type a number.`;
  if (v < limits[0] || v > limits[1]) return `${LABEL[k]} can go from ${fmt(limits[0])} to ${fmt(limits[1])}.`;
  const i = KEYS.indexOf(k), below = KEYS[i - 1], above = KEYS[i + 1];
  if (below && v < d[below]) return `${LABEL[k]} can’t be under the ${LABEL[below].toLowerCase()} (${fmt(d[below])}).`;
  if (above && v > d[above]) return `${LABEL[k]} can’t be over the ${LABEL[above].toLowerCase()} (${fmt(d[above])}).`;
  return null;
}

/** One measure's editor. Dragging a handle moves that number (pushing the others along); typing checks the order. */
export function distEditor(o: DistEditorOptions): HTMLElement {
  let d = o.value;
  const canLog = logOffered(o.limits);
  let scale: Scale = canLog && o.log ? 'log' : 'linear';
  let view = viewOf(d, o.standard, o.limits, scale);
  let dragging: Key | null = null;
  const plotBox = el('div', { className: 'sb-plot' });
  const note = el('p', { className: 'sb-note' });
  const error = el('p', { className: 'sb-field-error' });
  error.setAttribute('role', 'alert');
  const fields = new Map<Key, HTMLInputElement>();
  const set = (next: Dist, from?: Key, step = o.step): void => {
    d = tidyDist(from ? pushed(next, from, snap(next[from], step)) : next, o.limits);
    paint();
    o.onChange(d);
  };
  function paint(): void {
    if (!dragging) view = viewOf(d, o.standard, o.limits, scale);
    plotBox.replaceChildren(mount(boxNodes(d, o.standard, view, o.fmt, scale)));
    for (const [k, f] of fields) if (document.activeElement !== f && f.getAttribute('aria-invalid') !== 'true') f.value = String(snap(d[k], o.step));
    const n = o.note?.(d) ?? null;
    note.textContent = n ?? '';
    note.hidden = !n;
  }
  function wire(box: HTMLElement): void {
    const at = (e: PointerEvent): number => {
      const r = box.getBoundingClientRect();
      return valueOfX(((e.clientX - r.left) / Math.max(1, r.width)) * BOX.w, view[0], view[1], scale);
    };
    const yOf = (e: PointerEvent): number => { const r = box.getBoundingClientRect(); return ((e.clientY - r.top) / Math.max(1, r.height)) * BOX.h; };
    box.addEventListener('pointerdown', (e) => {
      const k = (e.target as Element).getAttribute?.('data-k') as Key | null;
      const v = at(e);
      // A tap off a handle grabs the nearest handle in that row: the median's pin above the box, the quartile grips on
      // it, the limit knobs on the rail below.
      const y = yOf(e);
      const pool: readonly Key[] = y > BOX.boxBottom + 4 ? ['min', 'max'] : y < BOX.boxTop - 2 ? ['median'] : ['p25', 'p75'];
      dragging = k ?? pool.reduce((best, x) => (Math.abs(d[x] - v) < Math.abs(d[best] - v) ? x : best), pool[0]!);
      box.setPointerCapture?.(e.pointerId);
      set({ ...d, [dragging]: v }, dragging, snapStep(view, o.step, v, scale));
      e.preventDefault();
    });
    box.addEventListener('pointermove', (e) => { if (dragging) { const v = at(e); set({ ...d, [dragging]: v }, dragging, snapStep(view, o.step, v, scale)); } });
    const end = (): void => { if (dragging) { dragging = null; paint(); } };
    box.addEventListener('pointerup', end);
    box.addEventListener('pointercancel', end);
  }
  const showError = (): void => {
    const bad = [...fields.values()].filter((f) => f.getAttribute('aria-invalid') === 'true').map((f) => f.dataset.err ?? '');
    error.textContent = bad[0] ?? '';
    error.hidden = !bad.length;
  };
  const inputs = el('div', { className: 'sb-fields' }, KEYS.map((k) => {
    const f = el('input', { className: 'sb-num' });
    f.type = 'number';
    f.step = String(o.step);
    f.min = String(o.limits[0]);
    f.max = String(o.limits[1]);
    f.inputMode = 'decimal';
    f.setAttribute('aria-label', `${o.title}: ${LABEL[k]}`);
    f.addEventListener('change', () => {
      const v = snap(Number(f.value), o.step);
      const p = fieldProblem(d, k, f.value.trim() === '' ? NaN : v, o.limits, o.fmt);
      if (p) { f.setAttribute('aria-invalid', 'true'); f.dataset.err = p; showError(); return; }
      f.removeAttribute('aria-invalid');
      delete f.dataset.err;
      showError();
      set({ ...d, [k]: v });
    });
    fields.set(k, f);
    return el('label', { className: 'sb-field' }, [el('span', { text: LABEL[k] }), f]);
  }));
  const reset = el('button', { className: 'ds-btn quiet sb-reset', text: 'Standard', onClick: () => {
    for (const f of fields.values()) { f.removeAttribute('aria-invalid'); delete f.dataset.err; }
    showError();
    set(o.standard);
  } });
  reset.type = 'button';
  const tools: HTMLElement[] = [reset];
  if (canLog) {
    const logBtn = el('button', { className: 'ds-btn quiet sb-reset sb-log', text: 'Log scale' });
    logBtn.type = 'button';
    logBtn.setAttribute('aria-pressed', String(scale === 'log'));
    logBtn.addEventListener('click', () => { scale = scale === 'log' ? 'linear' : 'log'; logBtn.setAttribute('aria-pressed', String(scale === 'log')); paint(); });
    tools.unshift(logBtn);
  }
  const head = el('div', { className: 'sb-ed-head' }, [
    el('div', {}, [el('h3', { className: 'sb-ed-title', text: o.title }), ...(o.help ? [el('p', { className: 'sb-ed-help', text: o.help })] : [])]),
    el('div', { className: 'sb-ed-tools' }, tools),
  ]);
  const allowed = el('p', { className: 'sb-samples', text: `Allowed ${o.fmt(o.limits[0])} to ${o.fmt(o.limits[1])}. Drag a handle, or type below.` });
  error.hidden = true;
  wire(plotBox);
  paint();
  return el('div', { className: 'sb-editor ds-card' }, [head, plotBox, allowed, inputs, error, note]);
}
