/**
 * Reels on screen (#241 item 6, first PR; the model is src/league/store/reels.ts, the store src/client/plays/reels.ts):
 * "Save to reel" on a snap's page (an existing reel or a new one), the Reels list (from the Film Room's top), and a
 * reel's page: its snaps in order, played one after another from their own rows (each entry replays by itself, so a
 * season whose rows were cleared still plays), moved up or down, taken out, the reel renamed or deleted. Export and
 * import of every reel as a file. DOM only. Names and captions go in as text.
 */
import { addEntry, entryExact, entryPlay, moveEntry, removeEntry, renameReel, type Reel, type ReelEntry } from '../../league/store/reels';
import { snapFilm } from '../../league/insight';
import { filmPlayer } from '../league/playview';
import { sheet, toast } from '../kit';
import { el } from '../ui';
import { head, later, link, section, type Nav } from './shell';

const snaps = (n: number): string => `${n} ${n === 1 ? 'snap' : 'snaps'}`;
const fail = (e: unknown): string => (e instanceof Error ? e.message : String(e));

function nameInput(label: string, value = ''): HTMLInputElement {
  const i = el('input', { className: 'ins-reel-name' });
  i.type = 'text'; i.maxLength = 60; i.value = value; i.placeholder = label;
  i.setAttribute('aria-label', label);
  return i;
}

/**
 * "Save to reel" for one snap (null when the host keeps no reels). `entry` makes the snap's entry when a reel is
 * picked (it packs the row then, not before).
 */
export function saveToReel(nav: Nav, entry: () => ReelEntry): HTMLElement | null {
  const shelf = nav.ctx.reels;
  if (!shelf) return null;
  const open = (): void => {
    const s = sheet('Save to reel');
    const put = async (r: Reel): Promise<void> => {
      const next = addEntry(r, entry());
      await shelf.save(next);
      s.close();
      toast(`Saved to ${next.name} (${snaps(next.entries.length)}).`);
    };
    const name = nameInput('Name of the new reel');
    const make = el('button', { className: 'ins-reel-make', text: 'Make and save' });
    make.addEventListener('click', () => {
      void shelf.create(name.value).then(put).catch((e: unknown) => toast(`Couldn't save it: ${fail(e)}`, 'bad'));
    });
    s.body.replaceChildren(
      later(async () => {
        const rs = await shelf.list();
        if (!rs.length) return el('p', { className: 'ins-note', text: 'No reels yet: make the first one below.' });
        return el('div', { className: 'ins-reel-pick' }, rs.map((r) => el('button', {
          className: 'ghost ins-reel-row', text: `${r.name} · ${snaps(r.entries.length)}`,
          onClick: () => { void put(r).catch((e: unknown) => toast(`Couldn't save it: ${fail(e)}`, 'bad')); },
        })));
      }, 'Reading your reels…'),
      el('p', { className: 'ins-note', text: 'New reel…' }),
      el('div', { className: 'ins-reel-new' }, [name, make]),
    );
  };
  return el('button', { className: 'ghost ins-reel-save', text: 'Save to reel', onClick: open });
}

/** The Reels list: every reel, a new one, every reel out to a file or in from one. */
export function reelsPage(nav: Nav): HTMLElement {
  const shelf = nav.ctx.reels;
  const body = el('div', {});
  const draw = (): void => {
    if (!shelf) { body.replaceChildren(el('p', { className: 'ins-note', text: 'Reels are kept with a league on this device.' })); return; }
    const name = nameInput('Name of the new reel');
    const make = el('button', { className: 'ins-reel-make', text: 'New reel', onClick: () => {
      void shelf.create(name.value).then((r) => nav.go({ k: 'reel', id: r.id }), (e: unknown) => toast(`Couldn't make the reel: ${fail(e)}`, 'bad'));
    } });
    const file = el('input', { className: 'ins-reel-file' });
    file.type = 'file'; file.accept = '.json,application/json';
    file.setAttribute('aria-label', 'Import a reels file');
    file.addEventListener('change', () => {
      const f = file.files?.[0];
      if (!f) return;
      void f.text().then((t) => shelf.importText(t)).then((r) => { toast(r.ok ? `${r.added.length === 1 ? '1 reel' : `${r.added.length} reels`} imported.` : r.error, r.ok ? 'plain' : 'bad'); draw(); }, (e: unknown) => toast(`Couldn't import it: ${fail(e)}`, 'bad'));
    });
    body.replaceChildren(
      later(async () => {
        const rs = await shelf.list();
        if (!rs.length) return el('p', { className: 'ins-note', text: 'No reels yet. On any snap, tap Save to reel.' });
        return el('div', { className: 'ins-reel-pick' }, rs.map((r) => el('button', { className: 'ghost ins-reel-row', text: `${r.name} · ${snaps(r.entries.length)}`, onClick: () => nav.go({ k: 'reel', id: r.id }) })));
      }, 'Reading your reels…'),
      section('New reel', [el('div', { className: 'ins-reel-new' }, [name, make])]),
      section('File', [
        el('div', { className: 'ins-reel-new' }, [el('button', { className: 'ghost', text: 'Export all', onClick: () => { void shelf.exportAll().then((n) => { if (!n) toast('No reels to export.', 'bad'); }); } }), file]),
      ], { note: 'Every reel, with its snaps, as one .reels.json file. Importing adds the file\'s reels beside yours.' }),
    );
  };
  draw();
  return el('div', { className: 'ins-page ins-reels' }, [head(nav.src.label, 'Reels', 'Snaps you saved, in the order you put them. Each one plays from its own copy, even after its season\'s rows are cleared.'), body]);
}

