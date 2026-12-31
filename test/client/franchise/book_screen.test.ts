import { afterEach, beforeEach, expect, it } from 'vitest';
import { BOOK_WORDS, openBook, type BookScreen } from '../../../src/client/franchise/book';
import type { Book } from '../../../src/league/writer/book';
import type { Chapter, Item } from '../../../src/league/writer/types';
import { fakePage } from '../fake_dom';

const item = (text: string): Item => ({ text, facts: [], players: [] });
const chapter = (year: number, title: string): Chapter => ({ year, title, opening: [item(`Before ${year}.`), item('And who.')], columns: [{ when: { year, week: 102 }, headline: item(`Won in ${year}`), items: [item('Seven to six.')] }], closing: [item(`After ${year}.`)] });
let page: ReturnType<typeof fakePage>;
beforeEach(() => { page = fakePage(); });
afterEach(() => page.restore());
const open = (chapters: Chapter[], o: Partial<BookScreen> = {}): void => openBook({ book: { team: 'Reno <i>Rams</i>', chapters, facts: {}, dates: Object.fromEntries(chapters.map((c) => [`${c.year}.102`, 'The final'])) } satisfies Book, writer: 'Ann Lee', back: () => {}, ...o });
const back = (): void => page.app.byClass('ui-back')[0]!.click();

it('opens on the cover, reads a chapter whole, and turns to the ones beside it', () => {
  let left = 0;
  open([chapter(2030, 'Winless'), chapter(2031, 'Nine and eight'), chapter(2032, 'Champions')], { back: () => { left++; } });
  for (const t of ['Reno <i>Rams</i>', '2030 to 2032', 'By Ann Lee']) expect(page.app.textContent).toContain(t);
  page.app.button('Nine and eight').click();
  expect(page.app.byClass('bk-chapter')[0]!.textContent).toBe('2031Nine and eightBefore 2031. And who.The finalWon in 2031Seven to six.After 2031.');
  page.app.button(BOOK_WORDS.next).click();
  expect(page.app.textContent).toContain('Won in 2032');
  expect(page.app.byClass('bk-next')).toEqual([]);
  back();
  expect(page.app.byClass('bk-row')).toHaveLength(3);
  expect(left).toBe(0);
  back();
  expect(left).toBe(1);
});

it('says so when there is no chapter yet, and offers nothing to save', () => {
  open([]);
  expect(page.app.textContent).toContain(BOOK_WORDS.empty);
  expect(page.app.byClass('bk-save')).toEqual([]);
});
