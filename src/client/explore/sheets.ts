/**
 * The explorer's sheets: the column picker (grouped by category), a column's filter and sort (held header), the
 * formula column builder (live check and preview), and saved views (presets, yours, copy and paste as text).
 * Each takes the current view and hands a new one back through `apply`.
 */
import {
  COLUMN_GROUPS, evaluateFormula, formatValue, parseView, PRESETS, serializeView, setIndex, sortedIndex, textRank,
  type ColumnDef, type Table, type View,
} from '../../franchise/explore';
import { el } from '../ui';
import { add, chip, field, input, openSheet } from './dom';
import { addFormula, clearFilter, filterOn, formulaId, removeFormula, setFilter, toggleColumn } from './edit';
import { EXPLORE_UI } from './layout';

export interface SheetContext {
  host: HTMLElement;
  table: () => Table;
  view: () => View;
  apply: (v: View) => void;
}

const num = (s: string): number | undefined => (s.trim() === '' || !Number.isFinite(Number(s)) ? undefined : Number(s));

/** Columns, grouped; tap to show or hide. Also the percentile scope the colours use. */
export function columnsSheet(c: SheetContext): void {
  const s = openSheet(c.host, 'Columns');
  const draw = (): void => {
    const v = c.view(), t = c.table(), shown = new Set(v.columns);
    const scope = el('div', { className: 'x-row' }, [
      el('span', { className: 'muted', text: 'Colours compare with' }),
      chip('Whole league', v.scope === 'league', () => { c.apply({ ...v, scope: 'league' }); draw(); }),
      chip('His position', v.scope === 'position', () => { c.apply({ ...v, scope: 'position' }); draw(); }),
    ]);
    const groups = COLUMN_GROUPS.map((g) => {
      const cols = t.columns.filter((x) => x.group === g.id && x.id !== 'name');
      if (!cols.length) return null;
      return el('section', {}, [el('h3', { text: g.label }), el('div', { className: 'x-chips wrap' }, cols.map((x) => {
        const b = chip(x.label, shown.has(x.id), () => { c.apply(toggleColumn(c.view(), x.id)); draw(); });
        if (x.blurb) b.title = x.blurb;
        return b;
      }))]);
    }).filter((x): x is HTMLElement => !!x);
    s.body.replaceChildren(scope, ...groups);
  };
  draw();
}

