/**
 * The explorer's data table: a sticky header and name column, horizontal scroll, and only the visible rows in the
 * DOM (row nodes recycled as you scroll; rows still in view are never touched), so 2,000+ players scroll smoothly on a phone. No inline styles:
 * the spacers above and below the drawn rows are SVGs sized by their height attribute, widths and colours are classes.
 */
import { bucketOf, display, percentiles, type ColumnDef, type PctScope, type Table, type ViewResult } from '../../franchise/explore';
import { el } from '../ui';
import { EXPLORE_UI, visibleRange, widthClass } from './layout';
import { spacer } from './dom';

export interface GridHooks {
  /** A row was tapped. */
  open: (row: number) => void;
  /** A header was tapped. */
  sort: (col: ColumnDef) => void;
  /** A header was held. */
  filter: (col: ColumnDef) => void;
  /** A face for the row's player, shown in the name column (null or absent: text only). */
  face?: (row: number) => Node | null;
  /** Mark the row as the user's (default: the player is on the user's team). */
  mine?: (row: number) => boolean;
  /** Mark the row as watched (a star by the name). */
  watched?: (row: number) => boolean;
}

export interface Grid {
  root: HTMLElement;
  show: (r: ViewResult, sort: { col: string; dir: 'asc' | 'desc' } | null, scope: PctScope) => void;
}

/**
 * How a column's cells are coloured by percentile: `b` (bad → good, red to green) when one way is better, `q` (one
 * neutral hue, light to deep) for measurables, where big isn't better, and none for ids, years and jerseys.
 */
const scaleOf = (c: ColumnDef): 'b' | 'q' | null => (c.kind !== 'num' ? null : c.better !== 'none' ? 'b' : c.group === 'body' ? 'q' : null);

/** Tap vs hold on a header: a hold opens the filter, a tap sorts. */
function pressable(node: HTMLElement, tap: () => void, hold: () => void): void {
  let timer = 0, x = 0, y = 0, held = false;
  const cancel = (): void => { window.clearTimeout(timer); timer = 0; };
  node.addEventListener('pointerdown', (e) => {
    held = false; x = e.clientX; y = e.clientY;
    timer = window.setTimeout(() => { held = true; timer = 0; hold(); }, EXPLORE_UI.longPressMs);
  });
  node.addEventListener('pointermove', (e) => { if (timer && Math.hypot(e.clientX - x, e.clientY - y) > EXPLORE_UI.longPressSlop) cancel(); });
  node.addEventListener('pointerup', cancel);
  node.addEventListener('pointercancel', cancel);
  node.addEventListener('contextmenu', (e) => { e.preventDefault(); if (!held) { cancel(); held = true; hold(); } });
  node.addEventListener('click', () => { if (!held) tap(); held = false; });
}

