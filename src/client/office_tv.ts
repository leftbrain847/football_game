/**
 * The TV in the title screen's office (J, 2026-12-25: "once you add 5 reels, a tv appears hanging on the right side
 * window looping your reels (from all leagues etc)"). It counts the reels on every shelf of this device; at
 * `OFFICE_TV.minReels` it hangs a screen on the right wall and plays every saved snap in turn, round and round, on
 * the 3D field (the replay's `embed`). The field's code loads only then. The television is the live office's own
 * (office_live.ts; J, 2026-12-29), or the drawn office's when the 3D did not come up. Pure parts first, then the DOM.
 */
import type { FieldLookId } from '../game/field_look';
import type { ReelEntry } from '../league/store/reels';
import type { OfficeLive } from './office_live';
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
  /**
   * The live office's television. The field is drawn small and out of sight, and the middle of it copied to the set:
   * `zoom` times closer, about the point (`cx`, `cy`) of the picture. `fps`: the set takes 30 pictures a second, so the
   * field draws no more than that. `maxPixelRatio`: the field's sharpness (lower is lighter).
   */
  live: { zoom: 1.55, cx: 0.5, cy: 0.58, fps: 30, maxPixelRatio: 2 },
};

export interface TvReel { entries: readonly ReelEntry[] }

/** Does the TV hang? */
export const tvOn = (reels: readonly TvReel[], cfg = OFFICE_TV): boolean => reels.length >= cfg.minReels;

/** What the TV plays, in order: every reel's snaps, reel by reel as the shelves list them. */
export const tvPlaylist = (reels: readonly TvReel[]): ReelEntry[] => reels.flatMap((r) => [...r.entries]);

/** The snap after `i`, back to the first after the last; -1 when there is nothing to play. */
export const tvNext = (i: number, n: number): number => (n <= 0 ? -1 : (i + 1) % n);

/** The part of a `w` x `h` field picture the live television shows. */
export function tvCrop(w: number, h: number, c = OFFICE_TV.live): { x: number; y: number; w: number; h: number } {
  const cw = w / c.zoom, ch = h / c.zoom;
  return { x: (w - cw) * c.cx, y: (h - ch) * c.cy, w: cw, h: ch };
}

/** A set to play on: the live office's or the drawn one's. */
export interface TvSet {
  /** Where the field is drawn. */
  host: HTMLElement;
  on(): boolean;
  /** Between two snaps. */
  blank(): void;
  /** Nothing will play: the set goes dark. */
  dark(): void;
  /** One still field (less motion). */
  still(): void;
  /** Takes each drawn frame of the field, when the field itself is out of sight. */
  frame?: (field: HTMLCanvasElement) => void;
}

/** The live office's television: the field plays in `feed`, out of sight, and each frame is copied to the set. */
export function liveSet(live: OfficeLive, feed: HTMLElement): TvSet {
  const canvas = live.hangTv(), pen = canvas.getContext('2d');
  let on = true;
  live.onEnd(() => { on = false; });
  const blank = (): void => {
    if (!pen) return;
    pen.fillStyle = '#000';
    pen.fillRect(0, 0, canvas.width, canvas.height);
    live.tvFrame(true);
  };
  blank();
  return {
    host: feed, blank, on: () => on && feed.isConnected, dark: () => live.tvDark(), still: () => live.tvStill(),
    frame: (field) => {
      if (!pen || !field.width || !field.height) return;
      const c = tvCrop(field.width, field.height);
      pen.drawImage(field, c.x, c.y, c.w, c.h, 0, 0, canvas.width, canvas.height);
      live.tvFrame();
    },
  };
}

/** The drawn office's television (office.css places it): empty and invisible until it is asked for. */
export function drawnTv(): { tv: HTMLElement; set: () => TvSet } {
  const screen = el('div', { className: 'office-tv-screen' });
  const tv = el('div', { className: 'office-tv' }, [el('div', { className: 'office-tv-arm' }), el('div', { className: 'office-tv-set' }, [screen])]);
  tv.hidden = true;
  return {
    tv,
    set: () => {
      tv.hidden = false;
      return { host: screen, on: () => tv.isConnected, blank: () => {}, dark: () => { tv.hidden = true; }, still: () => { tv.classList.add('still'); } };
    },
  };
}

/** Every reel on this device, from every shelf. */
export async function deviceReels(): Promise<TvReel[]> {
  const { allShelves, listReels } = await import('./film/shelves');
  return (await listReels(await allShelves())).map((l) => l.reel);
}

