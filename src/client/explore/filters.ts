/**
 * Filtering made obvious: the "Add filter" sheet (every column, by group) and the filter editor for one column
 * (range sliders plus number boxes for numbers, chips for sets). The held-header sheet uses the same editor.
 */
import { COLUMN_GROUPS, formatValue, setIndex, sortedIndex, textRank, type ColumnDef, type Table } from '../../franchise/explore';
import { el } from '../ui';
import { add, chip, field, input, openSheet } from './dom';
import { clearFilter, filterOn, setFilter } from './edit';
import { EXPLORE_UI } from './layout';
import type { SheetContext } from './sheets';

const num = (s: string): number | undefined => (s.trim() === '' || !Number.isFinite(Number(s)) ? undefined : Number(s));

/** Slider bounds and step for a column on a scale: percentiles are 0–100; values span the league. */
export function sliderRange(t: Table, col: ColumnDef, pct: boolean): { min: number; max: number; step: number } {
  if (pct) return { min: 0, max: 100, step: 1 };
  const vals = sortedIndex(t, col.id).values;
  const min = vals.length ? vals[0]! : 0, max = vals.length ? vals[vals.length - 1]! : 0;
  const whole = col.format === 'int' || col.format === 'height' || col.format === 'round';
  const step = whole ? 1 : Math.max((max - min) / EXPLORE_UI.sliderSteps, Number.EPSILON);
  return { min: Math.floor(min), max: Math.ceil(max), step: whole ? step : Number(step.toPrecision(2)) };
}

function slider(): HTMLInputElement {
  const s = input('range', '');
  s.className = 'xf-slider';
  return s;
}

/** The filter controls for one column. `done` runs after Apply or Clear. The name column has none. */
export function filterEditor(c: SheetContext, col: ColumnDef, done: () => void): Node[] {
  const v = c.view(), t = c.table();
  if (col.kind === 'num') {
    const f = filterOn(v, col.id, 'range');
    let pct = f?.scale === 'pct';
    const lo = input('number', f?.min?.toString() ?? '', 'min'), hi = input('number', f?.max?.toString() ?? '', 'max');
    const loS = slider(), hiS = slider();
    loS.setAttribute('aria-label', `${col.label}: at least`);
    hiS.setAttribute('aria-label', `${col.label}: at most`);
    const readout = el('p', { className: 'muted xf-readout' });
    const show = (x: number): string => (pct ? `${x} pct` : formatValue(col, x, t.cfg));
    const sync = (): void => {
      const r = sliderRange(t, col, pct), a = num(lo.value), b = num(hi.value);
      for (const s of [loS, hiS]) { s.min = String(r.min); s.max = String(r.max); s.step = String(r.step); }
      loS.value = String(a ?? r.min); hiS.value = String(b ?? r.max);
      readout.textContent = `${a === undefined ? 'Any' : show(a)} to ${b === undefined ? 'any' : show(b)}${col.format === 'height' && !pct ? ' (inches in the boxes)' : ''}`;
    };
    // A slider at its end means "open": no bound on that side.
    loS.addEventListener('input', () => { if (Number(loS.value) > Number(hiS.value)) hiS.value = loS.value; lo.value = loS.value === loS.min ? '' : loS.value; hi.value = hiS.value === hiS.max ? '' : hiS.value; sync(); });
    hiS.addEventListener('input', () => { if (Number(hiS.value) < Number(loS.value)) loS.value = hiS.value; hi.value = hiS.value === hiS.max ? '' : hiS.value; lo.value = loS.value === loS.min ? '' : loS.value; sync(); });
    lo.addEventListener('input', sync);
    hi.addEventListener('input', sync);
    const scaleRow = el('div', { className: 'x-row' });
    const drawScale = (): void => {
      scaleRow.replaceChildren(
        chip('Value', !pct, () => { if (pct) { pct = false; lo.value = ''; hi.value = ''; } drawScale(); sync(); }),
        chip('Percentile', pct, () => { if (!pct) { pct = true; lo.value = ''; hi.value = ''; } drawScale(); sync(); }),
      );
    };
    drawScale();
    sync();
    return [
      el('h3', { text: 'Filter' }), scaleRow, readout,
      el('div', { className: 'xf-sliders' }, [loS, hiS]),
      el('div', { className: 'x-row' }, [field('At least', lo), field('At most', hi)]),
      el('div', { className: 'x-row' }, [
        el('button', { className: 'x-btn', text: 'Apply', onClick: () => {
          const min = num(lo.value), max = num(hi.value);
          c.apply(min === undefined && max === undefined ? clearFilter(c.view(), col.id, 'range') : setFilter(c.view(), { kind: 'range', col: col.id, ...(min !== undefined ? { min } : {}), ...(max !== undefined ? { max } : {}), ...(pct ? { scale: 'pct' as const } : {}) }));
          done();
        } }),
        el('button', { className: 'x-btn ghost', text: 'Clear', onClick: () => { c.apply(clearFilter(c.view(), col.id, 'range')); done(); } }),
      ]),
    ];
  }
  if (col.id === 'name') return [];
  const f = filterOn(v, col.id, 'set'), rank = textRank(t, col.id);
  const values = [...setIndex(t, col.id).keys()].filter((x) => x !== '').sort((a, b) => rank(a) - rank(b) || (a < b ? -1 : 1));
  const picked = new Set(f && !f.not ? f.values : []);
  const box = el('div', { className: 'x-chips wrap' });
  const draw = (): void => { box.replaceChildren(...values.map((x) => chip(x, picked.has(x), () => { if (picked.has(x)) picked.delete(x); else picked.add(x); draw(); }))); };
  draw();
  return [el('h3', { text: 'Show only' }), box, el('div', { className: 'x-row' }, [
    el('button', { className: 'x-btn', text: 'Apply', onClick: () => { c.apply(picked.size ? setFilter(c.view(), { kind: 'set', col: col.id, values: [...picked] }) : clearFilter(c.view(), col.id, 'set')); done(); } }),
    el('button', { className: 'x-btn ghost', text: 'Clear', onClick: () => { c.apply(clearFilter(c.view(), col.id, 'set')); done(); } }),
  ])];
}

/** "Add filter": every column by group (filtered ones lit); pick one to set its filter. */
export function filterSheet(c: SheetContext): void {
  const s = openSheet(c.host, 'Add filter');
  const list = (): void => {
    const v = c.view(), t = c.table();
    const lit = new Set(v.filters.filter((f) => f.kind !== 'text').map((f) => f.col));
    const groups = COLUMN_GROUPS.map((g) => {
      const cols = t.columns.filter((x) => x.group === g.id && x.id !== 'name');
      if (!cols.length) return null;
      return el('section', {}, [el('h3', { text: g.label }), el('div', { className: 'x-chips wrap' }, cols.map((x) => {
        const b = chip(x.label, lit.has(x.id), () => one(x));
        if (x.blurb) b.title = x.blurb;
        return b;
      }))]);
    }).filter((x): x is HTMLElement => !!x);
    s.body.replaceChildren(el('p', { className: 'muted', text: 'Pick a column to filter by. Lit ones already have a filter.' }), ...groups);
  };
  const one = (col: ColumnDef): void => {
    s.body.replaceChildren(el('div', { className: 'x-row' }, [el('button', { className: 'x-btn ghost', text: '‹ All columns', onClick: list }), el('b', { text: col.label })]));
    if (col.blurb) add(s.body, el('p', { className: 'muted', text: col.blurb }));
    add(s.body, ...filterEditor(c, col, () => s.close()));
  };
  list();
}