export function createGrid(hooks: GridHooks): Grid {
  const head = el('div', { className: 'xg-head' });
  const top = spacer(), bottom = spacer();
  const rowsBox = el('div', { className: 'xg-rows' });
  const body = el('div', { className: 'xg-body' }, [head, top, rowsBox, bottom]);
  const root = el('div', { className: 'xg-scroll' }, [body]);
  root.setAttribute('role', 'table');
  let res: ViewResult | null = null, cols: ColumnDef[] = [], widths: string[] = [], pcts: (Float64Array | null)[] = [], scales: ('b' | 'q' | null)[] = [], scope: PctScope = 'league';
  let live = new Map<number, HTMLElement>(), drawn = { first: -1, end: -1 }, frame = 0, headH = 0, viewH = 0;

  const makeRow = (): HTMLElement => {
    const r = el('div', { className: 'xg-row' }, cols.map((_, i) => el('span', { className: `xg-c ${widths[i]}` })));
    r.setAttribute('role', 'row');
    r.addEventListener('click', () => { const row = Number(r.dataset['row']); if (res && Number.isInteger(row)) hooks.open(row); });
    return r;
  };

  const fill = (node: HTMLElement, row: number, t: Table): void => {
    node.dataset['row'] = String(row);
    node.className = `xg-row${(hooks.mine ? hooks.mine(row) : t.text.get('team')![row] === t.userTeamId) ? ' mine' : ''}${hooks.watched?.(row) ? ' watched' : ''}`;
    const cells = node.children;
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i]!, cellNode = cells[i] as HTMLElement, p = pcts[i];
      const b = p ? bucketOf(p[row]!, t.cfg.colourBuckets) : -1;
      cellNode.className = `xg-c ${widths[i]}${c.kind === 'num' ? ' n' : ''}${b >= 0 ? ` ${scales[i]}${b}` : ''}`;
      const face = c.id === 'name' ? hooks.face?.(row) ?? null : null;
      if (face) cellNode.replaceChildren(face, el('span', { className: 'xg-nm', text: display(t, c.id, row) }));
      else cellNode.textContent = display(t, c.id, row);
    }
  };

  /** Draw the rows in view. Rows still in view keep their node untouched; only new ones are filled. */
  const draw = (force = false): void => {
    frame = 0;
    if (!res) return;
    const total = res.rows.length, { rowH } = EXPLORE_UI;
    const { first, end } = visibleRange(Math.max(0, root.scrollTop - headH), viewH, total);
    if (!force && first === drawn.first && end === drawn.end) return;
    drawn = { first, end };
    const keep = new Map<number, HTMLElement>(), free: HTMLElement[] = [];
    for (const [i, node] of live) (!force && i >= first && i < end ? keep.set(i, node) : free.push(node));
    const order: HTMLElement[] = [];
    for (let i = first; i < end; i++) {
      let node = keep.get(i);
      if (!node) { node = free.pop() ?? makeRow(); fill(node, res.rows[i]!, res.table); }
      order.push(node);
    }
    live = new Map(order.map((n, k) => [first + k, n]));
    // Put nodes in order with as few moves as possible: scrolling adds at one end and drops at the other.
    for (const n of free) n.remove();
    order.forEach((n, k) => { if (rowsBox.children[k] !== n) rowsBox.insertBefore(n, rowsBox.children[k] ?? null); });
    top.setAttribute('height', String(first * rowH));
    bottom.setAttribute('height', String((total - end) * rowH));
  };
  root.addEventListener('scroll', () => { if (!frame) frame = requestAnimationFrame(() => draw()); }, { passive: true });
  new ResizeObserver(() => { headH = head.offsetHeight; viewH = root.clientHeight; draw(true); }).observe(root);

  return {
    root,
    show(r, sort, sc) {
      const sameCols = cols.length === r.columns.length && cols.every((c, i) => c.id === r.columns[i]!.id) && res?.table === r.table;
      res = r; scope = sc; cols = r.columns;
      scales = cols.map(scaleOf);
      // Estimated columns (a prospect's ranges) get room for "62–74".
      widths = cols.map((c) => (c.id !== 'name' && r.table.lo.has(c.id) ? 'w-rng' : widthClass(c)));
      pcts = cols.map((c, i) => (scales[i] ? percentiles(r.table, c.id, scope) : null));
      if (!sameCols) { for (const n of live.values()) n.remove(); live = new Map(); }
      head.replaceChildren(...cols.map((c) => {
        const on = sort?.col === c.id;
        const h = el('button', { className: `xg-h ${widths[cols.indexOf(c)]}${c.kind === 'num' ? ' n' : ''}${on ? ' on' : ''}`, text: `${c.short}${on ? (sort!.dir === 'desc' ? ' ▾' : ' ▴') : ''}` });
        h.title = c.blurb ? `${c.label}: ${c.blurb}` : c.label;
        h.setAttribute('aria-label', `${c.label}. Tap to sort, hold to filter.`);
        pressable(h, () => hooks.sort(c), () => hooks.filter(c));
        return h;
      }));
      headH = head.offsetHeight; viewH = root.clientHeight;
      draw(true);
    },
  };
}
