/**
 * Design system components (DOM). Styles in ds/components.css, tokens in ds/tokens.css; docs/design-system.md.
 * Text always goes in as text; no inline styles (the CSP allows none): sizes and colours are classes.
 */
import { mount } from '../teams/svg';
import { keepState, sameState } from '../nav/keep';
import { el } from '../ui';
import { compareCells, deltaTone, fmtDelta, nextSort, sortOrder, sparkline, type Cell, type SortState } from './data';

type Kid = Node | null | undefined | false;
const kids = (list: Kid[]): Node[] => list.filter((n): n is Node => !!n);

// ---------- Buttons ----------

export type ButtonKind = 'primary' | 'secondary' | 'quiet' | 'danger';
/** A button: primary (gold, one per screen), secondary (outlined), quiet (text) or danger. */
export function button(label: string, onClick: () => void, kind: ButtonKind = 'secondary', extra = ''): HTMLButtonElement {
  return el('button', { className: `ds-btn ${kind}${extra ? ` ${extra}` : ''}`, text: label, onClick });
}

// ---------- Page structure ----------

export interface PageHeaderOptions {
  /** The small line above the title: where you are ("League · 2031"). */
  kicker?: string;
  title: string;
  /** One line under the title. */
  sub?: string;
  /** Buttons on the right (or under it on a phone). */
  actions?: Node[];
  /** A trail above it all: [label, go][]; the last is where you are (not a link). */
  crumbs?: readonly (readonly [string, (() => void) | null])[];
  /** Big display title (a section's front page). */
  big?: boolean;
}

/** A page's head: breadcrumbs, kicker, a title set in the display cut, a line, actions. */
export function pageHeader(o: PageHeaderOptions): HTMLElement {
  return el('header', { className: `ds-pagehead${o.big ? ' big' : ''}` }, kids([
    o.crumbs?.length ? breadcrumb(o.crumbs) : null,
    el('div', { className: 'ds-pagehead-row' }, kids([
      el('div', { className: 'ds-pagehead-txt' }, kids([
        o.kicker ? el('span', { className: 'ds-kicker', text: o.kicker }) : null,
        el('h1', { className: 'ds-title', text: o.title }),
        o.sub ? el('p', { className: 'ds-sub', text: o.sub }) : null,
      ])),
      o.actions?.length ? el('div', { className: 'ds-pagehead-actions' }, o.actions) : null,
    ])),
  ]));
}

/** A breadcrumb trail. Each crumb with a `go` is a link-like button; the last is the current page. */
export function breadcrumb(crumbs: readonly (readonly [string, (() => void) | null])[]): HTMLElement {
  const nav = el('nav', { className: 'ds-crumbs' });
  nav.setAttribute('aria-label', 'Where you are');
  crumbs.forEach(([label, go], i) => {
    if (i) nav.appendChild(el('span', { className: 'ds-crumb-sep', text: '/' }));
    const last = i === crumbs.length - 1;
    if (go && !last) nav.appendChild(el('button', { className: 'ds-crumb', text: label, onClick: go }));
    else {
      const s = el('span', { className: 'ds-crumb here', text: label });
      if (last) s.setAttribute('aria-current', 'page');
      nav.appendChild(s);
    }
  });
  return nav;
}

export interface SectionOptions {
  title: string;
  /** A short line under the title. */
  sub?: string;
  /** A quiet action on the right ("See all"). */
  aside?: { label: string; onClick: () => void };
  className?: string;
}

/** A titled section of a page. */
export function section(o: SectionOptions, children: Kid[]): HTMLElement {
  return el('section', { className: `ds-section${o.className ? ` ${o.className}` : ''}` }, kids([
    el('div', { className: 'ds-section-head' }, kids([
      el('div', { className: 'ds-section-txt' }, kids([el('h2', { className: 'ds-section-title', text: o.title }), o.sub ? el('p', { className: 'ds-section-sub', text: o.sub }) : null])),
      o.aside ? el('button', { className: 'ds-link', text: o.aside.label, onClick: o.aside.onClick }) : null,
    ])),
    ...children,
  ]));
}

/** A card: a raised surface. `onClick` makes it a button. */
export function card(children: Kid[], o: { className?: string; onClick?: () => void; label?: string } = {}): HTMLElement {
  const cls = `ds-card${o.onClick ? ' link' : ''}${o.className ? ` ${o.className}` : ''}`;
  const c = o.onClick ? el('button', { className: cls, onClick: o.onClick }, kids(children)) : el('div', { className: cls }, kids(children));
  if (o.label) c.setAttribute('aria-label', o.label);
  return c;
}

