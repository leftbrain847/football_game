/** Where Film opens for a deep link (an insight route): the tab, and the page on it. Pure. */
import type { Route } from '../insight/shell';
import { DEVICE_WORLD } from './shelves';

export type FilmTab = 'best' | 'search' | 'reels';

export interface Opening {
  tab: FilmTab;
  /** The search page to open (a route of the search or one it opens). */
  page?: Route;
  /** The reel to open. */
  reel?: { shelf: string; id: number };
}

/** Outside a franchise there are only reels. `world`: the open league's, for its own shelf's id. */
export function openingOf(o: { franchise: boolean; at?: Route; tab?: FilmTab; world?: string }): Opening {
  const at = o.at;
  if (at?.k === 'reel') {
    // Routes name the shelves 'device' and 'league' (absent: the league's); here a league's shelf is its world.
    const shelf = at.shelf === DEVICE_WORLD ? DEVICE_WORLD : (at.shelf && at.shelf !== 'league' ? at.shelf : o.world ?? DEVICE_WORLD);
    return { tab: 'reels', reel: { shelf, id: at.id } };
  }
  if (!o.franchise || at?.k === 'reels') return { tab: 'reels' };
  if (at) return { tab: 'search', page: at };
  return { tab: o.tab ?? 'best' };
}
