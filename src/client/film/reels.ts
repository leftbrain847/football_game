/**
 * The reel screens, on their own (no league needed): the list of every reel on every shelf, labelled with where it is
 * from, and one reel: its snaps played in order from their own rows, watched in 3D, reordered, taken out, renamed,
 * deleted. Export and import as a `.reels.json` file. DOM only. Names and captions go in as text.
 */
import {
  entryExact, entryPlay, moveEntry, removeEntry, renameReel, reelsExport, REELS_FORMAT, type Reel, type ReelEntry,
} from '../../league/store/reels';
import { snapFilm } from '../../league/insight';
import { COL } from '../../league/playlog';
import { watch3dButton, type Watch3dLook } from '../game/watch3d';
import { filmPlayer } from '../league/playview';
import { download } from '../plays/seasons';
import { toast } from '../kit';
import { el } from '../ui';
import { fail, nameInput, snapsWord } from './save_sheet';
import { VIDEO_WORDS } from './video';
import { listReels, type Shelf } from './shelves';
import { FILM_WORDS } from './words';
import '../insight/insight.css';
import './film.css';

export interface ReelsHost {
  /** The shelves to list; the first is the device's (new and imported reels go there). */
  shelves(): Promise<Shelf[]>;
  openReel(shelf: string, id: number): void;
  back(): void;
  /** Teams and players of the open league (for entries saved without their own looks). */
  look?: Watch3dLook;
  /** Open an entry's snap in the open league, or null when it is from somewhere else. */
  inLeague?(e: ReelEntry): (() => void) | null;
}

/** Who plays in an entry's Watch in 3D: its own saved looks, else what the host knows. */
export function entryLook(e: ReelEntry, host?: Watch3dLook): Watch3dLook {
  const wh = entryPlay(e), g = wh.games[wh.plays[0]![COL.game]!]!;
  return {
    team: (id) => (e.looks && id === g.home ? e.looks.home : e.looks && id === g.away ? e.looks.away : host?.team(id)),
    person: (id) => host?.person(id),
  };
}

/** The whole reel into one video, in its order (loaded on the tap, with the 3D field). */
function saveReelVideo(r: Reel, look?: Watch3dLook): void {
  void Promise.all([import('./export'), import('../../game/replay_reel'), import('../../league/lab/playtest')]).then(([{ openVideoExport }, { replayReel }, { playTestTeams }]) => {
    const [red, blue] = playTestTeams();
    openVideoExport(r.entries.map((e) => {
      const who = entryLook(e, look), wh = entryPlay(e), g = wh.games[wh.plays[0]![COL.game]!]!;
      const home = who.team(g.home) ?? red, away = who.team(g.away) ?? blue;
      return { reel: () => replayReel(wh, 0, (id) => who.person(id)), home, away: away.id === home.id ? blue : away, caption: e.label };
    }), r.name);
  }).catch((e: unknown) => toast(`Couldn't save a video: ${fail(e)}`, 'bad'));
}

const note = (text: string, cls = ''): HTMLElement => el('p', { className: `ins-note ${cls}`.trim(), text });
const head = (kicker: string, title: string, sub?: string): HTMLElement => el('header', { className: 'ins-head' }, [
  el('span', { className: 'ins-kicker', text: kicker }), el('h1', { className: 'ins-title', text: title }), ...(sub ? [el('p', { className: 'ins-lede', text: sub })] : []),
]);
const block = (title: string, kids: Node[]): HTMLElement => el('section', { className: 'ins-sec' }, [el('div', { className: 'ins-sec-head' }, [el('h2', { text: title })]), ...kids]);

export function reelsList(h: ReelsHost): HTMLElement {
  const body = el('div', {});
  const draw = (): void => {
    const list = el('div', { className: 'ins-reel-pick' }, [note('Reading your reels…')]);
    void h.shelves().then(listReels).then((rs) => {
      list.replaceChildren(...(rs.length ? rs.map(({ shelf, reel }) => el('button', { className: 'ghost ins-reel-row film-row', onClick: () => h.openReel(shelf.id, reel.id) }, [
        el('b', { text: reel.name }), el('span', { text: `${snapsWord(reel.entries.length)} · ${shelf.label}` }),
      ])) : [note(FILM_WORDS.empty, 'film-empty')]));
    }, (e: unknown) => list.replaceChildren(note(`Couldn't read your reels: ${fail(e)}`)));

    const name = nameInput('Name of the new reel');
    const make = el('button', { className: 'ins-reel-make', text: 'New reel', onClick: () => {
      void h.shelves().then(async (ss) => h.openReel(ss[0]!.id, (await ss[0]!.reels.create(name.value)).id)).catch((e: unknown) => toast(`Couldn't make the reel: ${fail(e)}`, 'bad'));
    } });
    const file = el('input', { className: 'ins-reel-file' });
    file.type = 'file'; file.accept = '.json,application/json';
    file.setAttribute('aria-label', 'Import a reels file');
    file.addEventListener('change', () => {
      const f = file.files?.[0];
      if (!f) return;
      void Promise.all([f.text(), h.shelves()]).then(([t, ss]) => ss[0]!.reels.importText(t)).then((r) => {
        toast(r.ok ? `${r.added.length === 1 ? '1 reel' : `${r.added.length} reels`} imported.` : r.error, r.ok ? 'plain' : 'bad');
        draw();
      }, (e: unknown) => toast(`Couldn't import it: ${fail(e)}`, 'bad'));
    });
    const out = el('button', { className: 'ghost', text: 'Export all', onClick: () => {
      void h.shelves().then(listReels).then((rs) => {
        if (!rs.length) return toast('No reels to export.', 'bad');
        download(`film${REELS_FORMAT.extension}`, JSON.stringify(reelsExport(rs.map((x) => x.reel))), REELS_FORMAT.mime);
      }).catch((e: unknown) => toast(`Couldn't export: ${fail(e)}`, 'bad'));
    } });
    body.replaceChildren(
      list,
      block('New reel', [el('div', { className: 'ins-reel-new' }, [name, make])]),
      block('File', [note('Every reel, with its snaps, as one .reels.json file. Importing adds the file\'s reels to this device.'), el('div', { className: 'ins-reel-new' }, [out, file])]),
    );
  };
  draw();
  return el('div', { className: 'ins-page ins-reels' }, [head('Film', FILM_WORDS.reelsTitle, FILM_WORDS.reelsLede), body]);
}