/** A responsive grid of cards or tiles (2 up on a phone, more on wider screens). */
export const grid = (children: Kid[], className = ''): HTMLElement => el('div', { className: `ds-grid${className ? ` ${className}` : ''}` }, kids(children));

// ---------- Numbers ----------

export interface StatTileOptions {
  label: string;
  value: string | number;
  /** The unit after the value, smaller ("yds", "%"). */
  unit?: string;
  /** A change and what it's against ("vs 2030"). */
  delta?: { value: number; digits?: number; against?: string; goodWhen?: 'up' | 'down' };
  /** A small trend under it. */
  spark?: readonly number[];
  /** A footnote line. */
  note?: string;
  onClick?: () => void;
  /** Lead with this tile (larger value). */
  hero?: boolean;
}

/** A stat tile: label, a big tabular value, its change, a sparkline. */
export function statTile(o: StatTileOptions): HTMLElement {
  const tone = o.delta ? deltaTone(o.delta.value, o.delta.goodWhen) : 'flat';
  const body: Kid[] = [
    el('span', { className: 'ds-stat-label', text: o.label }),
    el('span', { className: 'ds-stat-value' }, kids([document.createTextNode(String(o.value)), o.unit ? el('small', { text: o.unit }) : null])),
    o.delta ? el('span', { className: `ds-stat-delta ${tone}`, text: `${fmtDelta(o.delta.value, o.delta.digits ?? 1)}${o.delta.against ? ` ${o.delta.against}` : ''}` }) : null,
    o.spark && o.spark.length > 1 ? el('span', { className: 'ds-stat-spark' }, [mount(sparkline(o.spark, { width: 120, height: 28, area: true, tone: tone === 'bad' ? 'bad' : tone === 'good' ? 'good' : 'viz1' }))]) : null,
    o.note ? el('span', { className: 'ds-stat-note', text: o.note }) : null,
  ];
  return card(body, { className: `ds-stat${o.hero ? ' hero' : ''}`, ...(o.onClick ? { onClick: o.onClick } : {}) });
}

/** A row of stat tiles. */
export const statRow = (tiles: Kid[]): HTMLElement => el('div', { className: 'ds-stats' }, kids(tiles));

// ---------- Choices ----------

/**
 * A segmented control: one of a few choices, each with an optional one-line note shown under the control
 * for the chosen one. Labels never truncate: long sets wrap onto two rows.
 */
export function segmented<T extends string>(items: readonly { id: T; label: string; note?: string }[], on: T, pick: (id: T) => void, label?: string): HTMLElement {
  const box = el('div', { className: `ds-seg${items.length > 4 ? ' many' : ''}` });
  box.setAttribute('role', 'radiogroup');
  if (label) box.setAttribute('aria-label', label);
  const note = el('p', { className: 'ds-seg-note', text: items.find((i) => i.id === on)?.note ?? '' });
  let current = on;
  const buttons = items.map((it) => {
    const b = el('button', { className: `ds-seg-opt${it.id === on ? ' on' : ''}`, text: it.label, onClick: () => {
      current = it.id;
      for (const [k, x] of buttons.entries()) { const sel = items[k]!.id === current; x.classList.toggle('on', sel); x.setAttribute('aria-checked', String(sel)); }
      note.textContent = it.note ?? '';
      pick(it.id);
    } });
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', String(it.id === on));
    return b;
  });
  for (const b of buttons) box.appendChild(b);
  return items.some((i) => i.note) ? el('div', { className: 'ds-seg-wrap' }, [box, note]) : box;
}

/** A setting: its name and what it does, then the control. */
export function setting(title: string, help: string | null, control: Node): HTMLElement {
  return el('div', { className: 'ds-setting' }, kids([
    el('div', { className: 'ds-setting-txt' }, kids([el('h3', { className: 'ds-setting-title', text: title }), help ? el('p', { className: 'ds-setting-help', text: help }) : null])),
    control,
  ]));
}

// ---------- Tables ----------

export interface Column {
  label: string;
  /** Numbers right-aligned, tabular, and sorted high-first. */
  numeric?: boolean;
  /** Shown as this (defaults to the cell as text). */
  format?: (v: Cell, row: number) => string;
  /** A short explanation (the header's tooltip and screen-reader text). */
  help?: string;
}

