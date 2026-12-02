/**
 * Compare up to four players side by side: one row per attribute, the best value in each row marked. Rows are the
 * facts, measurables, every rating and fit at each player's position and best position.
 */
import { RATING_KEYS } from '../../../engine/src';
import type { Position } from '../../franchise';
import { display, fitColumnId, type Table } from '../../franchise/explore';
import { el } from '../ui';
import { openSheet } from './dom';

/** The rows a comparison shows, by column id. */
export function compareRows(t: Table, rows: readonly number[]): string[] {
  const pos = new Set(rows.map((r) => t.text.get('pos')![r]!));
  return ['pos', 'team', 'age', 'ovr', 'pot', 'height', 'weight', ...RATING_KEYS, ...[...pos].map((p) => fitColumnId(p as Position)), 'bestPos', 'bestFit'];
}

/** Which of the players is best in a row (indexes into `rows`); none for text and for rows where they tie. */
export function bestIn(t: Table, col: string, rows: readonly number[]): number[] {
  const c = t.col.get(col), a = t.num.get(col);
  if (!c || !a || c.better === 'none' || rows.length < 2) return [];
  const vals = rows.map((r) => a[r]!), ok = vals.filter((v) => !Number.isNaN(v));
  if (!ok.length) return [];
  const best = c.better === 'low' ? Math.min(...ok) : Math.max(...ok);
  const at = vals.flatMap((v, i) => (v === best ? [i] : []));
  return at.length === rows.length ? [] : at;
}

export function openCompare(host: HTMLElement, t: Table, rows: readonly number[], onRemove: (row: number) => void, onOpen: (row: number) => void): void {
  const s = openSheet(host, 'Compare');
  const draw = (list: readonly number[]): void => {
    if (!list.length) { s.body.replaceChildren(el('p', { className: 'muted', text: 'Add players from their cards (Compare).' })); return; }
    const head = el('tr', {}, [el('th', { text: '' }), ...list.map((r) => el('th', {}, [
      el('button', { className: 'xk-name', text: t.text.get('name')![r]!, onClick: () => { s.close(); onOpen(r); } }),
      el('button', { className: 'x-ib xk-x', text: '✕', onClick: () => { onRemove(r); draw(list.filter((x) => x !== r)); } }),
    ]))]);
    const body = compareRows(t, list).filter((id) => t.col.has(id)).map((id) => {
      const best = new Set(bestIn(t, id, list));
      return el('tr', {}, [el('th', { text: t.col.get(id)!.label }), ...list.map((r, i) => el('td', { className: best.has(i) ? 'best' : '', text: display(t, id, r) }))]);
    });
    s.body.replaceChildren(el('div', { className: 'xk-wrap' }, [el('table', { className: 'xk' }, [el('thead', {}, [head]), el('tbody', {}, body)])]));
  };
  draw(rows);
}
