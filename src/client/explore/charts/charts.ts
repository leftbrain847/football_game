/**
 * The charts sheet: a scatter of any two columns (canvas: 2,000+ dots), a column's distribution (SVG) and unit
 * ratings by team (SVG heat table). Taps open players, a dragged box or a tapped bar becomes ordinary filters on the
 * view, so a chart is just another way to build a search.
 */
import type { ColumnDef, Table, View } from '../../../franchise/explore';
import './charts.css';
import { h, mount, t as txt, type SvgNode } from '../../teams/svg';
import { el } from '../../ui';
import { add, chip, openSheet } from '../dom';
import { setFilter } from '../edit';
import type { ExplorerContext } from '../screen';
import { binFilter, boxFilters, CHARTS, hitTest, histogram, scatterModel, teamUnits, type ColourBy, type ScatterModel } from './model';

type Tab = 'scatter' | 'histogram' | 'teams';

/** Chart colours come from CSS custom properties (explore.css), so light and dark each have their own steps. */
const css = (node: Element, name: string): string => getComputedStyle(node).getPropertyValue(name).trim();

function columnSelect(t: Table, value: string, onChange: (id: string) => void): HTMLSelectElement {
  const s = el('select', { className: 'xch-select' });
  for (const c of t.columns) if (c.kind === 'num') { const o = el('option', { text: c.label }); o.value = c.id; s.appendChild(o); }
  s.value = value;
  s.addEventListener('change', () => onChange(s.value));
  return s;
}

const legend = (items: [cls: string, label: string][]): HTMLElement =>
  el('div', { className: 'xch-legend' }, items.map(([c, l]) => el('span', {}, [el('i', { className: c }), el('span', { text: l })])));

function scatter(c: ExplorerContext, box: HTMLElement, state: { x: string; y: string; by: ColourBy }, close: () => void): void {
  const t = c.table();
  const canvas = el('canvas', { className: 'xch-canvas' });
  canvas.setAttribute('role', 'img');
  const note = el('p', { className: 'muted xch-note', text: 'Tap a dot to open the player. Drag a box to filter to it.' });
  const redraw = (): void => scatter(c, box, state, close);
  const controls = el('div', { className: 'xch-controls' }, [
    el('label', { className: 'x-field' }, [el('span', { text: 'Across' }), columnSelect(t, state.x, (v) => { state.x = v; redraw(); })]),
    el('label', { className: 'x-field' }, [el('span', { text: 'Up' }), columnSelect(t, state.y, (v) => { state.y = v; redraw(); })]),
  ]);
  const by = el('div', { className: 'x-row' }, [
    chip('By side', state.by === 'side', () => { state.by = 'side'; redraw(); }),
    ...(t.userTeamId ? [chip('My team', state.by === 'team', () => { state.by = 'team'; redraw(); })] : []),
  ]);
  const key = state.by === 'side' ? legend([['xch-k0', 'Offense'], ['xch-k1', 'Defense'], ['xch-k2', 'Special teams']]) : legend([['xch-k0', t.userTeamId ?? ''], ['xch-kx', 'Everyone else']]);
  box.replaceChildren(controls, by, key, canvas, note);

  const dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
  const w = Math.max(200, canvas.clientWidth), hgt = Math.max(200, canvas.clientHeight);
  canvas.width = Math.round(w * dpr); canvas.height = Math.round(hgt * dpr);
  const m: ScatterModel = scatterModel(t, c.rows(), state.x, state.y, w, hgt, state.by, t.userTeamId);
  const xl = t.col.get(state.x)!, yl = t.col.get(state.y)!;
  canvas.setAttribute('aria-label', `${m.points.length} players: ${xl.label} across, ${yl.label} up.`);
  const g = canvas.getContext('2d');
  if (!g) return;
  const ink = css(box, '--fg'), mute = css(box, '--x-line'), cols = [css(box, '--s1'), css(box, '--s2'), css(box, '--s3')], other = css(box, '--s-other');
  const paint = (sel?: { a: { x: number; y: number }; b: { x: number; y: number } }): void => {
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, hgt);
    g.strokeStyle = mute; g.lineWidth = 1; g.fillStyle = css(box, '--muted'); g.font = '11px system-ui, sans-serif';
    const { plot } = m;
    const sx = (v: number): number => plot.x0 + ((v - m.x.min) / (m.x.max - m.x.min)) * (plot.x1 - plot.x0);
    const sy = (v: number): number => plot.y1 - ((v - m.y.min) / (m.y.max - m.y.min)) * (plot.y1 - plot.y0);
    g.textAlign = 'center'; g.textBaseline = 'top';
    for (const v of m.x.ticks) { const x = sx(v); g.beginPath(); g.moveTo(x, plot.y0); g.lineTo(x, plot.y1); g.stroke(); g.fillText(fmtTick(xl, v), x, plot.y1 + 4); }
    g.textAlign = 'right'; g.textBaseline = 'middle';
    for (const v of m.y.ticks) { const y = sy(v); g.beginPath(); g.moveTo(plot.x0, y); g.lineTo(plot.x1, y); g.stroke(); g.fillText(fmtTick(yl, v), plot.x0 - 4, y); }
    g.globalAlpha = 0.75;
    for (const p of m.points) {
      g.fillStyle = state.by === 'team' ? (p.group === 0 ? cols[0]! : other) : cols[p.group]!;
      g.beginPath(); g.arc(p.x, p.y, CHARTS.dot, 0, Math.PI * 2); g.fill();
    }
    g.globalAlpha = 1;
    if (sel) { g.strokeStyle = ink; g.setLineDash([4, 3]); g.strokeRect(Math.min(sel.a.x, sel.b.x), Math.min(sel.a.y, sel.b.y), Math.abs(sel.b.x - sel.a.x), Math.abs(sel.b.y - sel.a.y)); g.setLineDash([]); }
  };
  paint();

  let start: { x: number; y: number } | null = null, end: { x: number; y: number } | null = null;
  const at = (e: PointerEvent): { x: number; y: number } => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  canvas.addEventListener('pointerdown', (e) => { start = at(e); end = start; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => { if (!start) return; end = at(e); paint({ a: start, b: end }); });
  canvas.addEventListener('pointerup', () => {
    const a = start, b = end;
    start = null;
    if (!a || !b) return;
    if (Math.abs(b.x - a.x) < CHARTS.minBox && Math.abs(b.y - a.y) < CHARTS.minBox) {
      paint();
      const row = hitTest(m, a.x, a.y);
      if (row !== null) { close(); c.openPlayer(row); }
      return;
    }
    let v: View = c.view();
    for (const f of boxFilters(m, state.x, state.y, a, b, { x: xl.format !== 'dec', y: yl.format !== 'dec' })) v = setFilter(v, f);
    c.apply(v);
    redraw();
  });
}

