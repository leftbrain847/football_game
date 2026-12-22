/**
 * Film: the home of reels and the snap search (docs/decisions/reels.md, film_room.md). Outside a franchise it is the
 * reel shelves alone; inside one, Best, Search (Count | Watch) and Reels. The host passes where to draw and, inside a
 * franchise, the league's source and two ready-made elements for Best.
 */
import type { InsightSource } from '../../league/insight';
import { mountFilmSearch, type InsightCtx, type NavMemo, type Route } from '../insight';
import { openingOf, type FilmTab } from './opening';
import { el } from '../ui';
import type { PlaysStore } from '../plays/store';
import { reelOne, reelsList, type ReelsHost } from './reels';
import { allShelves } from './shelves';
import { FILM_WORDS } from './words';
import '../insight/insight.css';
import './film.css';

export { mountFilmSearch } from '../insight';
export { openSaveSheet } from './save_sheet';
export { allShelves, deviceShelf, DEVICE_WORLD } from './shelves';

export type { FilmTab } from './opening';

export interface FilmFranchise {
  source: InsightSource;
  /** What the insight section's pages take (faces, player pages, Rebuild, the teams' looks, the league's reels). */
  ctx: Omit<InsightCtx, 'source' | 'onBack' | 'backLabel'>;
  worthALook?: () => HTMLElement | null;
  playOfWeek?: () => HTMLElement | null;
}

export interface FilmHomeOptions {
  root: HTMLElement;
  onBack?: () => void;
  backLabel?: string;
  franchise?: FilmFranchise;
  /** The tab to open (inside a franchise; default Best). */
  tab?: FilmTab;
  /** A deep link: opens Search or Reels at that page (wins over `tab`). Back (the button on top) runs `onBack`. */
  at?: Route;
  /** The league's world for its own reels' label (inside a franchise: `reelWorld` of its lineage). */
  world?: string;
  /** A league's name for its reels, when the host knows it. */
  leagueName?: (world: string) => string | undefined;
  store?: () => Promise<PlaysStore>;
  /** Back where it was left (wins over `at` and `tab`). */
  resume?: FilmMemo;
}

/** Where Film was: its tab and the search as it was left (`resume` opens it there again). */
export interface FilmMemo { tab: FilmTab; search: NavMemo | null }

export interface FilmHome { show(tab: FilmTab): void; memo(): FilmMemo;
  /** One step back inside Film (a snap to its search, a reel to the list); false at the top of a tab. */
  back(): boolean }

export function openFilmHome(o: FilmHomeOptions): FilmHome {
  const fr = o.franchise, body = el('div', { className: 'ins' });
  const start = openingOf({ franchise: !!fr, ...(o.at ? { at: o.at } : {}), ...(o.tab ? { tab: o.tab } : {}), ...(o.world ? { world: o.world } : {}) });
  let tab: FilmTab = o.resume?.tab ?? start.tab;
  let search: NavMemo | null = o.resume ? o.resume.search : start.page ? { stack: [start.page], views: [null] } : null, leave: (() => void) | null = null;
  const tabs = el('div', { className: 'film-tabs' });

  const host: ReelsHost = {
    shelves: () => allShelves({
      ...(o.store ? { store: o.store } : {}),
      ...(o.leagueName ? { leagueName: o.leagueName } : {}),
      ...(fr && o.world ? { own: { world: o.world, label: fr.source.label } } : {}),
    }),
    openReel: (shelf, id) => { stepBack = () => { show('reels'); return true; }; body.replaceChildren(el('button', { className: 'ghost film-back', text: '‹ All reels', onClick: () => show('reels') }), reelOne(host, shelf, id)); },
    back: () => show('reels'),
    ...(fr?.ctx.look ? { look: fr.ctx.look } : {}),
    ...(fr ? { inLeague: (e) => (e.from.world === fr.source.id ? () => { search = { stack: [{ k: 'film' }, { k: 'snap', season: e.from.season, row: e.from.row }], views: [null, null] }; show('search'); } : null) } : {}),
  };

  /** One step back inside the tab on show, or null at its top. */
  let stepBack: (() => boolean) | null = null;

  function show(t: FilmTab): void {
    leave?.();
    leave = null;
    stepBack = null;
    tab = t;
    if (fr) {
      tabs.replaceChildren(...(['best', 'search', 'reels'] as FilmTab[]).map((k) => {
        const b = el('button', { className: `ui-chip${k === tab ? ' on' : ''}`, text: FILM_WORDS.tabs[k], onClick: () => { const again = k === tab; show(k); if (again && k === 'search') { leave = null; search = null; show(k); } } });
        b.setAttribute('aria-pressed', String(k === tab));
        return b;
      }));
    }
    if (t === 'reels') { body.replaceChildren(reelsList(host)); return; }
    if (t === 'best') {
      const kids = [fr?.playOfWeek?.(), fr?.worthALook?.()].filter((x): x is HTMLElement => !!x);
      body.replaceChildren(...(kids.length ? kids : [el('p', { className: 'ins-note', text: FILM_WORDS.noBest })]));
      return;
    }
    const at = el('div', {});
    body.replaceChildren(at);
    const nav = mountFilmSearch(at, { ...fr!.ctx, source: fr!.source, noTabs: true }, search);
    leave = () => { search = nav.memo(); };
    stepBack = () => { if (nav.memo().stack.length < 2) return false; nav.back(); return true; };
  }

  o.root.replaceChildren(el('main', { className: 'film-home' }, [
    ...(o.onBack ? [el('button', { className: 'ghost film-back', text: `‹ ${o.backLabel ?? 'Back'}`, onClick: () => { leave?.(); leave = null; o.onBack!(); } })] : []),
    ...(fr ? [tabs] : []),
    body,
  ]));
  show(tab);
  if (start.reel && !o.resume) host.openReel(start.reel.shelf, start.reel.id);
  return { show, back: () => stepBack?.() ?? false, memo: () => { leave?.(); return { tab, search }; } };
}