export function reelOne(h: ReelsHost, shelfId: string, id: number): HTMLElement {
  const box = el('div', {}, [note('Reading the reel…')]);
  let at = 0;
  const draw = (shelf: Shelf, r: Reel): void => {
    const screen = el('div', { className: 'ins-film' });
    const playFrom = (i: number): void => {
      at = i;
      const e = r.entries[i];
      if (!e) { screen.replaceChildren(note(r.entries.length ? 'The end of the reel.' : FILM_WORDS.emptyReel)); return; }
      for (const [k, li] of list.querySelectorAll('.ins-reel-entry').entries()) li.classList.toggle('on', k === i);
      try {
        const wh = entryPlay(e);
        screen.replaceChildren(
          note(`${i + 1} of ${r.entries.length} · ${e.label}`, 'ins-reel-now'),
          filmPlayer(snapFilm(wh, 0), { onEnd: () => { if (screen.isConnected && !document.querySelector('.r3d')) playFrom(i + 1); } }),
          el('div', { className: 'ins-reel-now film-actions' }, [watch3dButton(wh, 0, entryLook(e, h.look), e.label)]),
          ...(entryExact(e) ? [] : [note('This replay doesn\'t match the record of the snap (another engine version?).', 'ins-reel-now')]),
        );
      } catch (x) {
        screen.replaceChildren(note(`Snap ${i + 1} couldn't be replayed: ${fail(x)}`, 'ins-reel-now'), el('div', { className: 'ins-reel-now' }, [el('button', { className: 'ins-link', text: 'Next snap ›', onClick: () => playFrom(i + 1) })]));
      }
    };
    const save = (next: Reel): void => { void shelf.reels.save(next).then(() => draw(shelf, next), (e: unknown) => toast(`Couldn't save it: ${fail(e)}`, 'bad')); };
    const btn = (text: string, label: string, on: () => void, off = false): HTMLButtonElement => {
      const b = el('button', { className: 'ghost ins-reel-btn', text, onClick: on });
      b.setAttribute('aria-label', label); b.disabled = off;
      return b;
    };
    const list = el('ol', { className: 'ins-reel-list' }, r.entries.map((e, i) => {
      const there = h.inLeague?.(e) ?? null;
      return el('li', { className: 'ins-reel-entry' }, [
        el('button', { className: 'ins-link ins-reel-label', text: e.label || `Snap ${i + 1}`, onClick: () => playFrom(i) }),
        el('span', { className: 'ins-reel-tools' }, [
          btn('↑', `Move snap ${i + 1} up`, () => save(moveEntry(r, i, i - 1)), i === 0),
          btn('↓', `Move snap ${i + 1} down`, () => save(moveEntry(r, i, i + 1)), i === r.entries.length - 1),
          btn('✕', `Take snap ${i + 1} out`, () => save(removeEntry(r, i))),
          ...(there ? [btn('›', `Snap ${i + 1} in the league`, there)] : []),
        ]),
      ]);
    }));
    const name = nameInput('Name of the reel', r.name);
    let sure = false;
    const del = el('button', { className: 'ghost ins-reel-del', text: 'Delete reel' });
    del.addEventListener('click', () => {
      if (!sure) { sure = true; del.textContent = 'Tap again to delete it'; return; }
      void shelf.reels.remove(r.id).then(() => { toast(`${r.name} deleted.`); h.back(); }, (e: unknown) => toast(`Couldn't delete it: ${fail(e)}`, 'bad'));
    });
    box.replaceChildren(
      head(`Reel · ${snapsWord(r.entries.length)} · ${shelf.label}`, r.name),
      screen,
      el('div', { className: 'ins-reel-new' }, [el('button', { text: 'Play from the start', onClick: () => playFrom(0) })]),
      block('Snaps', [list]),
      ...(r.entries.length ? [el('div', { className: 'ins-reel-new film-actions' }, [el('button', { className: 'ghost', text: VIDEO_WORDS.reelButton, onClick: () => saveReelVideo(r, h.look) })])] : []),
      block('This reel', [el('div', { className: 'ins-reel-new' }, [name, el('button', { className: 'ghost', text: 'Rename', onClick: () => save(renameReel(r, name.value)) })]), del]),
    );
    playFrom(Math.min(at, Math.max(0, r.entries.length - 1)));
  };
  const gone = (): void => box.replaceChildren(note('This reel isn\'t on this device any more.'));
  void h.shelves().then(async (ss) => {
    const shelf = ss.find((s) => s.id === shelfId), r = shelf ? await shelf.reels.get(id) : null;
    if (shelf && r) draw(shelf, r); else gone();
  }).catch((e: unknown) => box.replaceChildren(note(`Couldn't read it: ${fail(e)}`)));
  return el('div', { className: 'ins-page ins-reel' }, [box]);
}
