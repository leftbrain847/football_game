/**
 * The insight section's frame: where you are (a stack of routes, shown as breadcrumbs), how a page is drawn into the
 * host's root, and the small building blocks every insight page shares (sections, KPI tiles, fact rows, links).
 * DOM only; every number comes from src/league/insight (pure, tested). Text goes in as text.
 */
import type { Position } from '../../franchise/positions';
import type { Fact } from '../../league/warehouse';
import { colourSlots, factTarget, factWords, type InsightSource } from '../../league/insight';
import { captureView, keepScroll, restoreView, type ViewState } from '../nav/keep';
import { stackBack, stackGo, stackLeft, stackOf, stackSwap, type PageStack } from '../nav/view_state';
import { el } from '../ui';
import { factFilm, type FilmFilter } from './film_links';
import type { Watch3dLook } from '../game/watch3d';
import type { ReelShelf } from '../plays/reels';
import './insight.css';

/** Every page of the section. */
export type Route =
  | { k: 'story' }
  /** `pos`: the position the Bodies view is on. */
  | { k: 'trends'; view?: TrendView; pos?: Position }
  | { k: 'explore' }
  /** `filter`: a deep link's filters (film_links.ts), set when the page opens. */
  | { k: 'film'; filter?: FilmFilter }
  | { k: 'era'; cube: 'family' | 'call'; from: number; to: number }
  | { k: 'decade'; from: number }
  | { k: 'season'; season: number }
  | { k: 'family'; key: string }
  | { k: 'call'; key: string }
  | { k: 'team'; team: string; season?: number }
  | { k: 'people'; season?: number; group?: string }
  | { k: 'player'; id: string }
  | { k: 'play'; id: string }
  | { k: 'rule'; season: number }
  | { k: 'snap'; season: number; row: number }
  | { k: 'compare'; a: [number, number]; b: [number, number] }
  | { k: 'whatif' }
  /** The Reels list, and one reel (src/client/insight/reels.ts). */
  | { k: 'reels' }
  /** `shelf`: which shelf the reel is on (the league's when absent). */
  | { k: 'reel'; id: number; shelf?: string };

export type TrendView = 'concepts' | 'defenses' | 'mix' | 'bodies' | 'moves' | 'scoring';

/** What the host gives the section. */
export interface InsightCtx {
  source: InsightSource;
  /** Leave the section (the hub, the old League tabs). Absent: no way out shown. */
  onBack?: () => void;
  backLabel?: string;
  /** A player's face (the host's portrait service), or null when it has none for him. Absent: no faces. */
  face?: (playerId: string, size: 'row' | 'thumb' | 'card') => HTMLElement | null;
  /** A player's page in the host (the franchise's player card) when he's still there: what opens it, or null. */
  openPlayer?: (playerId: string) => (() => void) | null;
  /**
   * A play's page in the host (the League section's play page: its diagram, a film of one snap, its history), by its
   * lore id: what opens it, or null. Absent or null: a play's name opens its family tree here instead.
   */
  openPlay?: (playId: string) => (() => void) | null;
  /** "Rewind to here" on a season's page: the host's Go back in time screen on that season. Absent: not offered. */
  rewindTo?: (season: number) => void;
  /** A rewound file: the file it came from and the season it branched on (src/client/insight/whatif.ts). Absent: not rewound. */
  whatIf?: { from: number; load: () => Promise<InsightSource | null> };
  /**
   * The Film Room's Rebuild: these seasons' plays were cleared (or never graded), so they can't answer; the host's
   * Make again for them (the League section's Data tab). Absent: the seasons are named, no button.
   */
  rebuild?: (seasons: number[]) => void;
  /** Who the teams and players are in a snap's "Watch in 3D" (their uniforms, positions and jerseys). Absent: plain teams, neutral builds. */
  look?: Watch3dLook;
  /**
   * Pages of this section that live elsewhere in the host (J, 2026-12-22: every feature has one home): what opens `r`
   * there, or null when it's this mount's own. Asked before a link goes to another page. Absent: every page is here.
   */
  elsewhere?: (r: Route) => (() => void) | null;
  /** The lines about players followed in this league, for a wait (../tips/wait.ts). Absent: none. */
  follow?: () => readonly string[];
  /** The top pages' own tab row (Story, Trends, …) isn't drawn: the host's tabs do that. */
  noTabs?: boolean;
  /** The league's reels on this device (src/client/plays/reels.ts), shown beside the device's shelf. */
  reels?: ReelShelf;
  /** The device's shelf (src/client/film/shelves.ts); absent: the plays store's. Tests and dev pages pass their own. */
  deviceReels?: ReelShelf;
}

