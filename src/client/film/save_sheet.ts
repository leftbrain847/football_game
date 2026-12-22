/**
 * "Save to reel": pick a reel on any shelf, or name a new one (on the first shelf, the device's). DOM only, and light:
 * the game screen loads it on a tap, so nothing here may import the franchise or insight code.
 */
import { addEntry, type Reel, type ReelEntry } from '../../league/store/reels';
import { sheet, toast } from '../kit';
import { el } from '../ui';
import { listReels, type Shelf } from './shelves';
import './film.css';

export const snapsWord = (n: number): string => `${n} ${n === 1 ? 'snap' : 'snaps'}`;
export const fail = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export function nameInput(label: string, value = ''): HTMLInputElement {
  const i = el('input', { className: 'ins-reel-name' });
  i.type = 'text'; i.maxLength = 60; i.value = value; i.placeholder = label;
  i.setAttribute('aria-label', label);
  return i;
}

/** The sheet. `entry` makes the snap's entry when a reel is picked (it packs the row then, not before). */
export function openSaveSheet(shelves: () => Promise<Shelf[]>, entry: () => ReelEntry, onClose?: () => void): () => void {
  const s = sheet('Save to reel', onClose);
  const oops = (e: unknown): void => toast(`Couldn't save it: ${fail(e)}`, 'bad');
  const put = async (shelf: Shelf, r: Reel): Promise<void> => {
    const next = addEntry(r, entry());
    await shelf.reels.save(next);
    s.close();
    toast(`Saved to ${next.name} (${snapsWord(next.entries.length)}).`);
  };
  const list = el('div', { className: 'ins-reel-pick' }, [el('p', { className: 'ins-note', text: 'Reading your reels…' })]);
  const name = nameInput('Name of the new reel');
  const make = el('button', { className: 'ins-reel-make', text: 'Make and save', onClick: () => {
    void shelves().then(async (ss) => { const to = ss[0]!; await put(to, await to.reels.create(name.value)); }).catch(oops);
  } });
  s.body.replaceChildren(list, el('p', { className: 'ins-note', text: 'New reel…' }), el('div', { className: 'ins-reel-new' }, [name, make]));
  void shelves().then(listReels).then((rs) => {
    list.replaceChildren(...(rs.length ? rs.map(({ shelf, reel }) => el('button', {
      className: 'ghost ins-reel-row', text: `${reel.name} · ${snapsWord(reel.entries.length)} · ${shelf.label}`,
      onClick: () => { void put(shelf, reel).catch(oops); },
    })) : [el('p', { className: 'ins-note', text: 'No reels yet: make the first one below.' })]));
  }, (e: unknown) => list.replaceChildren(el('p', { className: 'ins-note', text: `Couldn't read your reels: ${fail(e)}` })));
  return s.close;
}
