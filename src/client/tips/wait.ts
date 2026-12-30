/**
 * What every wait shows (J, 2026-12-30; docs/decisions/loading_tips.md): a tip, where to find it, and one line about a
 * player you follow. `tipBox` goes on any screen that waits; `waitCard` is a whole wait of its own, docked at the bottom
 * over the page. The words change slowly with a soft fade, no movement; with reduced motion they just change. It never
 * holds the work up: a timer that looks twice a second and stops when the box has left the page.
 */
import { loadThrowControl } from '../game/throw_control';
import { loadNext } from '../game/next/panel';
import { el } from '../ui';
import { tipDeck, type Tip, type TipSetup } from './list';
import './tips.css';

export const TIP_BOX = {
  /** How long a tip stays: this for each word, and never less than the minimum, ms. Slow reading is about three words a second. */
  perWordMs: 380,
  minMs: 6500,
  /** The new words fade in over this, ms. */
  fadeMs: 500,
  /** How often the box looks whether it is time, ms. */
  lookMs: 500,
  /** A wait that follows another this closely (a page drawn again, the next step of the same wait) carries on with its tip, ms. */
  carryMs: 1500,
  label: 'Tip',
  game: 'Getting the game ready',
};

/** How long this tip stays up. */
export const holdMs = (t: Pick<Tip, 'text' | 'where'>, c = TIP_BOX): number => Math.max(c.minMs, `${t.text} ${t.where}`.split(/\s+/).length * c.perWordMs);

const storage = (): Storage | null => { try { return window.localStorage; } catch { return null; } };
const media = (q: string): boolean => { try { return !!globalThis.matchMedia?.(q).matches; } catch { return false; } };
const setup = (): TipSetup => ({ next: loadNext(storage()), touch: media('(pointer: coarse)'), throwControl: loadThrowControl(storage()) });

/** One turn of tips for the whole app, so a wait never opens on the tip the last one closed with. */
const draw = tipDeck();
let tip: Tip | null = null, since = 0, seen = -Infinity, turn = 0;

function fadeIn(n: HTMLElement): void {
  if (!media('(prefers-reduced-motion: reduce)')) n.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: TIP_BOX.fadeMs, easing: 'ease-out' });
}

/** The box. `follow`: the lines about players you follow in this game, read again at every change (`followedLines`); none: no line. */
export function tipBox(follow?: () => readonly string[]): HTMLElement {
  const text = el('p', { className: 'tip-text' }), where = el('p', { className: 'tip-where' }), line = el('p', { className: 'tip-follow' });
  const words = el('div', { className: 'tip-words' }, [el('span', { className: 'tip-label', text: TIP_BOX.label }), text, where]);
  const box = el('aside', { className: 'tip-box' }, [words, line]);
  // Read aloud, tips would talk over the wait's own progress.
  box.setAttribute('aria-live', 'off');
  box.setAttribute('aria-label', TIP_BOX.label);
  let said = 0;
  const say = (): void => {
    said = turn;
    text.textContent = tip?.text ?? '';
    where.textContent = tip?.where ?? '';
    words.hidden = !tip;
    let lines: readonly string[] = [];
    try { lines = follow?.() ?? []; } catch (e) { console.warn('No line about a followed player.', e); }
    line.textContent = lines.length ? lines[turn % lines.length]! : '';
    line.hidden = !lines.length;
    box.hidden = !tip && !lines.length;
  };
  const next = (now: number): void => { tip = draw(setup()); since = now; turn++; };
  const start = performance.now();
  if (!tip || start - seen > TIP_BOX.carryMs) next(start);
  seen = start;
  say();
  let shown = false;
  const timer = setInterval(() => {
    const now = performance.now();
    if (!box.isConnected) {
      // Gone from the page, or never put on it.
      if (shown || now - start > TIP_BOX.minMs) clearInterval(timer);
      return;
    }
    shown = true;
    seen = now;
    if (!tip || now - since >= holdMs(tip)) next(now);
    // Changed here, or by another box on the page.
    if (said === turn) return;
    say();
    fadeIn(words);
    fadeIn(line);
  }, TIP_BOX.lookMs);
  return box;
}

export interface WaitCard {
  /** What it is doing, and how far it is (0 to 1; null: no telling). */
  tell(words: string, share: number | null): void;
  close(): void;
}

/** A wait of its own, over the bottom of the page you are on: what it is doing, how far it is, and the box. The page behind stays yours to use, scrolled clear of it. */
export function waitCard(follow?: () => readonly string[]): WaitCard {
  const title = el('p', { className: 'wait-title' }), bar = el('progress', { className: 'wait-bar' });
  title.setAttribute('role', 'status');
  bar.max = 1;
  bar.setAttribute('aria-label', 'Progress');
  const card = el('section', { className: 'wait-card' }, [title, bar, tipBox(follow)]);
  document.body.appendChild(card);
  return {
    tell(words, share) { if (title.textContent !== words) title.textContent = words; bar.hidden = share === null; bar.value = share ?? 0; },
    close: () => card.remove(),
  };
}

let setting = false;
/**
 * The moment before a game: its field and teams are built in one go, which holds the page (half a second on a computer, two or three on a
 * slow phone), so the card is drawn first, then `go` builds the game and the card goes with the page it was on.
 */
export function beforeGame(go: () => void, follow?: () => readonly string[]): void {
  // A second tap while the first is on its way.
  if (setting) return;
  setting = true;
  const card = waitCard(follow);
  card.tell(TIP_BOX.game, null);
  requestAnimationFrame(() => setTimeout(() => { setting = false; try { go(); } finally { card.close(); } }, 0));
}
