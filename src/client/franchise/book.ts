/**
 * The book on the screen: a cover with its chapters, then a chapter at a time, read like a book; and the whole of it
 * as one file to keep or send (src/league/writer/book_file.ts). It only reads: what the book holds is worked out in
 * src/league/writer/book.ts. Text goes in as text.
 */
import { bookFileName, bookHtml } from '../../league/writer/book_file';
import { dateKey, paragraphs, unbroken, type Book } from '../../league/writer/book';
import type { Chapter, Item } from '../../league/writer/types';
import { appBar, emptyState, page } from '../kit';
import { download } from '../plays/seasons';
import { el, render } from '../ui';
import './book.css';

export const BOOK_WORDS = {
  title: 'The book',
  back: 'Back to Team',
  contents: 'Chapters',
  save: 'Save the book',
  share: 'Share it',
  saveNote: 'One file, with every chapter in it. It opens on any phone or computer.',
  empty: 'No chapters yet',
  emptyNote: 'The first one opens with your first season.',
  previous: 'Previous',
  next: 'Next',
  mime: 'text/html',
} as const;

export interface BookScreen {
  book: Book;
  /** Whose column it is. */
  writer: string;
  back: () => void;
}

const turn = (xs: readonly Item[]): HTMLElement[] => paragraphs(xs).map((text) => el('p', { className: 'bk-turn', text: unbroken(text) }));
const show = (root: HTMLElement): void => { render(root); window.scrollTo(0, 0); };

/** The cover and its chapters. */
export function openBook(o: BookScreen): void {
  const { book } = o, years = book.chapters.map((c) => c.year), first = years[0], last = years[years.length - 1], bar = appBar({ title: BOOK_WORDS.title, back: { label: BOOK_WORDS.back, onClick: o.back } });
  if (first === undefined) return show(page(bar, [emptyState('¶', BOOK_WORDS.empty, BOOK_WORDS.emptyNote)], 'bk'));
  const rows = book.chapters.map((c, i) => el('li', {}, [el('button', { className: 'bk-row', onClick: () => openChapter(o, i) }, [el('span', { className: 'bk-year', text: String(c.year) }), el('span', { text: c.title })])]));
  const list = el('ol', { className: 'bk-list' }, rows);
  list.setAttribute('aria-label', BOOK_WORDS.contents);
  show(page(bar, [
    el('header', { className: 'bk-cover' }, [el('h1', { text: book.team }), el('p', { text: first === last ? String(first) : `${first} to ${last}` }), el('p', { text: `By ${o.writer}` })]),
    list, el('div', { className: 'bk-keep' }, [...keepButtons(o), el('p', { className: 'ui-note', text: BOOK_WORDS.saveNote })]),
  ], 'bk'));
}

/** Save, and Share where the device can send a file. */
function keepButtons(o: BookScreen): HTMLElement[] {
  const file = (): { name: string; html: string } => ({ name: bookFileName(o.book), html: bookHtml(o.book, { writer: o.writer }) });
  const save = el('button', { className: 'bk-save', text: BOOK_WORDS.save, onClick: () => { const f = file(); download(f.name, f.html, BOOK_WORDS.mime); } });
  const probe = new File([''], 'book.html', { type: BOOK_WORDS.mime });
  if (typeof navigator.canShare !== 'function' || !navigator.canShare({ files: [probe] })) return [save];
  return [save, el('button', { className: 'bk-share', text: BOOK_WORDS.share, onClick: () => { const f = file(); void navigator.share({ files: [new File([f.html], f.name, { type: BOOK_WORDS.mime })] }).catch(() => { /* closed the share sheet: Save is still there */ }); } })];
}

/** One chapter, `i` in the book, with the ones beside it a tap away. */
export function openChapter(o: BookScreen, i: number): void {
  const c = o.book.chapters[i]!, step = (to: number, label: string): HTMLElement | null => {
    const x = o.book.chapters[to];
    return x ? el('button', { className: `bk-step${to > i ? ' bk-next' : ''}`, onClick: () => openChapter(o, to) }, [el('span', { text: label }), el('b', { text: `${x.year}, ${x.title}` })]) : null;
  };
  const steps = [step(i - 1, BOOK_WORDS.previous), step(i + 1, BOOK_WORDS.next)].filter((x): x is HTMLElement => !!x);
  show(page(appBar({ title: BOOK_WORDS.title, back: { label: BOOK_WORDS.contents, onClick: () => openBook(o) } }), [
    el('article', { className: 'bk-chapter' }, chapterParts(c, o.book.dates)),
    steps.length ? el('nav', { className: 'bk-steps' }, steps) : null,
  ], 'bk'));
}

function chapterParts(c: Chapter, dates: Book['dates']): HTMLElement[] {
  const closing = turn(c.closing);
  return [
    el('header', { className: 'bk-head' }, [el('span', { text: String(c.year) }), el('h1', { text: c.title })]),
    ...turn(c.opening),
    ...c.columns.map((x) => el('section', { className: 'bk-column' }, [
      el('p', { className: 'bk-date', text: dates[dateKey(x.when)] ?? '' }), el('h2', { text: unbroken(x.headline.text) }), ...x.items.map((t) => el('p', { text: unbroken(t.text) })),
    ])),
    ...(closing.length ? [el('footer', { className: 'bk-column' }, closing)] : []),
  ];
}
