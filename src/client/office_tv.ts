/**
 * The TV in the title screen's office (J, 2026-12-25: "once you add 5 reels, a tv appears hanging on the right side
 * window looping your reels (from all leagues etc)"). It counts the reels on every shelf of this device; at
 * `OFFICE_TV.minReels` it hangs a screen on the right wall and plays every saved snap in turn, round and round, on
 * the 3D field (the replay's `embed`). The field's code loads only then. Pure parts first; the DOM is `officeTv`.
 */
import type { FieldLookId } from '../game/field_look';
import type { ReelEntry } from '../league/store/reels';
import { el } from './ui';

export const OFFICE_TV = {
  /** Reels (on all shelves together) before the TV hangs. */
  minReels: 5,
  /** Wait this long after the title screen shows before looking for reels (ms): the menu comes first. */
  startMs: 700,
  /** Black between two snaps (ms). */
  gapMs: 350,
  /** How often the TV checks it is still on the page (ms); off the page it stops and lets the field go. */
  watchMs: 400,
  /** A snap that hasn't finished after this long is cut (ms). */
  maxSnapMs: 45_000,
  /** After this many snaps in a row that wouldn't replay, the TV goes dark. */
  maxFails: 6,
  /** The field look on the screen: a TV shows a broadcast (green grass, team colours), whatever look the player plays in. */
  look: 'broadcast' as FieldLookId,
};

export interface TvReel { entries: readonly ReelEntry[] }

/** Does the TV hang? */
export const tvOn = (reels: readonly TvReel[], cfg = OFFICE_TV): boolean => reels.length >= cfg.minReels;

/** What the TV plays, in order: every reel's snaps, reel by reel as the shelves list them. */
export const tvPlaylist = (reels: readonly TvReel[]): ReelEntry[] => reels.flatMap((r) => [...r.entries]);

/** The snap after `i`, back to the first after the last; -1 when there is nothing to play. */
export const tvNext = (i: number, n: number): number => (n <= 0 ? -1 : (i + 1) % n);

const still = (): boolean => { try { return !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };

/**
 * The TV's place in the backdrop: empty (and invisible) until there are enough reels. `reels` defaults to every
 * shelf on this device.
 */
export function officeTv(reels?: () => Promise<TvReel[]>): HTMLElement {
  const screen = el('div', { className: 'office-tv-screen' });
  const tv = el('div', { className: 'office-tv' }, [el('div', { className: 'office-tv-arm' }), el('div', { className: 'office-tv-set' }, [screen])]);
  tv.hidden = true;
  const load = reels ?? (async (): Promise<TvReel[]> => {
    const { allShelves, listReels } = await import('./film/shelves');
    return (await listReels(await allShelves())).map((l) => l.reel);
  });
  window.setTimeout(() => {
    if (!tv.isConnected) return;
    void load().then((rs) => {
      const list = tvPlaylist(rs);
      if (!tv.isConnected || !tvOn(rs) || !list.length) return;
      tv.hidden = false;
      if (still()) { tv.classList.add('still'); return; }
      return play(tv, screen, list);
    }).catch((e: unknown) => console.warn('the office TV stayed off', e));
  }, OFFICE_TV.startMs);
  return tv;
}

async function play(tv: HTMLElement, screen: HTMLElement, list: readonly ReelEntry[]): Promise<void> {
  const [{ openReplay3d }, { replayReel, DEFAULT_REPLAY_3D }, { entryLook }, { entryPlay }, { COL }, { playTestTeams }] = await Promise.all([
    import('./game/replay3d'), import('../game/replay_reel'), import('./film/reels'), import('../league/store/reels'), import('../league/playlog'), import('../league/lab/playtest'),
  ]);
  const [red, blue] = playTestTeams();
  let close: (() => void) | null = null, at = -1, fails = 0, cut = 0, off = false;
  const stop = (): void => { off = true; window.clearInterval(watch); window.clearTimeout(cut); close?.(); close = null; };
  // Left the title screen: stop, and let the field's memory go.
  const watch = window.setInterval(() => { if (!tv.isConnected) stop(); }, OFFICE_TV.watchMs);
  const next = (): void => {
    if (off) return;
    window.clearTimeout(cut);
    close?.(); close = null;
    if (!tv.isConnected) return stop();
    at = tvNext(at, list.length);
    const e = list[at]!;
    try {
      const wh = entryPlay(e), g = wh.games[wh.plays[0]![COL.game]!]!, who = entryLook(e);
      const home = who.team(g.home) ?? red, away0 = who.team(g.away) ?? blue, away = away0.id === home.id ? blue : away0;
      close = openReplay3d(replayReel(wh, 0, (id) => who.person(id)), {
        home, away, config: { ...DEFAULT_REPLAY_3D, speed: 1 },
        embed: { host: screen, end: () => window.setTimeout(next, OFFICE_TV.gapMs), look: OFFICE_TV.look },
      });
      fails = 0;
      cut = window.setTimeout(next, OFFICE_TV.maxSnapMs);
    } catch (err) {
      // Saved on another engine version: it won't replay here. On to the next.
      if (++fails >= Math.min(OFFICE_TV.maxFails, list.length)) { console.warn('the office TV has nothing it can replay', err); tv.hidden = true; return stop(); }
      window.setTimeout(next, 0);
    }
  };
  next();
}
