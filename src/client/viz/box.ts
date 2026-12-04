/**
 * A chart in the page: measured at its real width, drawn by a pure builder (charts.ts), redrawn when its width changes,
 * with a hover layer (a crosshair and a tooltip, drawn in SVG by attributes: no style attributes under CSP 'self') and
 * tap to pick a column (a season) or a mark (`data-i`). Text goes in as text.
 */
import { mount } from '../teams/svg';
import { el } from '../ui';
import type { Chart, Hover } from './charts';
import './viz.css';

export interface BoxOptions {
  /** A column (season index) was picked: tap, click, or Enter on the focused chart. */
  onPick?: (i: number) => void;
  /** A mark with `data-i` was picked (an era segment, a bar row). */
  onMark?: (i: number) => void;
  /** Words under the chart (what it shows, where it comes from). */
  caption?: string;
  className?: string;
}

/** An SVG element (through svg.ts's mount: its namespace is read, never written out, for the Play bundle check). */
const svgEl = (tag: string, attrs: Record<string, string | number>): SVGElement => mount({ tag, attrs, children: [] });

/** The hover layer: a crosshair line, a dot per row is left out (the tooltip names them), and a tooltip box. */
function attachHover(svg: SVGSVGElement, c: Chart, hv: Hover, o: BoxOptions): void {
  const g = svgEl('g', { class: 'vz-hover', visibility: 'hidden' });
  const line = svgEl('line', { class: 'vz-cross', x1: 0, x2: 0, y1: hv.top, y2: hv.bottom });
  const tipG = svgEl('g', { class: 'vz-tip' });
  const box = svgEl('rect', { class: 'vz-tip-box', rx: 8, x: 0, y: 0, width: 10, height: 10 });
  tipG.appendChild(box);
  g.appendChild(line); g.appendChild(tipG);
  svg.appendChild(g);
  let at = -1;
  const show = (i: number): void => {
    if (i === at) return;
    at = i;
    const x = hv.xs[i]!, tip = hv.tip(i), rows = tip.rows.slice(0, 9);
    line.setAttribute('x1', String(x)); line.setAttribute('x2', String(x));
    while (tipG.childNodes.length > 1) tipG.removeChild(tipG.lastChild!);
    const lh = 17, wd = 196, ht = 26 + rows.length * lh + (tip.rows.length > rows.length ? lh : 0);
    const title = svgEl('text', { class: 'vz-tip-title', x: 12, y: 19 });
    title.textContent = tip.title;
    tipG.appendChild(title);
    rows.forEach((r, k) => {
      const y = 26 + k * lh + 12;
      if (r.slot !== undefined) tipG.appendChild(svgEl('rect', { class: `vz-key ${r.slot === 'o' ? 'so' : `s${r.slot}`}`, x: 12, y: y - 8, width: 8, height: 8, rx: 2 }));
      const lab = svgEl('text', { class: 'vz-tip-label', x: r.slot !== undefined ? 26 : 12, y });
      lab.textContent = r.label.length > 22 ? `${r.label.slice(0, 21)}…` : r.label;
      const val = svgEl('text', { class: 'vz-tip-value', x: wd - 12, y, 'text-anchor': 'end' });
      val.textContent = r.value;
      tipG.appendChild(lab); tipG.appendChild(val);
    });
    if (tip.rows.length > rows.length) { const more = svgEl('text', { class: 'vz-tip-label', x: 12, y: 26 + rows.length * lh + 12 }); more.textContent = `+${tip.rows.length - rows.length} more`; tipG.appendChild(more); }
    box.setAttribute('width', String(wd)); box.setAttribute('height', String(ht));
    const tx = x + 14 + wd > c.w ? Math.max(2, x - 14 - wd) : x + 14;
    const ty = Math.max(2, Math.min(hv.top, c.h - ht - 2));
    tipG.setAttribute('transform', `translate(${Math.round(tx)} ${Math.round(ty)})`);
    g.setAttribute('visibility', 'visible');
  };
  const hide = (): void => { at = -1; g.setAttribute('visibility', 'hidden'); };
  const nearest = (clientX: number): number => {
    const r = svg.getBoundingClientRect(), x = ((clientX - r.left) / Math.max(1, r.width)) * c.w;
    if (x < hv.left - 12 || x > hv.right + 12) return -1;
    let best = 0;
    hv.xs.forEach((v, i) => { if (Math.abs(v - x) < Math.abs(hv.xs[best]! - x)) best = i; });
    return best;
  };
  svg.addEventListener('pointermove', (e) => { const i = nearest(e.clientX); if (i < 0) hide(); else show(i); });
  svg.addEventListener('pointerleave', hide);
  if (o.onPick) {
    svg.classList.add('vz-pickable');
    svg.addEventListener('click', (e) => { const i = nearest(e.clientX); if (i >= 0) o.onPick!(i); });
  }
  // Keyboard: arrows walk the seasons, Enter picks.
  svg.setAttribute('tabindex', '0');
  svg.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); show(Math.max(0, Math.min(hv.xs.length - 1, (at < 0 ? hv.xs.length - 1 : at) + (e.key === 'ArrowRight' ? 1 : -1)))); }
    else if (e.key === 'Enter' && at >= 0 && o.onPick) o.onPick(at);
    else if (e.key === 'Escape') hide();
  });
  svg.addEventListener('blur', hide);
}

/** A chart that fills its box's width: built now at the measured width, rebuilt when the width changes. */
export function chartBox(build: (w: number) => Chart, o: BoxOptions = {}): HTMLElement {
  const host = el('div', { className: 'vz-host' });
  const box = el('figure', { className: `vz-box ${o.className ?? ''}` }, [host, ...(o.caption ? [el('figcaption', { className: 'vz-cap', text: o.caption })] : [])]);
  let drawn = 0;
  const draw = (): void => {
    const w = Math.round(host.clientWidth || box.clientWidth || 360);
    if (Math.abs(w - drawn) < 6) return;
    drawn = w;
    const c = build(w), svg = mount(c.node) as SVGSVGElement;
    if (c.hover) attachHover(svg, c, c.hover, o);
    if (o.onMark) {
      svg.classList.add('vz-pickable');
      svg.addEventListener('click', (e) => {
        const m = (e.target as Element).closest('[data-i]');
        if (m) o.onMark!(Number(m.getAttribute('data-i')));
      });
    }
    host.replaceChildren(svg);
  };
  // Draw once the box is in the page (it has a width then), and again whenever that width changes.
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => draw()) : null;
  ro?.observe(host);
  queueMicrotask(draw);
  return box;
}
