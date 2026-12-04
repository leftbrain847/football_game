/**
 * The distribution editor: a box plot with five draggable handles (min, 25th, median, 75th, max), five number fields,
 * the standard drawn faintly behind it, and sample values at fixed quantiles. SVG as data (`boxNodes`, pure), mounted
 * with classes only (no style attributes: the CSP allows none).
 */
import { quantile, tidyDist, type Dist } from '../../league/sandbox';
import { h, mount, t, type SvgNode } from '../teams/svg';
import { el } from '../ui';

export const BOX = { w: 340, h: 64, pad: 14, axisY: 52, boxTop: 14, boxBottom: 38, samples: [0.05, 0.2, 0.35, 0.5, 0.65, 0.8, 0.95] } as const;

type Key = keyof Dist;
const KEYS: readonly Key[] = ['min', 'p25', 'median', 'p75', 'max'];
const LABEL: Record<Key, string> = { min: 'Min', p25: '25th', median: 'Median', p75: '75th', max: 'Max' };

/** x for a value on [lo, hi]. */
export const xOf = (v: number, lo: number, hi: number): number => BOX.pad + ((v - lo) / Math.max(1e-9, hi - lo)) * (BOX.w - 2 * BOX.pad);
/** The value at an x. */
export const valueOfX = (x: number, lo: number, hi: number): number => lo + ((x - BOX.pad) / (BOX.w - 2 * BOX.pad)) * (hi - lo);

/** The plot as data: the standard behind, the box, whiskers, sample dots, handles, the axis ends. */
export function boxNodes(d: Dist, std: Dist, limits: readonly [number, number], fmt: (v: number) => string): SvgNode {
  const [lo, hi] = limits, x = (v: number): number => xOf(v, lo, hi), mid = (BOX.boxTop + BOX.boxBottom) / 2;
  const box = (q: Dist, cls: string): SvgNode[] => [
    h('line', { x1: x(q.min), x2: x(q.p25), y1: mid, y2: mid, class: `${cls}-whisker` }),
    h('line', { x1: x(q.p75), x2: x(q.max), y1: mid, y2: mid, class: `${cls}-whisker` }),
    h('rect', { x: x(q.p25), y: BOX.boxTop, width: Math.max(1, x(q.p75) - x(q.p25)), height: BOX.boxBottom - BOX.boxTop, rx: 3, class: `${cls}-box` }),
    h('line', { x1: x(q.median), x2: x(q.median), y1: BOX.boxTop, y2: BOX.boxBottom, class: `${cls}-median` }),
  ];
  return h('svg', { viewBox: `0 0 ${BOX.w} ${BOX.h}`, class: 'sb-box', role: 'img', 'aria-label': `Median ${fmt(d.median)}, middle half ${fmt(d.p25)} to ${fmt(d.p75)}, limits ${fmt(d.min)} to ${fmt(d.max)}` }, [
    h('line', { x1: BOX.pad, x2: BOX.w - BOX.pad, y1: BOX.axisY, y2: BOX.axisY, class: 'sb-axis' }),
    t('text', { x: BOX.pad, y: BOX.h - 1, class: 'sb-tick' }, fmt(lo)),
    t('text', { x: BOX.w - BOX.pad, y: BOX.h - 1, class: 'sb-tick end' }, fmt(hi)),
    ...box(std, 'sb-std'),
    ...box(d, 'sb-cur'),
    ...BOX.samples.map((u) => h('circle', { cx: x(quantile(d, u)), cy: BOX.axisY, r: 2.5, class: 'sb-sample' })),
    ...KEYS.map((k) => h('circle', { cx: x(d[k]), cy: k === 'min' || k === 'max' ? mid : k === 'median' ? BOX.boxTop : BOX.boxBottom, r: 7, class: `sb-handle h-${k}`, 'data-k': k })),
  ]);
}

export interface DistEditorOptions {
  title: string;
  help?: string;
  value: Dist;
  standard: Dist;
  limits: readonly [number, number];
  step: number;
  fmt: (v: number) => string;
  onChange: (d: Dist) => void;
  /** A note under the plot for this value ("Speed past 100 counts up to …"). */
  note?: (d: Dist) => string | null;
}

/**
 * The stretch of the axis shown: the distribution and the standard with room either side, inside the limits (the
 * tripled ranges are far too wide to drag on at full width). Held still during a drag, refit after.
 */