/** The section's state while it's on screen. */
export interface Nav {
  ctx: InsightCtx;
  src: InsightSource;
  /** Colour slots for families and calls across all seasons (colour follows the key everywhere). */
  famSlots: Map<string, number>;
  callSlots: Map<string, number>;
  go(r: Route): void;
  /** Back one page (or to the section's start). */
  back(): void;
  /** Replace the top page (tabs inside the section's top level). */
  swap(r: Route): void;
  /** Where the section is now: every page, the top one as it looks (mount again with this to come back here). */
  memo(): NavMemo;
}

export type Draw = (nav: Nav, r: Route) => HTMLElement;

/** Where the section was: its pages and how each was left (a host keeps it to come back to exactly there). */
export type NavMemo = PageStack<Route>;

/**
 * Mount the section into `root`, at `start`: a page, or a memo from `nav.memo()` to land back where you were (every
 * page in the stack, the top one at its scroll, sorts and choices). Back inside the section lands the same way.
 * Returns the nav (tests, the host's back button).
 */
export function mountSection(root: HTMLElement, ctx: InsightCtx, start: Route | NavMemo, draw: Draw): Nav {
  let at: NavMemo = 'stack' in start ? start : stackOf(start);
  const rs = ctx.source.rollups();
  const leave = (): ViewState => captureView(document);
  // The scroll restore a Back (or landing from a memo) started: it ends with its page, so the next go, swap or back,
  // or leaving the section, cancels it (else it can scroll the next page for a few frames).
  let restoring = (): void => {};
  const endRestore = (): void => { restoring(); restoring = () => {}; };
  const close = (): void => { endRestore(); ctx.onBack?.(); };
  // The host's hand-offs (a player's or a play's page, Rewind to here, Rebuild) leave the section too: the restore ends first.
  const leaving = <A extends unknown[]>(f: (...a: A) => void) => (...a: A): void => { endRestore(); f(...a); };
  const handOff = <A extends unknown[]>(open: (...a: A) => (() => void) | null) => (...a: A): (() => void) | null => {
    const go = open(...a);
    return go && leaving(go);
  };
  const host: InsightCtx = {
    ...ctx,
    ...(ctx.openPlayer ? { openPlayer: handOff(ctx.openPlayer) } : {}),
    ...(ctx.openPlay ? { openPlay: handOff(ctx.openPlay) } : {}),
    ...(ctx.rewindTo ? { rewindTo: leaving(ctx.rewindTo) } : {}),
    ...(ctx.rebuild ? { rebuild: leaving(ctx.rebuild) } : {}),
  };
  /** A page the host keeps elsewhere: hand over to it (true), leaving this section. */
  const handedOver = (r: Route): boolean => {
    const out = ctx.elsewhere?.(r) ?? null;
    if (!out) return false;
    endRestore();
    out();
    return true;
  };
  const nav: Nav = {
    ctx: host, src: ctx.source,
    famSlots: colourSlots(rs, 'family'), callSlots: colourSlots(rs, 'call'),
    go: (r) => { if (handedOver(r)) return; endRestore(); at = stackGo(at, r, leave()); show(true); },
    back: () => { if (at.stack.length > 1) backTo(at.stack.length - 2); else close(); },
    swap: (r) => { if (handedOver(r)) return; endRestore(); at = stackSwap(at, r); show(false); },
    memo: () => stackLeft(at, leave()),
  };
  const backTo = (i: number): void => { endRestore(); const b = stackBack(at, i); at = b.s; show(false); restoring = restoreView(b.view); };
  const show = (scroll: boolean): void => {
    const stack = at.stack, r = stack[stack.length - 1]!;
    const crumbs = stack.length > 1 || ctx.onBack ? breadcrumbs(stack, ctx, backTo, close) : null;
    const pageEl = draw(nav, r);
    root.replaceChildren(el('div', { className: 'ins' }, [...(crumbs ? [crumbs] : []), pageEl]));
    if (scroll && typeof window !== 'undefined' && root.getBoundingClientRect().top < 0) root.scrollIntoView({ block: 'start' });
  };
  show(false);
  // Landing back from a memo: the top page as it was left.
  if ('stack' in start) restoring = restoreView(start.views[start.views.length - 1] ?? null);
  return nav;
}