const fmtTick = (c: ColumnDef, v: number): string => (c.format === 'height' ? `${Math.floor(v / 12)}'${Math.round(v % 12)}` : String(v));

const HIST = { w: 340, h: 170, pad: { l: 30, r: 6, t: 8, b: 22 } };

function histogramChart(c: ExplorerContext, box: HTMLElement, state: { col: string }): void {
  const t = c.table(), col = t.col.get(state.col)!;
  const hst = histogram(t, state.col, c.rows());
  const { w, h: hh, pad } = HIST, n = hst.league.length, max = Math.max(1, ...hst.league);
  const bw = (w - pad.l - pad.r) / n, y = (v: number): number => hh - pad.b - (v / max) * (hh - pad.t - pad.b);
  const ints = col.format !== 'dec';
  const bars: SvgNode[] = [];
  for (let i = 0; i < n; i++) {
    const x = pad.l + i * bw + 1, bwid = Math.max(1, bw - 2);
    const lo = hst.edges[i]!, hi = ints ? hst.edges[i + 1]! - 1 : hst.edges[i + 1]!;
    bars.push(h('g', { class: 'xch-bin', 'data-bin': i }, [
      h('rect', { x: pad.l + i * bw, y: pad.t, width: bw, height: hh - pad.t - pad.b, class: 'xch-hit' }),
      h('rect', { x, y: y(hst.league[i]!), width: bwid, height: hh - pad.b - y(hst.league[i]!), class: 'xch-league', rx: 2 }),
      h('rect', { x, y: y(hst.shown[i]!), width: bwid, height: hh - pad.b - y(hst.shown[i]!), class: 'xch-shown', rx: 2 }),
      hst.mine[i] ? h('rect', { x: x + bwid / 2 - 2, y: Math.min(y(hst.mine[i]!), hh - pad.b - 4), width: 4, height: Math.max(4, hh - pad.b - y(hst.mine[i]!)), class: 'xch-mine', rx: 2 }) : null,
      txt('title', {}, `${col.label} ${lo === hi ? lo : `${Math.round(lo * 10) / 10}–${Math.round(hi * 10) / 10}`}: ${hst.league[i]} in the league, ${hst.shown[i]} shown, ${hst.mine[i]} yours`),
    ]));
  }
  const labels = [0, Math.floor(n / 2), n - 1].map((i) => txt('text', { x: pad.l + (i + 0.5) * bw, y: hh - 6, 'text-anchor': 'middle', class: 'xch-tick' }, fmtTick(col, Math.round(hst.edges[i]! * 10) / 10)));
  const svg = mount(h('svg', { viewBox: `0 0 ${w} ${hh}`, class: 'xch-hist', role: 'img', 'aria-label': `Distribution of ${col.label}` }, [
    h('line', { x1: pad.l, x2: w - pad.r, y1: hh - pad.b, y2: hh - pad.b, class: 'xch-axis' }),
    txt('text', { x: pad.l - 4, y: pad.t + 8, 'text-anchor': 'end', class: 'xch-tick' }, String(max)),
    ...bars, ...labels,
  ]));
  svg.addEventListener('click', (e) => {
    const g = (e.target as Element).closest('[data-bin]');
    if (!g) return;
    c.apply(setFilter(c.view(), binFilter(hst, state.col, Number(g.getAttribute('data-bin')), ints)));
    histogramChart(c, box, state);
  });
  box.replaceChildren(
    el('div', { className: 'xch-controls' }, [el('label', { className: 'x-field' }, [el('span', { text: 'Column' }), columnSelect(t, state.col, (v) => { state.col = v; histogramChart(c, box, state); })])]),
    legend([['xch-kl', 'League'], ['xch-ks', 'Shown'], ...(t.userTeamId ? [['xch-km', 'Your players'] as [string, string]] : [])]),
    svg,
    el('p', { className: 'muted xch-note', text: 'Tap a bar to filter to that range.' }),
  );
}

