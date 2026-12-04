/**
 * "Surprise me" on the League Story page: a tap reads the league's newest player seasons, picks one counted fact
 * (src/league/insight/surprise.ts, pure and seeded by the league and a tap counter), shows it in one line, then opens
 * its page. DOM only.
 */
import { pickSurprise, SURPRISE_CONFIG, surpriseCandidates, type Surprise, type SurpriseTarget } from '../../league/insight';
import { button } from '../ds/components';
import { el } from '../ui';
import { playerRowsFor } from './people';
import type { Nav, Route } from './shell';

export const SURPRISE_UI = {
  /** How long the teaser shows before its page opens (ms). */
  teaserMs: 1400,
};

/** Taps so far per league (this visit): the counter the pick is seeded with. */
const taps = new Map<string, number>();

/** A surprise's page as an insight route. */
export const routeOfSurprise = (t: SurpriseTarget): Route => t;

/** The button and its teaser line, for the Story page's head. */
export function surpriseBox(nav: Nav): HTMLElement {
  const line = el('p', { className: 'ins-surprise-line', text: '' });
  line.setAttribute('aria-live', 'polite');
  let busy = false;
  const b = button('Surprise me', () => {
    if (busy) return;
    busy = true;
    b.disabled = true;
    line.textContent = 'Looking through the record…';
    void (async (): Promise<Surprise | null> => {
      // Every season's lines while the league is young enough to read them all (career leaders need them), else the newest.
      const all = nav.src.seasons(), seasons = all.length <= SURPRISE_CONFIG.allPlayerSeasons ? all : all.slice(-SURPRISE_CONFIG.playerSeasons);
      const players = await playerRowsFor(nav, seasons).catch(() => []);
      const n = taps.get(nav.src.id) ?? 0;
      taps.set(nav.src.id, n + 1);
      return pickSurprise(surpriseCandidates(nav.src, players), nav.src.id, n);
    })().then((s) => {
      if (!s) { line.textContent = 'Nothing stands out yet. Sim a few more seasons.'; busy = false; b.disabled = false; return; }
      line.textContent = s.teaser;
      line.classList.add('on');
      setTimeout(() => { if (line.isConnected) nav.go(routeOfSurprise(s.target)); }, SURPRISE_UI.teaserMs);
    }, (e: unknown) => { line.textContent = `Couldn't read the record: ${e instanceof Error ? e.message : String(e)}`; busy = false; b.disabled = false; });
  }, 'secondary', 'ins-surprise-btn');
  return el('div', { className: 'ins-surprise' }, [b, line]);
}
