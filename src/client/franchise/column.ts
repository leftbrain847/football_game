/**
 * The writer on the Team page (J, 2026-12-29; docs/away/queue.md, lane WP): this week's column, signed, and, a tap on a
 * man's name away, his own story so far in the lines printed about him, year by year. It draws what the desk hands it
 * (./column_text.ts), and of its own only the questions his story asked and how they came out.
 */
import { fullName, type FranchiseState, type PlayerId } from '../../franchise';
import { unbroken } from '../../league/writer/book';
import type { Item } from '../../league/writer/types';
import { facePortrait } from '../faces';
import { appBar, page } from '../kit';
import { button } from '../ds/components';
import { el } from '../ui';
import { nameParts, storyOf, whenWords, type StoryLine, type WriterPage } from './column_text';

/** An item's words, each man's name a way to his story. `not`: the man whose page this is. */
function words(desk: WriterPage, item: Item, open: (id: PlayerId) => void, not?: PlayerId): Node[] {
  return nameParts(item.text, item.players, desk.nameOf).map((p) => {
    const id = p.player;
    if (id === undefined || id === not) return document.createTextNode(unbroken(p.text));
    const b = el('button', { className: 'wr-name', text: p.text, onClick: () => open(id) });
    b.type = 'button';
    return b;
  });
}

/** This week's column. Null: nothing written yet. `book`: the way to every column so far, bound as a book. */
export function columnSection(desk: WriterPage | null, open: (id: PlayerId) => void, book: (() => void) | null = null): HTMLElement | null {
  const c = desk?.columns.at(-1);
  if (!desk || !c) return null;
  return el('article', { className: 'wr-col' }, [
    el('p', { className: 'wr-when', text: `${c.when.year} · ${whenWords(c.when)}` }),
    el('h2', { className: 'wr-head' }, words(desk, c.headline, open)),
    ...c.items.map((i) => el('p', { className: 'wr-item' }, words(desk, i, open))),
    el('div', { className: 'wr-sign' }, [
      el('p', { className: 'wr-by', text: desk.writer }),
      ...(book ? [button('The book ▸', book, 'quiet')] : []),
    ]),
  ]);
}

export interface StoryPageOptions {
  back: () => void;
  backLabel: string;
  /** Another man's story, from a line that has him too. */
  open: (id: PlayerId) => void;
  /** His own page (his numbers and games), while he is in the league. */
  player: (() => void) | null;
}

/** One man's story so far: each year on the record, every line printed about him, oldest first, and the questions each year settled. */
export function storyPage(state: FranchiseState, desk: WriterPage, id: PlayerId, o: StoryPageOptions): HTMLElement {
  const p = state.players[id], n = desk.nameOf(id), name = p ? fullName(p) : n ? `${n.first} ${n.last}` : 'A player who has left';
  const { years, open, ended } = storyOf(desk, id);
  const line = (l: StoryLine): HTMLElement => el('li', {}, [
    el('span', { className: 'wr-wk', text: whenWords(l.when) }),
    el('p', { className: 'wr-item' }, words(desk, l.item, o.open, id)),
  ]);
  return page(appBar({ title: 'The story so far', back: { label: o.backLabel, onClick: o.back } }), [
    el('header', { className: 'wr-who' }, [
      ...(p ? [facePortrait(id, 'thumb')] : []),
      el('div', {}, [el('h1', { text: name }), el('p', { className: 'wr-by', text: `As written by ${desk.writer}` })]),
    ]),
    // A year nobody wrote about is one quiet row, so a long career reads as one page.
    ...years.map((y) => el('section', { className: `wr-year${y.lines.length || y.turns.length ? '' : ' quiet'}` }, [
      el('h2', { text: String(y.year) }),
      ...(y.record.length ? [el('div', { className: 'wr-recs' }, y.record.map((r) => el('p', { className: 'wr-rec', text: r })))] : []),
      ...(y.lines.length ? [el('ol', { className: 'wr-lines' }, y.lines.map(line))] : []),
      ...(y.more.length ? [el('details', { className: 'wr-more' }, [
        el('summary', { text: `${y.more.length} more from ${y.year}` }), el('ol', { className: 'wr-lines' }, y.more.map(line)),
      ])] : []),
      ...y.turns.map((t) => el('p', { className: 'wr-turn' }, [el('span', { text: t.asks }), document.createTextNode(` ${t.answer}`)])),
    ])),
    ...(open ? [el('p', { className: 'wr-open' }, [el('span', { text: 'Not settled yet' }), document.createTextNode(open)])] : []),
    ...(ended ? [el('p', { className: 'wr-open', text: ended })] : []),
    ...(years.length ? [] : [el('p', { className: 'wr-none', text: 'Nothing has been written about him yet.' })]),
    ...(o.player ? [el('div', { className: 'wr-foot' }, [button('His numbers and games ▸', o.player)])] : []),
  ], 'fr wr');
}