function teamsChart(c: ExplorerContext, box: HTMLElement, state: { sort: string }): void {
  const t = c.table(), rows = teamUnits(t), units = [...CHARTS.units.map((u) => ({ id: u.id, label: u.label })), { id: 'overall', label: 'All' }];
  const val = (r: (typeof rows)[number], id: string): number => (id === 'overall' ? r.overall : r.units[id]!);
  rows.sort((a, b) => val(b, state.sort) - val(a, state.sort) || (a.team < b.team ? -1 : 1));
  // Colour each column by rank among teams: one hue, light (worst) to deep (best).
  const bucket = (id: string, v: number): number => {
    const all = rows.map((r) => val(r, id)).filter((x) => !Number.isNaN(x)).sort((a, b) => a - b);
    return Math.min(8, Math.floor((all.filter((x) => x < v).length / Math.max(1, all.length)) * 9));
  };
  const head = el('tr', {}, [el('th', { text: 'Team' }), ...units.map((u) => {
    const th = el('th', {}, [el('button', { className: `xch-th${state.sort === u.id ? ' on' : ''}`, text: u.label, onClick: () => { state.sort = u.id; teamsChart(c, box, state); } })]);
    return th;
  })]);
  const body = rows.map((r) => el('tr', { className: r.team === t.userTeamId ? 'mine' : '' }, [
    el('th', {}, [el('button', { className: 'xch-team', text: r.team, onClick: () => { c.apply(setFilter(c.view(), { kind: 'set', col: 'team', values: [r.team] })); } })]),
    ...units.map((u) => { const v = val(r, u.id); return el('td', { className: Number.isNaN(v) ? '' : `q${bucket(u.id, v)}`, text: Number.isNaN(v) ? '–' : String(v) }); }),
  ]));
  box.replaceChildren(
    el('p', { className: 'muted xch-note', text: 'Each unit is the mean overall of its starters. Tap a heading to sort, a team to filter to it.' }),
    el('div', { className: 'xk-wrap' }, [el('table', { className: 'xch-teams' }, [el('thead', {}, [head]), el('tbody', {}, body)])]),
  );
}

/** The Charts button for the explorer's bottom bar. */
export function chartsTool(c: ExplorerContext): HTMLElement[] {
  const state = { tab: 'scatter' as Tab, scatter: { x: 'weight', y: 'speed', by: 'side' as ColourBy }, histogram: { col: 'speed' }, teams: { sort: 'overall' } };
  const open = (): void => {
    const s = openSheet(c.host, 'Charts');
    s.root.classList.add('xch');
    const box = el('div', { className: 'xch-box' });
    const tabs = el('div', { className: 'x-row xch-tabs' });
    const show = (tab: Tab): void => {
      state.tab = tab;
      tabs.replaceChildren(chip('Scatter', tab === 'scatter', () => show('scatter')), chip('Distribution', tab === 'histogram', () => show('histogram')), chip('Teams', tab === 'teams', () => show('teams')));
      if (tab === 'scatter') scatter(c, box, state.scatter, s.close);
      else if (tab === 'histogram') histogramChart(c, box, state.histogram);
      else teamsChart(c, box, state.teams);
    };
    add(s.body, tabs, box);
    show(state.tab);
  };
  return [el('button', { className: 'xp-tool', text: 'Charts', onClick: open })];
}