/** A route's short name for breadcrumbs. */
export function routeName(r: Route, src: InsightSource): string {
  switch (r.k) {
    case 'story': return 'Story';
    case 'trends': return 'Trends';
    case 'explore': return 'Count snaps';
    case 'film': return 'Film Room';
    case 'era': return r.from === r.to ? String(r.from) : `${r.from}–${r.to}`;
    case 'decade': return `${r.from}s`;
    case 'season': return String(r.season);
    case 'family': return src.vocabulary.family(r.key);
    case 'call': return src.vocabulary.call(r.key);
    case 'team': return src.vocabulary.team(r.team).abbr;
    case 'people': return 'People';
    case 'player': return 'Player';
    case 'play': return 'Play';
    case 'rule': return `Rules ${r.season}`;
    case 'snap': return 'Snap';
    case 'compare': return 'Compare';
    case 'whatif': return 'What if';
    case 'reels': return 'Reels';
    case 'reel': return 'Reel';
  }
}

function breadcrumbs(stack: readonly Route[], ctx: InsightCtx, to: (i: number) => void, out: () => void): HTMLElement {
  const nav = el('nav', { className: 'ins-crumbs' });
  nav.setAttribute('aria-label', 'Where you are');
  if (ctx.onBack) {
    const b = el('button', { className: 'ins-crumb ins-out', text: `‹ ${ctx.backLabel ?? 'Back'}`, onClick: out });
    nav.appendChild(b);
  }
  stack.forEach((r, i) => {
    if (i || ctx.onBack) nav.appendChild(sep());
    const last = i === stack.length - 1;
    const b = el('button', { className: `ins-crumb${last ? ' on' : ''}`, text: routeName(r, ctx.source), onClick: () => { if (!last) to(i); } });
    if (last) b.setAttribute('aria-current', 'page');
    nav.appendChild(b);
  });
  return nav;
}
const sep = (): HTMLElement => { const s = el('span', { className: 'ins-sep', text: '/' }); s.setAttribute('aria-hidden', 'true'); return s; };

// --- building blocks -------------------------------------------------------------------------------------------

/** A page's head: a kicker, the title, an optional line. */
export function head(kicker: string, title: string, sub?: string): HTMLElement {
  return el('header', { className: 'ins-head' }, [
    el('span', { className: 'ins-kicker', text: kicker }),
    el('h1', { className: 'ins-title', text: title }),
    ...(sub ? [el('p', { className: 'ins-lede', text: sub })] : []),
  ]);
}

/** A titled section; `note` sits under the title (what it shows, how it's counted). */
export function section(title: string, kids: (Node | null)[], o: { note?: string; className?: string; action?: Node } = {}): HTMLElement {
  return el('section', { className: `ins-sec ${o.className ?? ''}` }, [
    el('div', { className: 'ins-sec-head' }, [el('h2', { text: title }), ...(o.action ? [o.action] : [])]),
    ...(o.note ? [el('p', { className: 'ins-note', text: o.note })] : []),
    ...kids.filter((k): k is Node => !!k),
  ]);
}

/** A number tile: label, value, and an optional change and small chart. */
export function kpi(label: string, value: string, o: { change?: string | null; sub?: string; chart?: Node; onClick?: () => void; tone?: 'up' | 'down' | 'plain' } = {}): HTMLElement {
  const kids: Node[] = [
    el('span', { className: 'ins-kpi-label', text: label }),
    el('b', { className: 'ins-kpi-value', text: value }),
    ...(o.change ? [el('span', { className: `ins-kpi-change ${o.tone ?? 'plain'}`, text: o.change })] : []),
    ...(o.sub ? [el('span', { className: 'ins-kpi-sub', text: o.sub })] : []),
    ...(o.chart ? [o.chart] : []),
  ];
  return o.onClick ? el('button', { className: 'ins-kpi link', onClick: o.onClick }, kids) : el('div', { className: 'ins-kpi' }, kids);
}

export const grid = (kids: Node[], cls = ''): HTMLElement => el('div', { className: `ins-grid ${cls}` }, kids);

/** A link-styled button. */
export const link = (text: string, onClick: () => void, cls = ''): HTMLButtonElement => el('button', { className: `ins-link ${cls}`, text, onClick });

