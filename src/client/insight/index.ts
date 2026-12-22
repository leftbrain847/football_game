/**
 * The League insight section: what became of football, summed from seasons to decades, with every fact one tap from
 * its evidence. `mountLeague` opens it at the front page (Story; Trends and Explore beside it), `mountExplore` at
 * Explore. The host passes an `InsightSource` (src/league/insight/source.ts): the league on this device through the
 * plays store (`storeSource`), a fixture, any sim league.
 */
import { el } from '../ui';
import { callPage, comparePage, decadePage, eraPage, familyPageView, rulePageView, seasonPage, snapPage, teamPageView } from './drill';
import { explore } from './explore';
import { filmRoom } from './filmroom';
import { peopleTab, playPage, playerPage } from './people';
import { mountSection, type InsightCtx, type Nav, type NavMemo, type Route } from './shell';
import { reelPage, reelsPage } from './reels';
import { story } from './story';
import { trends } from './trends';
import { whatIfPage } from './whatif';

export type { InsightCtx, Nav, NavMemo, Route } from './shell';
export { leagueSource, storeSource } from './store_source';
export { originalSource } from './original';

const TOP: { k: 'story' | 'trends' | 'people' | 'explore' | 'film'; label: string }[] = [
  { k: 'story', label: 'Story' },
  { k: 'trends', label: 'Trends' },
  { k: 'people', label: 'People' },
  { k: 'explore', label: 'Explore' },
  { k: 'film', label: 'Film' },
];

/** The page for a route (Roster reuses it for its own People pages). */
export function drawPage(nav: Nav, r: Route): HTMLElement {
  switch (r.k) {
    case 'story': case 'trends': case 'people': case 'explore': case 'film': {
      const top = el('div', { className: 'ins-top' }, TOP.map((t) => {
        const b = el('button', { className: `ins-top-tab${t.k === r.k ? ' on' : ''}`, text: t.label, onClick: () => { if (t.k !== r.k) nav.swap({ k: t.k }); } });
        b.setAttribute('aria-pressed', String(t.k === r.k));
        return b;
      }));
      const body = r.k === 'story' ? story(nav) : r.k === 'trends' ? trends(nav, r.view) : r.k === 'people' ? peopleTab(nav, r) : r.k === 'film' ? filmRoom(nav, r.filter) : explore(nav);
      return el('div', {}, nav.ctx.noTabs ? [body] : [top, body]);
    }
    case 'era': return eraPage(nav, r);
    case 'decade': return decadePage(nav, r);
    case 'season': return seasonPage(nav, r);
    case 'family': return familyPageView(nav, r);
    case 'call': return callPage(nav, r);
    case 'team': return teamPageView(nav, r);
    case 'rule': return rulePageView(nav, r);
    case 'snap': return snapPage(nav, r);
    case 'compare': return comparePage(nav, r);
    case 'player': return playerPage(nav, r);
    case 'play': return playPage(nav, r);
    case 'whatif': return whatIfPage(nav);
    case 'reels': return reelsPage(nav);
    case 'reel': return reelPage(nav, r.id, r.shelf);
  }
}

/** The section at its front page in `root`, or back where it was left (`at`, from `nav.memo()`). */
export const mountLeague = (root: HTMLElement, ctx: InsightCtx, at?: NavMemo | null): Nav => mountSection(root, ctx, at ?? { k: 'story' }, drawPage);
/** The section at Explore, in `root`, or back where it was left (`at`, from `nav.memo()`). */
export const mountExplore = (root: HTMLElement, ctx: InsightCtx, at?: NavMemo | null): Nav => mountSection(root, ctx, at ?? { k: 'explore' }, drawPage);
/** The section at one of its top pages (the host's own tab row picks which), or back where it was left. */
export const mountTop = (root: HTMLElement, page: 'story' | 'trends' | 'people' | 'explore' | 'film', ctx: InsightCtx, at?: NavMemo | null): Nav => mountSection(root, ctx, at ?? { k: page }, drawPage);
/** The search alone (no section tabs): Watch and Count, and the pages they open. */
function drawSearch(nav: Nav, r: Route): HTMLElement {
  return r.k === 'film' ? filmRoom(nav, r.filter) : r.k === 'explore' ? explore(nav) : drawPage(nav, r);
}
/** One snap search with Count | Watch in `host`, at a page or back where it was left. */
export const mountFilmSearch = (host: HTMLElement, ctx: InsightCtx, at?: Route | NavMemo | null): Nav => mountSection(host, ctx, at ?? { k: 'film' }, drawSearch);
/** The section at any page (a deep link). */
export const mountAt = (root: HTMLElement, ctx: InsightCtx, at: Route): Nav => mountSection(root, ctx, at, drawPage);
