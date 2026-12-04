/**
 * The design system's building blocks (styles in styles.css, `ui-*` classes): app bar, hero, tiles, list rows,
 * tabs, chips, sheets, toasts, empty states and a team-colour band. Every screen builds from these so new screens
 * (the League section, say) get the look for free. Text always goes in as text; colours come from classes or, for a
 * team's own colours, SVG presentation attributes (the CSP allows no inline styles).
 */
import type { TeamSpec } from '../teams';
import { isHex } from '../teams/spec';
import { h, mount, type SvgNode } from './teams/svg';
import { el } from './ui';

const add = (parent: Node, ...children: (Node | null | undefined | false)[]): void => {
  for (const c of children) if (c) parent.appendChild(c);
};

export interface AppBarOptions {
  /** Small line above the title (the section: "Franchise", "League explorer"). */
  kicker?: string;
  title: string;
  /** Back: where it goes, and what it's called for screen readers ("Back to Franchises"). */
  back?: { label: string; onClick: () => void };
  actions?: Node[];
}

/** The top bar of a page: a round back button, kicker and title, actions on the right. Escape goes back on a keyboard. */
export function appBar(o: AppBarOptions): HTMLElement {
  const bar = el('header', { className: 'ui-appbar' });
  if (o.back) {
    const b = iconButton('‹', o.back.label, o.back.onClick);
    b.classList.add('ui-back');
    bar.appendChild(b);
  }
  add(bar, el('div', { className: 'ui-appbar-title' }, [...(o.kicker ? [el('span', { className: 'ui-kicker', text: o.kicker })] : []), ...(o.title ? [el('b', { text: o.title })] : [])]));
  if (o.actions?.length) bar.appendChild(el('div', { className: 'ui-appbar-actions' }, o.actions));
  return bar;
}

/** A round icon button with a spoken name. */
export function iconButton(glyph: string, label: string, onClick: () => void): HTMLButtonElement {
  const b = el('button', { className: 'ui-iconbtn', text: glyph, onClick });
  b.setAttribute('aria-label', label);
  b.title = label;
  return b;
}

/** A page: app bar on top, then the content. `className` adds the screen's own class. */
export function page(bar: HTMLElement | null, children: (Node | null | undefined | false)[], className = ''): HTMLElement {
  const m = el('main', { className: `menu ui-page${className ? ` ${className}` : ''}` });
  add(m, bar, ...children);
  // A page with a big title: the bar's small title waits until the big one scrolls away (no title said twice).
  const big = m.querySelector(':scope > .ui-hero, :scope > .ds-pagehead');
  if (bar && big && typeof IntersectionObserver !== 'undefined') {
    bar.classList.add('ui-appbar-quiet');
    new IntersectionObserver(([e]) => bar.classList.toggle('ui-appbar-scrolled', !!e && !e.isIntersecting), { rootMargin: '-64px 0px 0px 0px' }).observe(big);
  }
  return m;
}

/** The big heading of a page, with an optional kicker and a line under it. */
export function hero(title: string, sub?: string, kicker?: string): HTMLElement {
  return el('header', { className: 'ui-hero' }, [
    ...(kicker ? [el('span', { className: 'ui-kicker', text: kicker })] : []),
    el('h1', { text: title }),
    ...(sub ? [el('p', { text: sub })] : []),
  ]);
}

/** A menu tile: title, a line under it, a chevron. `feature` makes it the wide, gold-lit first choice. */
export function tile(title: string, sub: string, onClick: () => void, feature = false): HTMLButtonElement {
  return el('button', { className: `ui-tile${feature ? ' feature' : ''}`, onClick }, [el('span', { className: 'ui-tile-title', text: title }), el('span', { className: 'ui-tile-sub', text: sub })]);
}

export interface RowOptions {
  title: string;
  sub?: string;
  lead?: Node | null;
  trail?: (Node | null)[];
  onClick?: () => void;
}

/** A list row: lead (a face, a logo), title and sub, trailing bits. A button when it does something. */
export function row(o: RowOptions): HTMLElement {
  const main = el('span', { className: 'ui-row-main' }, [el('span', { className: 'ui-row-title', text: o.title }), ...(o.sub ? [el('span', { className: 'ui-row-sub', text: o.sub })] : [])]);
  const trail = o.trail?.filter((n): n is Node => !!n) ?? [];
  const kids = [...(o.lead ? [o.lead] : []), main, ...(trail.length ? [el('span', { className: 'ui-row-trail' }, trail)] : [])];
  return o.onClick ? el('button', { className: 'ui-row', onClick: o.onClick }, kids) : el('div', { className: 'ui-row' }, kids);
}

/** Rows in one card. */
export const list = (rows: Node[]): HTMLElement => el('div', { className: 'ui-list' }, rows);