/** A colour swatch for a slot (or Other). */
export function swatch(slot: number | 'o'): HTMLElement {
  const s = el('span', { className: `ins-swatch ${slot === 'o' || !slot ? 'so' : `s${slot}`}` });
  s.setAttribute('aria-hidden', 'true');
  return s;
}

/** A fact with its season, in this league's words, leading to its evidence (and its snap, when there is one). */
export function factRow(nav: Nav, f: Fact): HTMLElement {
  const t = factTarget(f);
  const open = (): void => nav.go(t.kind === 'family' ? { k: 'family', key: t.key } : t.kind === 'rule' ? { k: 'rule', season: t.season } : { k: 'season', season: t.season });
  const kind = f.kind === 'tookOver' ? 'Took over' : f.kind === 'faded' ? 'Faded' : f.kind === 'firstAppeared' ? 'New' : f.kind === 'ruleChanged' ? 'Rule' : 'Shift';
  const ptr = f.pointer && nav.src.rows ? f.pointer : null;
  return el('article', { className: `ins-fact ${f.kind}` }, [
    el('button', { className: 'ins-fact-season', text: String(f.season), onClick: () => nav.go({ k: 'season', season: f.season }) }),
    el('div', { className: 'ins-fact-body' }, [
      el('span', { className: 'ins-fact-kind', text: kind }),
      el('p', { text: factWords(f, nav.src.vocabulary) }),
      el('div', { className: 'ins-fact-links' }, [
        link('Evidence ›', open),
        ...(ptr ? [link('The snap ›', () => nav.go({ k: 'snap', season: ptr.season, row: ptr.row }))] : []),
        link('On film ›', () => nav.go({ k: 'film', filter: factFilm(f, nav.src.vocabulary) })),
      ]),
    ]),
  ]);
}

/** A column's classes: numbers right-aligned; `wide` columns only where there's room (not on a phone). */
const colClass = (c: { num?: boolean; wide?: boolean } | undefined): string => `${c?.num ? 'num' : ''}${c?.wide ? ' wide' : ''}`.trim();

/** A table: header and rows of text; a row with `go` is a button for its drill-down. */
export function table(cols: { label: string; num?: boolean; wide?: boolean }[], rows: { cells: (string | Node)[]; go?: () => void }[], caption?: string): HTMLElement {
  const t = el('table', { className: 'ins-table' });
  if (caption) t.appendChild(el('caption', { text: caption }));
  t.appendChild(el('thead', {}, [el('tr', {}, cols.map((c) => el('th', { className: colClass(c), text: c.label })))]));
  t.appendChild(el('tbody', {}, rows.map((r) => {
    const tr = el('tr', { className: r.go ? 'go' : '' }, r.cells.map((c, i) => el('td', { className: colClass(cols[i]) }, [typeof c === 'string' ? document.createTextNode(c) : c])));
    if (r.go) {
      tr.tabIndex = 0;
      tr.addEventListener('click', r.go);
      tr.addEventListener('keydown', (e) => { if (e.key === 'Enter') r.go!(); });
    }
    return tr;
  })));
  return keepScroll(el('div', { className: 'ins-table-wrap' }, [t]), 'ins-table');
}

/** A legend: swatch + name per series; tapping one opens it. */
export function legend(items: { label: string; slot: number | 'o'; go?: () => void }[]): HTMLElement {
  return el('div', { className: 'ins-legend' }, items.map((it) => {
    const kids = [swatch(it.slot), el('span', { text: it.label })];
    return it.go ? el('button', { className: 'ins-legend-item', onClick: it.go }, kids) : el('span', { className: 'ins-legend-item' }, kids);
  }));
}

/** Something the page waits on (an index, a film): a quiet placeholder, replaced when ready. */
export function later(make: () => Promise<Node | null>, waiting = 'Reading the plays…', none = 'Not available for this league.'): HTMLElement {
  const box = el('div', { className: 'ins-later' }, [el('p', { className: 'ins-note', text: waiting })]);
  void make().then((n) => box.replaceChildren(n ?? el('p', { className: 'ins-note', text: none })), (e: unknown) => box.replaceChildren(el('p', { className: 'ins-note', text: `Couldn't read it: ${e instanceof Error ? e.message : String(e)}` })));
  return box;
}