/** One column: sort either way, filter (range or values), hide. */
export function columnSheet(c: SheetContext, col: ColumnDef): void {
  const s = openSheet(c.host, col.label);
  const v = c.view(), t = c.table();
  const sortBtn = (dir: 'asc' | 'desc', text: string): HTMLElement => chip(text, v.sort?.by === 'col' && v.sort.col === col.id && v.sort.dir === dir, () => { c.apply({ ...c.view(), sort: { by: 'col', col: col.id, dir } }); s.close(); });
  const parts: Node[] = [];
  if (col.blurb) parts.push(el('p', { className: 'muted', text: col.blurb }));
  parts.push(el('div', { className: 'x-row' }, [sortBtn('desc', col.kind === 'num' ? 'High first' : 'Z–A'), sortBtn('asc', col.kind === 'num' ? 'Low first' : 'A–Z')]));
  if (col.kind === 'num') {
    const f = filterOn(v, col.id, 'range');
    const lo = input('number', f?.min?.toString() ?? ''), hi = input('number', f?.max?.toString() ?? '');
    let pct = f?.scale === 'pct';
    const vals = sortedIndex(t, col.id).values;
    const range = vals.length ? `League: ${formatValue(col, vals[0]!, t.cfg)} to ${formatValue(col, vals[vals.length - 1]!, t.cfg)}` : '';
    lo.placeholder = 'min'; hi.placeholder = 'max';
    const scaleRow = el('div', { className: 'x-row' }, []);
    const drawScale = (): void => { scaleRow.replaceChildren(chip('Value', !pct, () => { pct = false; drawScale(); }), chip('Percentile', pct, () => { pct = true; drawScale(); })); };
    drawScale();
    parts.push(el('h3', { text: 'Filter' }), el('p', { className: 'muted', text: col.format === 'height' ? `${range} (enter inches)` : range }), scaleRow,
      el('div', { className: 'x-row' }, [field('At least', lo), field('At most', hi)]),
      el('div', { className: 'x-row' }, [
        el('button', { className: 'x-btn', text: 'Apply', onClick: () => {
          const min = num(lo.value), max = num(hi.value);
          c.apply(min === undefined && max === undefined ? clearFilter(c.view(), col.id, 'range') : setFilter(c.view(), { kind: 'range', col: col.id, ...(min !== undefined ? { min } : {}), ...(max !== undefined ? { max } : {}), ...(pct ? { scale: 'pct' as const } : {}) }));
          s.close();
        } }),
        el('button', { className: 'x-btn ghost', text: 'Clear', onClick: () => { c.apply(clearFilter(c.view(), col.id, 'range')); s.close(); } }),
      ]));
  } else if (col.id !== 'name') {
    const f = filterOn(v, col.id, 'set'), rank = textRank(t, col.id);
    const values = [...setIndex(t, col.id).keys()].filter((x) => x !== '').sort((a, b) => rank(a) - rank(b) || (a < b ? -1 : 1));
    const picked = new Set(f && !f.not ? f.values : []);
    const box = el('div', { className: 'x-chips wrap' });
    const draw = (): void => { box.replaceChildren(...values.map((x) => chip(x, picked.has(x), () => { if (picked.has(x)) picked.delete(x); else picked.add(x); draw(); }))); };
    draw();
    parts.push(el('h3', { text: 'Show only' }), box, el('div', { className: 'x-row' }, [
      el('button', { className: 'x-btn', text: 'Apply', onClick: () => { c.apply(picked.size ? setFilter(c.view(), { kind: 'set', col: col.id, values: [...picked] }) : clearFilter(c.view(), col.id, 'set')); s.close(); } }),
      el('button', { className: 'x-btn ghost', text: 'Clear', onClick: () => { c.apply(clearFilter(c.view(), col.id, 'set')); s.close(); } }),
    ]));
  }
  if (col.id !== 'name') {
    const isFormula = col.group === 'formula';
    parts.push(el('div', { className: 'x-row' }, [
      el('button', { className: 'x-btn ghost', text: 'Hide column', onClick: () => { c.apply(toggleColumn(c.view(), col.id)); s.close(); } }),
      ...(isFormula ? [el('button', { className: 'x-btn ghost', text: 'Delete formula', onClick: () => { c.apply(removeFormula(c.view(), col.id)); s.close(); } })] : []),
    ]));
  }
  add(s.body, ...parts);
}

/** Build a formula column: name, expression, a live check, the top of the league by it, and column names to insert. */
export function formulaSheet(c: SheetContext): void {
  const s = openSheet(c.host, 'Formula column');
  const name = input('text', '', 'Name, e.g. Truck');
  name.maxLength = c.table().cfg.nameMax;
  const expr = el('textarea', { className: 'xf-expr' });
  expr.placeholder = 'e.g. strength * weight / 100 + speed';
  expr.maxLength = c.table().cfg.formula.maxLength;
  expr.spellcheck = false;
  expr.autocapitalize = 'off';
  const status = el('p', { className: 'xf-status muted' });
  const preview = el('ol', { className: 'xf-preview' });
  const addBtn = el('button', { className: 'x-btn', text: 'Add column' });
  const check = (): void => {
    const t = c.table(), src = expr.value;
    preview.replaceChildren();
    addBtn.disabled = true;
    if (!src.trim()) { status.textContent = 'Use any number column by its name or header (speed, SPD, weight, fitRB), + − * / %, and min, max, abs, sqrt, round, clamp, if, pct.'; return; }
    const r = evaluateFormula(t, src, c.view().scope);
    if (!r.ok) { status.textContent = `${r.error.message} (at character ${r.error.at + 1})`; status.classList.add('bad'); return; }
    status.classList.remove('bad');
    status.textContent = 'Top of the league by it:';
    addBtn.disabled = false;
    const top = Array.from(t.ids.keys()).filter((i) => !Number.isNaN(r.values[i]!)).sort((a, b) => r.values[b]! - r.values[a]! || a - b).slice(0, EXPLORE_UI.formulaPreview);
    preview.replaceChildren(...top.map((i) => el('li', { text: `${t.text.get('name')![i]} (${t.text.get('pos')![i]}, ${t.text.get('team')![i]}): ${r.values[i]!.toFixed(1)}` })));
  };
  expr.addEventListener('input', check);
  addBtn.addEventListener('click', () => {
    const v = c.view(), label = name.value.trim() || 'Formula';
    const taken = new Set([...c.table().col.keys(), ...v.formulas.map((f) => f.id)]);
    c.apply(addFormula(v, { id: formulaId(label, taken), label, expr: expr.value.trim() }));
    s.close();
  });
  const t = c.table();
  const insert = el('div', { className: 'x-chips' }, t.columns.filter((x) => x.kind === 'num' && (x.group === 'ratings' || x.group === 'body' || x.id === 'age')).map((x) =>
    chip(x.id, false, () => { const at = expr.selectionStart ?? expr.value.length; expr.setRangeText(`${x.id} `, at, expr.selectionEnd ?? at, 'end'); expr.focus(); check(); })));
  const examples = el('div', { className: 'x-chips' }, [
    ['Truck', 'strength * weight / 250 + speed'], ['Size + speed', 'pct(weight) + pct(speed)'], ['Ball hawk', '(coverage + hands) / 2 + speed / 4'],
  ].map(([l, e]) => chip(l!, false, () => { name.value = l!; expr.value = e!; check(); })));
  check();
  add(s.body, field('Name', name), field('Formula', expr), el('h3', { text: 'Insert a column' }), insert, el('h3', { text: 'Examples' }), examples, status, preview, el('div', { className: 'x-row' }, [addBtn]));
}

