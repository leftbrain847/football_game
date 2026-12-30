/**
 * "What changed" after a sim (src/league/insight/what_changed.ts picks and words the lines): which seasons a league's
 * card covers (written down by job_app.ts as each simmed season lands, kept per league until dismissed), and the card
 * itself: a title, the span it compares, the biggest counted shifts, each a tap to its evidence page in the League
 * insight section, and ✕ to dismiss. The hub shows it until dismissed; the League section's sim panel shows it when a
 * run ends. DOM and localStorage only.
 */
import { extendSpan, spanWords, spreadLine, WHAT_CHANGED_CONFIG, whatChangedCard, type ChangeCard, type ChangeLine, type ChangeTarget, type InsightSource } from '../../league/insight';
import { designsOf } from '../../league/designs';
import { leagueOf } from '../../league/saved';
import { DEFAULT_SPREAD_CONFIG } from '../../league/spread_config';
import type { AlmanacSource } from '../../league/almanac';
import type { FranchiseState } from '../../franchise';
import { card, section, skeleton } from '../ds/components';
import { el } from '../ui';
import './league.css';

export const WHAT_CHANGED_UI = {
  /** Where each league's span is kept (league world key → span). */
  key: 'football-game.what-changed.v1',
  /** Leagues remembered at most (the oldest go). */
  maxLeagues: 8,
};

export interface Span { from: number; to: number }
type Store = Pick<Storage, 'getItem' | 'setItem'> | null;

const storage = (): Store => { try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; } };

function readAll(s: Store): [string, Span][] {
  try {
    const v = JSON.parse(s?.getItem(WHAT_CHANGED_UI.key) ?? '[]') as unknown;
    return Array.isArray(v) ? v.filter((x): x is [string, Span] => Array.isArray(x) && typeof x[0] === 'string' && Number.isInteger(x[1]?.from) && Number.isInteger(x[1]?.to)) : [];
  } catch { return []; }
}
const writeAll = (s: Store, all: [string, Span][]): void => { try { s?.setItem(WHAT_CHANGED_UI.key, JSON.stringify(all.slice(-WHAT_CHANGED_UI.maxLeagues))); } catch { /* not kept: no card */ } };

/** The span on show for a league (null: none, or dismissed). */
export const spanOf = (world: string, s: Store = storage()): Span | null => readAll(s).find(([w]) => w === world)?.[1] ?? null;

/** A season was simmed for `world`: the card on show grows to take it in (or a new one starts). */
export function noteSimmed(world: string, year: number, s: Store = storage()): Span {
  const all = readAll(s), prev = all.find(([w]) => w === world)?.[1] ?? null, next = extendSpan(prev, year);
  writeAll(s, [...all.filter(([w]) => w !== world), [world, next]]);
  return next;
}

/** The card was dismissed: gone until the next sim. */
export function dismissSpan(world: string, s: Store = storage()): void {
  const all = readAll(s);
  if (all.some(([w]) => w === world)) writeAll(s, all.filter(([w]) => w !== world));
}

/** The card for a span. `go`: open a line's evidence page; `dismiss`: ✕. */
export function changeCardEl(c: ChangeCard, go: (t: ChangeTarget) => void, dismiss: () => void, title = c.title): HTMLElement {
  const x = el('button', { className: 'ghost wc-x', text: '✕', onClick: dismiss });
  x.setAttribute('aria-label', 'Dismiss what changed');
  return card([
    el('div', { className: 'wc-head' }, [
      el('div', { className: 'wc-txt' }, [el('h3', { className: 'wc-title', text: title }), el('p', { className: 'wc-sub', text: c.sub })]),
      x,
    ]),
    c.lines.length
      ? el('ul', { className: 'wc-lines' }, c.lines.map((l) => el('li', {}, [el('button', { className: 'wc-line', onClick: () => go(l.target) }, [
        el('span', { className: 'wc-line-text', text: l.text }),
        el('span', { className: 'wc-chev', text: '›' }),
      ])])))
      : el('p', { className: 'wc-none', text: 'Nothing moved much: the league played much as it did before.' }),
  ], { className: 'wc-card' });
}

/** A play you drew that other teams took in the span (nothing while Your play spreads is off). */
function yourPlays(src: InsightSource, span: Span): ChangeLine[] {
  const a: AlmanacSource | null = DEFAULT_SPREAD_CONFIG.enabled ? (src.almanac?.() ?? null) : null;
  const l = a?.adapt ? spreadLine(leagueOf(a.franchise as FranchiseState)?.adapt ?? null, designsOf(a.franchise as FranchiseState), src.rollups(), span, src.vocabulary) : null;
  return l ? [l] : [];
}

/**
 * The card for `world`'s span from a source (loaded once it's read), or nothing: no span on show, no plays for it.
 * `onDismiss` runs after the span is forgotten (the host removes the box).
 */
export function whatChangedBox(world: string, source: () => Promise<InsightSource>, go: (t: ChangeTarget) => void, o: { inSection?: boolean; onDismiss?: () => void } = {}): HTMLElement | null {
  const span = spanOf(world);
  if (!span) return null;
  const box = o.inSection
    ? section({ title: 'What changed', sub: 'The biggest counted shifts since your last sim. Tap one for its evidence.', className: 'wc-sec' }, [skeleton(3, 'Reading what changed')])
    : el('div', { className: 'wc-box' }, [skeleton(3, 'Reading what changed')]);
  const dismiss = (): void => { dismissSpan(world); box.remove(); o.onDismiss?.(); };
  void source().then((src) => {
    const c = whatChangedCard(src.rollups(), src.seasonLines(), span, src.vocabulary, WHAT_CHANGED_CONFIG, yourPlays(src, span));
    if (!c) { box.remove(); return; }
    box.querySelector('.ds-skeleton')?.remove();
    box.appendChild(changeCardEl(c, go, dismiss, o.inSection ? `Seasons ${spanWords(c.from, c.to)}` : c.title));
  }, () => box.remove());
  return box;
}
