/**
 * The header filter sheet: opened by holding a column header. Text columns get a "contains" box, number columns get
 * min and max boxes. Apply sets the column's one filter; Clear (or blank boxes) removes it. Shared by the roster and
 * the draft table; the rule itself is in franchise/explore/header_filter.ts.
 */
import { headerFilterOn, setHeaderFilter, type ColumnDef, type Table, type View } from '../../franchise/explore';
import { el } from '../ui';
import { field, input, openSheet } from '../explore/dom';
import type { SheetContext } from '../explore/sheets';

const num = (s: string): number | undefined => (s.trim() === '' || !Number.isFinite(Number(s)) ? undefined : Number(s));

/** Open the header filter for one column. `c.apply` gets the new view. */
export function headerFilterSheet(c: SheetContext, col: ColumnDef): void {
  const s = openSheet(c.host, `Filter: ${col.label}`);
  const t: Table = c.table();
  const cur = headerFilterOn(c.view(), col.id);
  const done = (v: View): void => { c.apply(v); s.close(); };
  if (col.kind === 'text') {
    const box = input('text', cur?.kind === 'text' ? cur.q : '', 'contains');
    box.setAttribute('aria-label', `${col.label} contains`);
    box.autocomplete = 'off';
    s.body.replaceChildren(
      field('Contains', box),
      el('div', { className: 'x-row' }, [
        el('button', { className: 'x-btn', text: 'Apply', onClick: () => done(setHeaderFilter(c.view(), t, col.id, { text: box.value })) }),
        el('button', { className: 'x-btn ghost', text: 'Clear', onClick: () => done(setHeaderFilter(c.view(), t, col.id, {})) }),
      ]),
    );
    return;
  }
  const lo = input('number', cur?.kind === 'range' && cur.min !== undefined ? String(cur.min) : '', 'min');
  const hi = input('number', cur?.kind === 'range' && cur.max !== undefined ? String(cur.max) : '', 'max');
  lo.setAttribute('aria-label', `${col.label}: at least`);
  hi.setAttribute('aria-label', `${col.label}: at most`);
  s.body.replaceChildren(
    el('div', { className: 'x-row' }, [field('At least', lo), field('At most', hi)]),
    el('div', { className: 'x-row' }, [
      el('button', { className: 'x-btn', text: 'Apply', onClick: () => done(setHeaderFilter(c.view(), t, col.id, { min: num(lo.value), max: num(hi.value) })) }),
      el('button', { className: 'x-btn ghost', text: 'Clear', onClick: () => done(setHeaderFilter(c.view(), t, col.id, {})) }),
    ]),
  );
}
