/**
 * Stepping through a list from a player card: the card opened from a table (the explorer, the roster, the draft room,
 * a depth chart group) walks that table's rows in the order they are shown (its sort and filters as they are), by a
 * swipe, the arrow keys or the ‹ › buttons. Pure: the screens hand in the list and the gesture's numbers.
 */

export const LIST_NAV = {
  /** A swipe must travel at least this far sideways, px. */
  swipeMinPx: 48,
  /** ...more sideways than up or down: |dy| / |dx| at most this (a scroll of the card's body is not a swipe). */
  swipeMaxSlope: 0.6,
  /** ...and finish within this long, ms (a slow drag reads as a scroll or a text selection). */
  swipeMaxMs: 900,
  /** Step past the ends: false = stop at the first and the last. */
  wrap: false,
};
export type ListNavConfig = typeof LIST_NAV;

/** Where `current` sits in `list` (-1: not in it). */
export function indexIn<T>(list: ArrayLike<T>, current: T): number {
  for (let i = 0; i < list.length; i++) if (list[i] === current) return i;
  return -1;
}

/**
 * The item `dir` steps away from `current` (+1 the next, -1 the one before); `null` at an end (unless the config
 * wraps) or when `current` isn't in the list any more and the list is empty.
 * A `current` that left the list (filtered out while its card was open) steps to the list's first or last item.
 */
export function stepIn<T>(list: ArrayLike<T>, current: T, dir: -1 | 1, cfg: Pick<ListNavConfig, 'wrap'> = LIST_NAV): T | null {
  const n = list.length;
  if (!n) return null;
  const i = indexIn(list, current);
  if (i < 0) return list[dir > 0 ? 0 : n - 1]!;
  let j = i + dir;
  if (j < 0 || j >= n) {
    if (!cfg.wrap) return null;
    j = (j + n) % n;
  }
  return j === i ? null : list[j]!;
}

/** "12 of 240" (1-based), or "" when the player isn't in the list. Thousands get a separator ("1,204 of 2,180"). */
export function positionText(index: number, total: number): string {
  if (index < 0 || index >= total) return '';
  const n = (x: number): string => x.toLocaleString('en-US');
  return `${n(index + 1)} of ${n(total)}`;
}

/**
 * A finished pointer gesture as a step: a swipe to the left (dx < 0) shows the next player (+1), to the right the one
 * before (-1); anything else (a tap, a scroll, a slow drag) is 0.
 */
export function swipeStep(dx: number, dy: number, ms: number, cfg: Omit<ListNavConfig, 'wrap'> = LIST_NAV): -1 | 0 | 1 {
  const ax = Math.abs(dx), ay = Math.abs(dy);
  if (!(ax >= cfg.swipeMinPx) || ay > ax * cfg.swipeMaxSlope || !(ms <= cfg.swipeMaxMs)) return 0;
  return dx < 0 ? 1 : -1;
}

/** A key as a step: → next, ← previous, anything else 0. */
export function keyStep(key: string): -1 | 0 | 1 {
  return key === 'ArrowRight' ? 1 : key === 'ArrowLeft' ? -1 : 0;
}