export function viewOf(d: Dist, std: Dist, limits: readonly [number, number]): [number, number] {
  const lo = Math.min(d.min, std.min), hi = Math.max(d.max, std.max), pad = Math.max((hi - lo) * 0.5, 1);
  return [Math.max(limits[0], lo - pad), Math.min(limits[1], hi + pad)];
}

/** `k` set to `v`, the handles past it pushed along so the order holds (dragging the 75th past the max moves the max). */
export function pushed(d: Dist, k: Key, v: number): Dist {
  const out = { ...d, [k]: v }, i = KEYS.indexOf(k);
  KEYS.forEach((x, j) => { if (j > i) out[x] = Math.max(out[x], v); else if (j < i) out[x] = Math.min(out[x], v); });
  return out;
}

/** One measure's editor. Dragging a handle moves that number; the others hold their order. */
export function distEditor(o: DistEditorOptions): HTMLElement {
  let d = o.value;
  let view = viewOf(d, o.standard, o.limits);
  let dragging: Key | null = null;
  const plotBox = el('div', { className: 'sb-plot' });
  const samples = el('p', { className: 'sb-samples' });
  const note = el('p', { className: 'sb-note' });
  const fields = new Map<Key, HTMLInputElement>();
  const round = (v: number): number => Math.round(Math.round(v / o.step) * o.step * 1e6) / 1e6;
  const set = (next: Dist, from?: Key): void => {
    d = tidyDist(from ? pushed(next, from, round(next[from])) : next, o.limits);
    paint();
    o.onChange(d);
  };
  function paint(): void {
    if (!dragging) view = viewOf(d, o.standard, o.limits);
    plotBox.replaceChildren(mount(boxNodes(d, o.standard, view, o.fmt)));
    for (const [k, f] of fields) if (document.activeElement !== f) f.value = String(Math.round(d[k] * 100) / 100);
    samples.textContent = `Samples: ${BOX.samples.map((u) => o.fmt(quantile(d, u))).join(' · ')}. Allowed ${o.fmt(o.limits[0])} to ${o.fmt(o.limits[1])}.`;
    const n = o.note?.(d) ?? null;
    note.textContent = n ?? '';
    note.hidden = !n;
  }
  // Listeners on the plot's box (it stays while the drawing inside is redrawn, so a drag keeps its pointer).
  function wire(svg: HTMLElement): void {
    const at = (e: PointerEvent): number => {
      const r = svg.getBoundingClientRect();
      return valueOfX(((e.clientX - r.left) / Math.max(1, r.width)) * BOX.w, view[0], view[1]);
    };
    svg.addEventListener('pointerdown', (e) => {
      const k = (e.target as Element).getAttribute?.('data-k') as Key | null;
      // A tap on the plot (not a handle) grabs the nearest handle.
      const v = at(e);
      dragging = k ?? KEYS.reduce((best, x) => (Math.abs(d[x] - v) < Math.abs(d[best] - v) ? x : best), 'median' as Key);
      svg.setPointerCapture?.(e.pointerId);
      set({ ...d, [dragging]: v }, dragging);
      e.preventDefault();
    });
    svg.addEventListener('pointermove', (e) => { if (dragging) set({ ...d, [dragging]: at(e) }, dragging); });
    const end = (): void => { if (dragging) { dragging = null; paint(); } };
    svg.addEventListener('pointerup', end);
    svg.addEventListener('pointercancel', end);
  }
  const inputs = el('div', { className: 'sb-fields' }, KEYS.map((k) => {
    const f = el('input', { className: 'sb-num' });
    f.type = 'number';
    f.step = String(o.step);
    f.min = String(o.limits[0]);
    f.max = String(o.limits[1]);
    f.inputMode = 'decimal';
    f.setAttribute('aria-label', `${o.title}: ${LABEL[k]}`);
    f.addEventListener('change', () => { const v = Number(f.value); if (Number.isFinite(v)) set({ ...d, [k]: v }, k); });
    fields.set(k, f);
    return el('label', { className: 'sb-field' }, [el('span', { text: LABEL[k] }), f]);
  }));
  const reset = el('button', { className: 'ds-btn quiet sb-reset', text: 'Standard', onClick: () => set(o.standard) });
  reset.type = 'button';
  const head = el('div', { className: 'sb-ed-head' }, [
    el('div', {}, [el('h3', { className: 'sb-ed-title', text: o.title }), ...(o.help ? [el('p', { className: 'sb-ed-help', text: o.help })] : [])]),
    reset,
  ]);
  wire(plotBox);
  paint();
  return el('div', { className: 'sb-editor ds-card' }, [head, plotBox, samples, inputs, note]);
}