export interface OfficeTvOptions {
  /** The live office once it is up; null when the drawn one is staying. */
  live: Promise<OfficeLive | null>;
  /** The box the field plays in out of sight, behind the live office. */
  feed: HTMLElement;
  drawn: () => TvSet;
  reels: () => Promise<TvReel[]>;
  still?: boolean;
  /** Plays the list on a set until it is told to stop (the tests put a stand-in here). */
  play?: (set: TvSet, list: readonly ReelEntry[]) => Promise<() => void>;
}

/** Hang the television if there are enough reels, on whichever office is up, and move it if the live one gives out. */
export async function runOfficeTv(o: OfficeTvOptions): Promise<void> {
  const rs = await o.reels(), list = tvPlaylist(rs);
  if (!o.feed.isConnected || !tvOn(rs) || !list.length) return;
  const show = async (set: TvSet, live: OfficeLive | null): Promise<void> => {
    if (o.still) return set.still();
    let stop: (() => void) | null = null, ended = false;
    live?.onEnd(() => { ended = true; stop?.(); });
    stop = await (o.play ?? play)(set, list);
    if (ended) stop();
  };
  const live = await o.live;
  if (!o.feed.isConnected) return;
  if (live) {
    live.onEnd((lost) => { if (lost && o.feed.isConnected) void show(o.drawn(), null).catch(off); });
    await show(liveSet(live, o.feed), live);
  } else await show(o.drawn(), null);
}
const off = (e: unknown): void => console.warn('the office TV stayed off', e);

/** Play `list` round and round on `set`; answers how to stop it. */
async function play(set: TvSet, list: readonly ReelEntry[]): Promise<() => void> {
  const [{ openReplay3d }, { replayReel, DEFAULT_REPLAY_3D }, { entryLook }, { entryPlay }, { COL }, { playTestTeams }] = await Promise.all([
    import('./game/replay3d'), import('../game/replay_reel'), import('./film/reels'), import('../league/store/reels'), import('../league/playlog'), import('../league/lab/playtest'),
  ]);
  const [red, blue] = playTestTeams();
  let close: (() => void) | null = null, at = -1, fails = 0, cut = 0, off = false;
  const stop = (): void => { off = true; window.clearInterval(watch); window.clearTimeout(cut); document.removeEventListener('visibilitychange', next); close?.(); close = null; };
  // Left the title screen: stop, and let the field's memory go.
  const watch = window.setInterval(() => { if (!set.on()) stop(); }, OFFICE_TV.watchMs);
  // The snap has played: black, then the next.
  const over = (): void => {
    window.clearTimeout(cut);
    close?.(); close = null;
    set.blank();
    cut = window.setTimeout(next, OFFICE_TV.gapMs);
  };
  const next = (): void => {
    if (off) return;
    document.removeEventListener('visibilitychange', next);
    window.clearTimeout(cut);
    close?.(); close = null;
    if (!set.on()) return stop();
    set.blank();
    // Nobody is looking: the next snap waits for the page to show again.
    if (document.hidden) return document.addEventListener('visibilitychange', next);
    at = tvNext(at, list.length);
    const e = list[at]!;
    try {
      const wh = entryPlay(e), g = wh.games[wh.plays[0]![COL.game]!]!, who = entryLook(e);
      const home = who.team(g.home) ?? red, away0 = who.team(g.away) ?? blue, away = away0.id === home.id ? blue : away0;
      close = openReplay3d(replayReel(wh, 0, (id) => who.person(id)), {
        home, away, config: { ...DEFAULT_REPLAY_3D, speed: 1 },
        embed: {
          host: set.host, end: over, look: OFFICE_TV.look,
          ...(set.frame ? { frame: set.frame, fps: OFFICE_TV.live.fps, maxPixelRatio: OFFICE_TV.live.maxPixelRatio } : {}),
        },
      });
      fails = 0;
      cut = window.setTimeout(next, OFFICE_TV.maxSnapMs);
    } catch (err) {
      // Saved on another engine version: it won't replay here. On to the next.
      if (++fails >= Math.min(OFFICE_TV.maxFails, list.length)) { console.warn('the office TV has nothing it can replay', err); set.dark(); return stop(); }
      cut = window.setTimeout(next, 0);
    }
  };
  next();
  return stop;
}
