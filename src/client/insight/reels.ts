/**
 * Reels inside the insight section: "Save to reel" on a snap's page, and the routes `{ k: 'reels' }` and
 * `{ k: 'reel' }`, which show the device's shelf beside the league's (the screens are src/client/film/reels.ts).
 */
import type { ReelEntry } from '../../league/store/reels';
import { el } from '../ui';
import { reelOne, reelsList, type ReelsHost } from '../film/reels';
import { openSaveSheet } from '../film/save_sheet';
import { deviceShelf, SHELF_WORDS, type Shelf } from '../film/shelves';
import type { Nav } from './shell';

/** The league shelf's id in routes. */
export const LEAGUE_SHELF = 'league';

/** The device's shelf first, then this league's when the host keeps one. */
export function navShelves(nav: Nav): Shelf[] {
  const device = nav.ctx.deviceReels ? { ...deviceShelf(), reels: nav.ctx.deviceReels } : deviceShelf();
  return [device, ...(nav.ctx.reels ? [{ id: LEAGUE_SHELF, label: SHELF_WORDS.thisLeague, reels: nav.ctx.reels }] : [])];
}

/** "Save to reel" for one snap. */
export function saveToReel(nav: Nav, entry: () => ReelEntry): HTMLElement {
  return el('button', { className: 'ghost ins-reel-save', text: 'Save to reel', onClick: () => openSaveSheet(async () => navShelves(nav), entry) });
}

const host = (nav: Nav): ReelsHost => ({
  shelves: async () => navShelves(nav),
  openReel: (shelf, id) => nav.go({ k: 'reel', id, shelf }),
  back: () => nav.back(),
  ...(nav.ctx.look ? { look: nav.ctx.look } : {}),
  inLeague: (e) => (e.from.world === nav.src.id ? () => nav.go({ k: 'snap', season: e.from.season, row: e.from.row }) : null),
});

export const reelsPage = (nav: Nav): HTMLElement => reelsList(host(nav));
export const reelPage = (nav: Nav, id: number, shelf = LEAGUE_SHELF): HTMLElement => reelOne(host(nav), shelf, id);
