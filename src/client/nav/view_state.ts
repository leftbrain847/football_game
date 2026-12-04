/**
 * Where you were on a page, as data (pure: no DOM, tested). A page keeps "parts": a scroll offset, a table's sort,
 * a filter set, an open tab. Each part has a key and can read and set its own state. Leaving a page captures every
 * part on it; coming back sets them again once the redrawn page has them (content can arrive late, so restoring is
 * a few passes, one per frame, until every part took or the frames run out). src/client/nav/keep.ts wires it to the
 * DOM.
 */

/** A part of a page whose state survives leaving it. */
export interface Part {
  get(): unknown;
  /**
   * Put the state back. Return false when it can't take yet (the content isn't tall enough to scroll to the spot):
   * it's tried again next frame. `last` is the final try: do the best you can (scroll as far as there is).
   */
  set(v: unknown, last: boolean): boolean | void;
}

/** A page as you left it: each part's state by key. */
export interface ViewState {
  readonly parts: Readonly<Record<string, unknown>>;
}

export const VIEW_STATE = {
  /** Frames a restore keeps trying for parts that haven't arrived or can't take yet (~1.5 s at 60 fps). */
  frames: 90,
  /** The key of the window's own scroll; always restored last, after the parts that change the page's height. */
  windowKey: '@window',
};

/** Keys made unique in page order: a second `table` is `table#1`, a third `table#2`. */
export function numberKeys(keys: readonly string[]): string[] {
  const seen = new Map<string, number>();
  return keys.map((k) => {
    const n = seen.get(k) ?? 0;
    seen.set(k, n + 1);
    return n ? `${k}#${n}` : k;
  });
}

/** The state of every part on the page, by key. */
export function captureParts(onPage: ReadonlyMap<string, Part>): ViewState {
  const parts: Record<string, unknown> = {};
  for (const [k, p] of onPage) {
    const v = p.get();
    if (v !== undefined) parts[k] = v;
  }
  return { parts };
}

/**
 * One restore pass: set every saved part that is on the page now and not done yet (the window's scroll last).
 * A part that takes is added to `done`. `onPage` is asked again after each part that took, since setting one can
 * redraw the page under the rest (a filter redraws its table). Returns the keys still to do.
 */
export function restorePass(saved: ViewState, onPage: () => ReadonlyMap<string, Part>, done: Set<string>, last = false): string[] {
  const keys = Object.keys(saved.parts).filter((k) => !done.has(k));
  const order = [...keys.filter((k) => k !== VIEW_STATE.windowKey), ...keys.filter((k) => k === VIEW_STATE.windowKey)];
  let page = onPage();
  for (const k of order) {
    const p = page.get(k);
    if (!p) continue;
    if (p.set(saved.parts[k], last) !== false) { done.add(k); page = onPage(); }
  }
  return keys.filter((k) => !done.has(k));
}

/** Where a saved scroll offset can go now: itself if the content reaches it, else null (wait), or on the last try as far as there is. */
export function scrollFits(saved: number, max: number, last = false): number | null {
  if (!(saved > 0)) return 0;
  if (saved <= max + 1) return saved;
  return last ? Math.max(0, max) : null;
}

/** Two states the same? (A part setting itself to what it already shows can skip its redraw.) */
export const sameState = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

// --- a stack of pages, each with the view it was left at ---------------------------------------------------------

/** Pages, deepest last, and how each was left (null: never left, or a tab swap). */
export interface PageStack<R> {
  readonly stack: readonly R[];
  readonly views: readonly (ViewState | null)[];
}

export const stackOf = <R>(start: R): PageStack<R> => ({ stack: [start], views: [null] });

/** Open `r` over the top page, which is left at `view`. */
export function stackGo<R>(s: PageStack<R>, r: R, view: ViewState | null): PageStack<R> {
  const views = [...s.views];
  views[views.length - 1] = view;
  return { stack: [...s.stack, r], views: [...views, null] };
}

/** Back to page `i` (default: the one under the top). Returns the stack and the view to restore there. */
export function stackBack<R>(s: PageStack<R>, i = s.stack.length - 2): { s: PageStack<R>; view: ViewState | null } {
  if (i < 0 || i >= s.stack.length - 1) return { s, view: null };
  return { s: { stack: s.stack.slice(0, i + 1), views: s.views.slice(0, i + 1) }, view: s.views[i] ?? null };
}

/** Swap the top page (a tab inside the section): no view kept for what it replaced. */
export function stackSwap<R>(s: PageStack<R>, r: R): PageStack<R> {
  return { stack: [...s.stack.slice(0, -1), r], views: [...s.views.slice(0, -1), null] };
}

/** The stack with the top page's current view written in (what a host keeps to remount it exactly). */
export function stackLeft<R>(s: PageStack<R>, view: ViewState | null): PageStack<R> {
  return { stack: s.stack, views: [...s.views.slice(0, -1), view] };
}
