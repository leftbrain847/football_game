/**
 * Coming back to exactly where you were (DOM side of src/client/nav/view_state.ts). A component marks an element as
 * a kept part (`keepState`: a sortable table's sort, the explorer's view; `keepScroll`: a scrolling box); leaving a
 * page captures every part on it plus the window's scroll (`captureView`), and coming back puts them back once the
 * redrawn page has them (`restoreView`, a pass per frame). `returnTo(back)` wraps any Back: it captures now and
 * restores after `back` redraws. One mechanism for every screen: nothing per page but the parts it marks.
 */
import { captureParts, numberKeys, restorePass, sameState, scrollFits, VIEW_STATE, type Part, type ViewState } from './view_state';

export type { Part, ViewState } from './view_state';

const PARTS = new WeakMap<Element, Part>();

/** Mark `e` as a kept part under `key` (several with one key on a page are told apart by order). */
export function keepState<E extends HTMLElement>(e: E, key: string, part: Part): E {
  e.dataset['vs'] = key;
  PARTS.set(e, part);
  return e;
}

interface ScrollSpot { x: number; y: number }
const isSpot = (v: unknown): v is ScrollSpot => !!v && typeof v === 'object' && typeof (v as ScrollSpot).x === 'number' && typeof (v as ScrollSpot).y === 'number';

/** Keep a scrolling box's offsets (both ways), put back once its content is big enough. */
export function keepScroll<E extends HTMLElement>(e: E, key: string): E {
  return keepState(e, key, {
    get: () => ({ x: e.scrollLeft, y: e.scrollTop }),
    set: (v, last) => {
      if (!isSpot(v)) return true;
      const y = scrollFits(v.y, e.scrollHeight - e.clientHeight, last), x = scrollFits(v.x, e.scrollWidth - e.clientWidth, last);
      if (y === null || x === null) return false;
      e.scrollTop = y; e.scrollLeft = x;
      return true;
    },
  });
}

/** The window's own scroll. */
const windowPart: Part = {
  get: () => (typeof window === 'undefined' ? undefined : window.scrollY),
  set: (v, last) => {
    if (typeof v !== 'number') return true;
    const max = document.documentElement.scrollHeight - window.innerHeight;
    const y = scrollFits(v, max, last);
    if (y === null) return false;
    if (Math.abs(window.scrollY - y) > 1) window.scrollTo(0, y);
    return true;
  },
};

/** The kept parts on the page under `root`, by numbered key (the window's scroll too when `root` is the document). */
function partsOn(root: ParentNode): Map<string, Part> {
  const els = [...root.querySelectorAll<HTMLElement>('[data-vs]')].filter((e) => PARTS.has(e));
  const keys = numberKeys(els.map((e) => e.dataset['vs']!));
  const out = new Map<string, Part>(els.map((e, i) => [keys[i]!, PARTS.get(e)!]));
  if (root === document) out.set(VIEW_STATE.windowKey, windowPart);
  return out;
}

/** The page under `root` as it is now. */
export function captureView(root: ParentNode = document): ViewState {
  return captureParts(partsOn(root));
}

const nextFrame = (f: () => void): number => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(f) : setTimeout(f, 16) as unknown as number);
const USER_MOVES = ['pointerdown', 'wheel', 'touchstart', 'keydown'] as const;

/**
 * Put `saved` back on the page under `root`: now, then once a frame for the parts that haven't arrived or can't take
 * yet, until all took or `VIEW_STATE.frames` ran out. Stops early if the user starts moving. Returns a cancel.
 */
export function restoreView(saved: ViewState | null, root: ParentNode = document): () => void {
  if (!saved || !Object.keys(saved.parts).length) return () => {};
  const done = new Set<string>();
  let frame = 0, stopped = false;
  const stop = (): void => { stopped = true; for (const t of USER_MOVES) window.removeEventListener(t, stop, true); };
  for (const t of USER_MOVES) window.addEventListener(t, stop, { capture: true, passive: true });
  const pass = (): void => {
    if (stopped) return;
    const last = frame >= VIEW_STATE.frames;
    const left = restorePass(saved, () => partsOn(root), done, last);
    frame++;
    if (!left.length || last) stop();
    else nextFrame(pass);
  };
  pass();
  return stop;
}

/** A Back that lands where you were: captures the page now; after `back` redraws it, puts it back. */
export function returnTo(back: () => void, root: ParentNode = document): () => void {
  const at = captureView(root);
  return () => { back(); restoreView(at, root); };
}

/** For a part's `set`: skip the redraw when the state is already what's shown. */
export { sameState };