/** Views: the presets, your saved ones, save this one, and copy / paste a view as text. */
export function viewsSheet(c: SheetContext, saved: () => View[], save: (v: View) => string | null, remove: (name: string) => void): void {
  const s = openSheet(c.host, 'Views');
  const draw = (): void => {
    const cur = c.view();
    const presetList = el('div', { className: 'xv-list' }, PRESETS.map((p) => el('button', { className: `xv-item${cur.name === p.view.name ? ' on' : ''}`, onClick: () => { c.apply(p.view); s.close(); } }, [
      el('b', { text: p.view.name }), el('span', { className: 'muted', text: p.blurb }),
    ])));
    const mine = saved();
    const mineList = mine.length ? el('div', { className: 'xv-list' }, mine.map((v) => el('div', { className: 'xv-mine' }, [
      el('button', { className: 'xv-item', onClick: () => { c.apply(v); s.close(); } }, [el('b', { text: v.name }), el('span', { className: 'muted', text: `${v.columns.length} columns, ${v.filters.length} filters` })]),
      el('button', { className: 'x-ib', text: '🗑', onClick: () => { remove(v.name); draw(); } }),
    ]))) : el('p', { className: 'muted', text: 'Views you save show up here.' });
    const nameIn = input('text', PRESETS.some((p) => p.view.name === cur.name) ? '' : cur.name, 'Name this view');
    nameIn.maxLength = c.table().cfg.nameMax;
    const msg = el('p', { className: 'muted' });
    const text = el('textarea', { className: 'xv-json' });
    text.value = serializeView(cur);
    text.spellcheck = false;
    s.body.replaceChildren(
      el('h3', { text: 'Save this view' }), el('div', { className: 'x-row' }, [nameIn, el('button', { className: 'x-btn', text: 'Save', onClick: () => {
        const n = nameIn.value.trim();
        if (!n) { msg.textContent = 'Give it a name first.'; return; }
        const err = save({ ...c.view(), name: n });
        if (err) { msg.textContent = err; return; }
        c.apply({ ...c.view(), name: n });
        draw();
      } })]), msg,
      el('h3', { text: 'Yours' }), mineList,
      el('h3', { text: 'Presets' }), presetList,
      el('h3', { text: 'Share as text' }), text,
      el('div', { className: 'x-row' }, [
        el('button', { className: 'x-btn ghost', text: 'Copy', onClick: () => { void navigator.clipboard?.writeText(text.value).then(() => { msg.textContent = 'Copied.'; }, () => { text.select(); }); } }),
        el('button', { className: 'x-btn ghost', text: 'Load pasted', onClick: () => {
          const r = parseView(text.value);
          if (!r.ok) { msg.textContent = r.error; return; }
          c.apply(r.view); s.close();
        } }),
      ]),
    );
  };
  draw();
}
