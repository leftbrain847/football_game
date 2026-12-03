/**
 * The explorer's sheets: the column picker (grouped by category), a column's filter and sort (held header), the
 * formula column builder (live check and preview), and saved views (presets, yours, copy and paste as text).
 * Each takes the current view and hands a new one back through `apply`.
 */
import {
  COLUMN_GROUPS, describeView, evaluateFormula, moveView, parseView, PRESETS, renameView, serializeView,
  type ColumnDef, type Table, type View,
} from '../../franchise/explore';
import { el } from '../ui';
import { add, chip, field, input, openSheet } from './dom';
import { addFormula, formulaId, removeFormula, toggleColumn } from './edit';
import { filterEditor } from './filters';
import { EXPLORE_UI } from './layout';

export interface SheetContext {
  host: HTMLElement;
  table: () => Table;
  view: () => View;
  apply: (v: View) => void;
}

/** Your presets (saved views): each call returns an error message, or null when it worked. */
export interface PresetApi {
  list: () => View[];
  save: (v: View) => string | null;
  remove: (name: string) => string | null;
  /** Replace the whole list (rename, reorder); absent where the store can't. */
  put?: (list: View[]) => string | null;
}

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
  parts.push(...filterEditor(c, col, () => s.close()));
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

/** "Save as preset": name the current filters, sort and columns. */
export function savePresetSheet(c: SheetContext, api: PresetApi): void {
  const s = openSheet(c.host, 'Save as preset');
  const cur = c.view();
  const nameIn = input('text', PRESETS.some((p) => p.view.name === cur.name) ? '' : cur.name, 'Name it, e.g. Big fast backs');
  nameIn.maxLength = c.table().cfg.nameMax;
  const msg = el('p', { className: 'muted' });
  const save = (): void => {
    const n = nameIn.value.trim();
    if (!n) { msg.textContent = 'Give it a name first.'; return; }
    const err = api.save({ ...c.view(), name: n });
    if (err) { msg.textContent = err; return; }
    c.apply({ ...c.view(), name: n });
    s.close();
  };
  nameIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); });
  add(s.body,
    el('p', { className: 'muted', text: `Keeps ${describeView(cur)}. It shows up as a ★ chip next to the built-in presets.` }),
    el('div', { className: 'x-row' }, [nameIn, el('button', { className: 'x-btn', text: 'Save', onClick: save })]), msg);
  nameIn.focus();
}

/** Presets: yours (open, rename, reorder, delete), the built-in ones, save this one, and copy / paste one as text. */
export function viewsSheet(c: SheetContext, api: PresetApi): void {
  const s = openSheet(c.host, 'Presets');
  let renaming: string | null = null;
  const msg = el('p', { className: 'muted' });
  const draw = (): void => {
    const cur = c.view(), mine = api.list();
    const presetList = el('div', { className: 'xv-list' }, PRESETS.map((p) => el('button', { className: `xv-item${cur.name === p.view.name ? ' on' : ''}`, onClick: () => { c.apply(p.view); s.close(); } }, [
      el('b', { text: p.view.name }), el('span', { className: 'muted', text: p.blurb }),
    ])));
    const put = api.put;
    const act = (err: string | null): void => { msg.textContent = err ?? ''; draw(); };
    const row = (v: View, i: number): HTMLElement => {
      if (renaming === v.name && put) {
        const nameIn = input('text', v.name, 'New name');
        nameIn.maxLength = c.table().cfg.nameMax;
        const ok = (): void => {
          const r = renameView(mine, v.name, nameIn.value, c.table().cfg);
          if (!r.ok) { msg.textContent = r.error; return; }
          renaming = null;
          const err = put(r.list);
          if (!err && c.view().name === v.name) c.apply({ ...c.view(), name: nameIn.value.trim() });
          act(err);
        };
        nameIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') ok(); });
        setTimeout(() => nameIn.focus(), 0);
        return el('div', { className: 'xv-mine' }, [nameIn, el('button', { className: 'x-btn', text: 'OK', onClick: ok }), el('button', { className: 'x-btn ghost', text: 'Cancel', onClick: () => { renaming = null; draw(); } })]);
      }
      const ib = (text: string, label: string, on: () => void, off = false): HTMLButtonElement => {
        const b = el('button', { className: 'x-ib', text, onClick: on });
        b.setAttribute('aria-label', `${label} ${v.name}`);
        b.disabled = off;
        return b;
      };
      return el('div', { className: 'xv-mine' }, [
        el('button', { className: `xv-item${cur.name === v.name ? ' on' : ''}`, onClick: () => { c.apply(v); s.close(); } }, [el('b', { text: `★ ${v.name}` }), el('span', { className: 'muted', text: describeView(v) })]),
        ...(put ? [
          ib('↑', 'Move up', () => act(put(moveView(mine, v.name, -1))), i === 0),
          ib('↓', 'Move down', () => act(put(moveView(mine, v.name, 1))), i === mine.length - 1),
          ib('✎', 'Rename', () => { renaming = v.name; draw(); }),
        ] : []),
        ib('🗑', 'Delete', () => act(api.remove(v.name))),
      ]);
    };
    const mineList = mine.length ? el('div', { className: 'xv-list' }, mine.map(row)) : el('p', { className: 'muted', text: 'Presets you save show up here and as ★ chips above the table.' });
    const text = el('textarea', { className: 'xv-json' });
    text.value = serializeView(cur);
    text.spellcheck = false;
    s.body.replaceChildren(
      el('div', { className: 'x-row' }, [el('button', { className: 'x-btn', text: '★ Save current as preset', onClick: () => { s.close(); savePresetSheet(c, api); } })]), msg,
      el('h3', { text: 'Yours' }), mineList,
      el('h3', { text: 'Built in' }), presetList,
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