export interface TableOptions {
  columns: readonly Column[];
  rows: readonly (readonly Cell[])[];
  /** Start sorted. */
  sort?: SortState | null;
  /** Tap a row. */
  onRow?: (row: number) => void;
  /** Mark rows (e.g. your team). */
  rowClass?: (row: number) => string;
  caption?: string;
  /** Show only the first n rows, with a "Show all" button. */
  limit?: number;
  /** Its key among the page's kept parts (default `table`; order tells several apart). */
  keep?: string;
}

/** A data table: sticky header and first column, tabular numbers, tap a header to sort. */
export function dataTable(o: TableOptions): HTMLElement {
  let sort: SortState | null = o.sort ?? null, all = !o.limit;
  const wrap = el('div', { className: 'ds-table-wrap' });
  const draw = (): void => {
    const order = sortOrder(o.rows, sort), shown = all ? order : order.slice(0, o.limit);
    const table = el('table', { className: 'ds-table' });
    if (o.caption) table.appendChild(el('caption', { text: o.caption }));
    const head = el('tr');
    o.columns.forEach((c, i) => {
      const on = sort?.col === i;
      const th = el('th', { className: c.numeric ? 'n' : '' }, [el('button', { className: `ds-th${on ? ' on' : ''}`, text: `${c.label}${on ? (sort!.dir === 'asc' ? ' ↑' : ' ↓') : ''}`, onClick: () => { sort = nextSort(sort, i, !!c.numeric); draw(); } })]);
      th.setAttribute('aria-sort', on ? (sort!.dir === 'asc' ? 'ascending' : 'descending') : 'none');
      if (c.help) th.title = c.help;
      head.appendChild(th);
    });
    const body = el('tbody');
    for (const r of shown) {
      const tr = el('tr', { className: `${o.onRow ? 'link' : ''} ${o.rowClass?.(r) ?? ''}`.trim() });
      o.columns.forEach((c, i) => {
        const v = o.rows[r]![i];
        tr.appendChild(el('td', { className: c.numeric ? 'n' : '', text: c.format ? c.format(v, r) : v === null || v === undefined ? '' : String(v) }));
      });
      if (o.onRow) { tr.addEventListener('click', () => o.onRow!(r)); tr.tabIndex = 0; tr.addEventListener('keydown', (e) => { if (e.key === 'Enter') o.onRow!(r); }); }
      body.appendChild(tr);
    }
    table.appendChild(el('thead', {}, [head]));
    table.appendChild(body);
    const more = !all && o.rows.length > (o.limit ?? 0) ? el('button', { className: 'ds-link ds-table-more', text: `Show all ${o.rows.length}`, onClick: () => { all = true; draw(); } }) : null;
    scroller = el('div', { className: 'ds-table-scroll' }, [table]);
    wrap.replaceChildren(...kids([scroller, more]));
  };
  let scroller: HTMLElement | null = null;
  draw();
  // Its sort, "show all" and sideways scroll come back with the page (src/client/nav/keep.ts).
  return keepState(wrap, o.keep ?? 'table', {
    get: () => ({ sort, all, x: scroller?.scrollLeft ?? 0 }),
    set: (v) => {
      const t = v as { sort?: SortState | null; all?: boolean; x?: number } | null;
      if (!t || typeof t !== 'object') return true;
      const next = { sort: t.sort ?? null, all: !!t.all || !o.limit };
      if (!sameState(next, { sort, all })) { sort = next.sort; all = next.all; draw(); }
      if (scroller && t.x) scroller.scrollLeft = t.x;
      return true;
    },
  });
}
export { compareCells };

// ---------- States ----------

/** Loading: grey bars where content will be (`lines` of them), announced to screen readers. */
export function skeleton(lines = 3, label = 'Loading'): HTMLElement {
  const s = el('div', { className: 'ds-skeleton' }, Array.from({ length: lines }, (_, i) => el('span', { className: `ds-skel-line l${i % 3}` })));
  s.setAttribute('role', 'status');
  s.setAttribute('aria-label', label);
  return s;
}

/** A row of label/value pairs (a player's measurables, a season's settings). */
export function facts(pairs: readonly (readonly [string, string])[]): HTMLElement {
  return el('dl', { className: 'ds-facts' }, pairs.flatMap(([k, v]) => [el('dt', { text: k }), el('dd', { text: v })]));
}