/** One reel: its snaps played in order, and its edits. */
export function reelPage(nav: Nav, id: number): HTMLElement {
  const shelf = nav.ctx.reels;
  const box = el('div', {});
  let at = 0;
  const draw = (r: Reel): void => {
    const screen = el('div', { className: 'ins-film' });
    const playFrom = (i: number): void => {
      at = i;
      const e = r.entries[i];
      if (!e) { screen.replaceChildren(el('p', { className: 'ins-note', text: r.entries.length ? 'The end of the reel.' : 'No snaps in this reel yet. On any snap, tap Save to reel.' })); return; }
      for (const [k, li] of list.querySelectorAll('.ins-reel-entry').entries()) li.classList.toggle('on', k === i);
      try {
        screen.replaceChildren(
          el('p', { className: 'ins-note ins-reel-now', text: `${i + 1} of ${r.entries.length} · ${e.label}` }),
          filmPlayer(snapFilm(entryPlay(e), 0), { onEnd: () => { if (screen.isConnected) playFrom(i + 1); } }),
          ...(entryExact(e) ? [] : [el('p', { className: 'ins-note ins-reel-now', text: 'This replay doesn\'t match the record of the snap (another engine version?).' })]),
        );
      } catch (x) { screen.replaceChildren(el('p', { className: 'ins-note ins-reel-now', text: `Snap ${i + 1} couldn't be replayed: ${fail(x)}` }), el('div', { className: 'ins-reel-now' }, [link('Next snap ›', () => playFrom(i + 1))])); }
    };
    const save = (next: Reel): void => { void shelf!.save(next).then(() => draw(next), (e: unknown) => toast(`Couldn't save it: ${fail(e)}`, 'bad')); };
    const btn = (text: string, label: string, on: () => void, off = false): HTMLButtonElement => {
      const b = el('button', { className: 'ghost ins-reel-btn', text, onClick: on });
      b.setAttribute('aria-label', label); b.disabled = off;
      return b;
    };
    const list = el('ol', { className: 'ins-reel-list' }, r.entries.map((e, i) => el('li', { className: 'ins-reel-entry' }, [
      el('button', { className: 'ins-link ins-reel-label', text: e.label || `Snap ${i + 1}`, onClick: () => playFrom(i) }),
      el('span', { className: 'ins-reel-tools' }, [
        btn('↑', `Move snap ${i + 1} up`, () => save(moveEntry(r, i, i - 1)), i === 0),
        btn('↓', `Move snap ${i + 1} down`, () => save(moveEntry(r, i, i + 1)), i === r.entries.length - 1),
        btn('✕', `Take snap ${i + 1} out`, () => save(removeEntry(r, i))),
        ...(e.from.world === nav.src.id ? [btn('›', `Snap ${i + 1} in the league`, () => nav.go({ k: 'snap', season: e.from.season, row: e.from.row }))] : []),
      ]),
    ])));
    const name = nameInput('Name of the reel', r.name);
    let sure = false;
    const del = el('button', { className: 'ghost ins-reel-del', text: 'Delete reel' });
    del.addEventListener('click', () => {
      if (!sure) { sure = true; del.textContent = 'Tap again to delete it'; return; }
      void shelf!.remove(r.id).then(() => { toast(`${r.name} deleted.`); nav.back(); });
    });
    box.replaceChildren(
      head(`Reel · ${snaps(r.entries.length)}`, r.name),
      screen,
      el('div', { className: 'ins-reel-new' }, [el('button', { text: 'Play from the start', onClick: () => playFrom(0) })]),
      section('Snaps', [list]),
      section('This reel', [el('div', { className: 'ins-reel-new' }, [name, el('button', { className: 'ghost', text: 'Rename', onClick: () => save(renameReel(r, name.value)) })]), del]),
    );
    playFrom(Math.min(at, Math.max(0, r.entries.length - 1)));
  };
  if (!shelf) return el('div', { className: 'ins-page' }, [el('p', { className: 'ins-note', text: 'Reels are kept with a league on this device.' })]);
  const note = (text: string): HTMLElement => el('p', { className: 'ins-note', text });
  box.replaceChildren(note('Reading the reel…'));
  void shelf.get(id).then((r) => (r ? draw(r) : box.replaceChildren(note('This reel isn\'t on this device any more.'))), (e: unknown) => box.replaceChildren(note(`Couldn't read it: ${fail(e)}`)));
  return el('div', { className: 'ins-page ins-reel' }, [box]);
}