/** Segmented tabs; `on` is the current one. */
export function tabs<T extends string>(items: readonly { id: T; label: string }[], on: T, pick: (id: T) => void): HTMLElement {
  const box = el('div', { className: 'ui-tabs' });
  box.setAttribute('role', 'tablist');
  for (const it of items) {
    const b = el('button', { className: `ui-tab${it.id === on ? ' on' : ''}`, text: it.label, onClick: () => pick(it.id) });
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-selected', String(it.id === on));
    box.appendChild(b);
  }
  return box;
}

/** A chip; `on` marks it chosen. */
export function chip(label: string, on: boolean, onClick: () => void): HTMLButtonElement {
  const b = el('button', { className: `ui-chip${on ? ' on' : ''}`, text: label, onClick });
  b.setAttribute('aria-pressed', String(on));
  return b;
}

/** An empty state: a mark, what's missing, what to do about it. */
export function emptyState(mark: string, title: string, body?: string, action?: Node): HTMLElement {
  const m = el('span', { className: 'ui-empty-mark', text: mark });
  m.setAttribute('aria-hidden', 'true');
  return el('div', { className: 'ui-empty' }, [m, el('b', { text: title }), ...(body ? [el('p', { text: body })] : []), ...(action ? [action] : [])]);
}

/** A stat: a number over its label. */
export const stat = (label: string, value: string | number): HTMLElement => el('div', { className: 'ui-stat' }, [el('b', { text: String(value) }), el('span', { text: label })]);

/** A bottom sheet (a centred dialog on a wide screen). Returns its body and a close; tapping outside or Escape closes. */
export function sheet(title: string, onClose?: () => void): { root: HTMLElement; body: HTMLElement; close: () => void } {
  const body = el('div', { className: 'ui-sheet-body' });
  const close = (): void => {
    scrim.remove();
    document.removeEventListener('keydown', onKey);
    onClose?.();
  };
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') close();
  };
  const head = el('div', { className: 'ui-sheet-head' }, [el('h2', { text: title }), iconButton('✕', 'Close', close)]);
  const panel = el('div', { className: 'ui-sheet' }, [head, body]);
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');
  panel.setAttribute('aria-label', title);
  const scrim = el('div', { className: 'ui-scrim' }, [panel]);
  scrim.addEventListener('pointerdown', (e) => {
    if (e.target === scrim) close();
  });
  document.addEventListener('keydown', onKey);
  document.body.appendChild(scrim);
  return { root: scrim, body, close };
}

let toastEl: HTMLElement | null = null;
let toastTimer = 0;
/** One line of news over the bottom of the screen for `ms`; a new one replaces it. Read out by screen readers. */
export function toast(text: string, tone: 'plain' | 'bad' = 'plain', ms = 2400): void {
  if (!toastEl || !toastEl.isConnected) {
    toastEl = el('div', { className: 'ui-toast' });
    toastEl.setAttribute('role', 'status');
    toastEl.setAttribute('aria-live', 'polite');
    document.body.appendChild(toastEl);
  }
  const t = toastEl;
  t.textContent = text;
  t.className = `ui-toast${tone === 'bad' ? ' bad' : ''}`;
  // next frame, so the slide-in plays even when the element is new
  requestAnimationFrame(() => t.classList.add('show'));
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => t.classList.remove('show'), ms);
}

/**
 * A team's colours as a broadcast band: its primary in a diagonal sweep fading into the night, a secondary stripe.
 * Pure data (tested); `teamBandEl` mounts it. `id` keeps the gradient ids unique on the page.
 */
export function teamBand(team: Pick<TeamSpec, 'palette'>, id: string): SvgNode {
  const p = isHex(team.palette?.primary) ? team.palette.primary : '#33415a';
  const s = isHex(team.palette?.secondary) ? team.palette.secondary : '#ffd21f';
  const g = `tb-${id.replace(/[^a-z0-9_-]/gi, '')}`;
  return h('svg', { class: 'ui-team-band', viewBox: '0 0 400 200', preserveAspectRatio: 'none', 'aria-hidden': 'true', focusable: 'false' }, [
    h('defs', {}, [
      h('linearGradient', { id: g, x1: 0, y1: 0, x2: 1, y2: 0.4 }, [
        h('stop', { offset: 0, 'stop-color': p, 'stop-opacity': 0.95 }),
        h('stop', { offset: 0.55, 'stop-color': p, 'stop-opacity': 0.35 }),
        h('stop', { offset: 1, 'stop-color': p, 'stop-opacity': 0 }),
      ]),
    ]),
    h('rect', { x: 0, y: 0, width: 400, height: 200, fill: `url(#${g})` }),
    h('polygon', { points: '250,0 268,0 188,200 170,200', fill: s, 'fill-opacity': 0.55 }),
    h('polygon', { points: '276,0 282,0 202,200 196,200', fill: s, 'fill-opacity': 0.35 }),
  ]);
}

export const teamBandEl = (team: Pick<TeamSpec, 'palette'>, id: string): SVGElement => mount(teamBand(team, id));
