/**
 * The explorer screen's settings and its pure layout maths (tested without a browser). Sizes here must match the
 * classes in explore.css (the CSP forbids inline styles, so widths are classes, not numbers set from code).
 */
import type { ColumnDef } from '../../franchise/explore';

export const EXPLORE_UI = {
  /** Row height in px (explore.css `.xg-row`). */
  rowH: 36,
  /** Rows drawn above and below the visible ones. */
  overscan: 10,
  /** Hold this long on a column header to open its filter, ms. */
  longPressMs: 450,
  /** Pointer travel that cancels a long press, px. */
  longPressSlop: 10,
  /** Search box: wait this long after typing before filtering, ms. */
  searchDelayMs: 120,
  /** Rows the formula builder previews. */
  formulaPreview: 5,
  /** Lookalikes shown on the player card. */
  lookalikes: 5,
  /** Positions offered as quick filter chips, in order. */
  quickPositions: ['QB', 'RB', 'WR', 'TE', 'OT', 'OG', 'C', 'DE', 'DT', 'LB', 'CB', 'S', 'K', 'P'],
  /** Notches across a number filter's slider (whole-number columns step by 1). */
  sliderSteps: 100,
  /** localStorage key remembering the "how to filter" hint was seen (shown until the first filter). */
  hintKey: 'football.explore.filterHint.v1',
  /** localStorage key of the saved views. */
  storageKey: 'football.explore.views.v1',
} as const;

/** Rows to draw for a scroll position: [first, end) with overscan, clamped to the list. */
export function visibleRange(scrollTop: number, viewportH: number, total: number, rowH: number = EXPLORE_UI.rowH, overscan: number = EXPLORE_UI.overscan): { first: number; end: number } {
  const first = Math.max(0, Math.floor(scrollTop / rowH) - overscan);
  const end = Math.min(total, Math.ceil((scrollTop + viewportH) / rowH) + overscan);
  return { first: Math.min(first, end), end };
}

/** The width class of a column (explore.css): names wide, text medium, numbers narrow. */
export function widthClass(c: ColumnDef): string {
  if (c.id === 'name') return 'w-name';
  if (c.id === 'traits' || c.id === 'origin') return 'w-wide';
  if (c.kind === 'text' || c.format === 'height' || c.format === 'money' || c.group === 'formula') return 'w-mid';
  return 'w-num';
}

/** Next sort when a header is tapped: numbers start high-first, text A-first; a second tap flips. */
export function nextSort(cur: { col: string; dir: 'asc' | 'desc' } | null, c: ColumnDef): { col: string; dir: 'asc' | 'desc' } {
  const first: 'asc' | 'desc' = c.kind === 'num' && c.better !== 'low' ? 'desc' : 'asc';
  if (cur?.col !== c.id) return { col: c.id, dir: first };
  return { col: c.id, dir: cur.dir === 'asc' ? 'desc' : 'asc' };
}
