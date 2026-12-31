import { beforeAll, describe, expect, it } from 'vitest';
import { simSeasons } from '../../../src/client/league/sim';
import { writerBook, writerPage } from '../../../src/client/franchise/writer_page';
import { storyOf } from '../../../src/client/franchise/column_text';
import { bookHtml } from '../../../src/league/writer/book_file';
import type { FranchiseState } from '../../../src/franchise';
import type { Item } from '../../../src/league/writer/types';
import { mine, TINY } from '../sim_fixtures';

/** The whole writer, from the sim to the page and the book, over three real seasons of a tiny league. */
const ON = { enabled: true };
let after: FranchiseState;

beforeAll(async () => {
  after = mine();
  for (let i = 0; i < 3; i++) {
    const r = await simSeasons(after, 1, () => {}, async (s) => { after = s; }, { workers: 0, config: { ...TINY, writer: ON } }).done;
    if (r.error) throw r.error;
  }
}, 180_000);

const itemsOf = (c: { headline: Item; items: Item[] }): Item[] => [c.headline, ...c.items];

describe('the writer, joined', () => {
  it('has a column on the page, and every line stands on facts, men and stories a reader can still be shown', () => {
    const desk = writerPage(after, ON)!, facts = new Set(desk.facts.map((f) => f.id)), threads = new Set(desk.threads.map((t) => t.id));
    expect(desk.columns.length).toBeGreaterThan(6);
    // Only a week without a game may stand on nothing: its headline says so, and nothing follows it.
    const idle = desk.columns.filter((c) => !itemsOf(c).some((i) => i.facts.length)), gameIn = new Set(desk.facts.filter((f) => f.kind === 'game').map((f) => `${f.when.year}.${f.when.week}`));
    for (const c of idle) expect([c.items.length, gameIn.has(`${c.when.year}.${c.when.week}`)], c.headline.text).toEqual([0, false]);
    for (const i of desk.columns.filter((c) => !idle.includes(c)).flatMap(itemsOf)) {
      expect(i.facts.length, i.text).toBeGreaterThan(0);
      for (const f of i.facts) expect(facts.has(f), `${i.text} (${f})`).toBe(true);
      for (const p of i.players) expect(desk.nameOf(p), i.text).not.toBeNull();
      if (i.thread) expect(threads.has(i.thread), i.text).toBe(true);
    }
  });

  it('binds every printed column into the book, in order, a chapter a year', () => {
    const desk = writerPage(after, ON)!, book = writerBook(after, ON)!, bound = book.chapters.flatMap((c) => c.columns);
    const lived = desk.columns.filter((c) => c.when.year < after.clock.year);
    expect(bound.filter((c) => c.when.year < after.clock.year)).toEqual(lived);
    expect(book.chapters.map((c) => c.year)).toEqual([...new Set(book.chapters.map((c) => c.year))].sort((a, b) => a - b));
    const html = bookHtml(book, { writer: desk.writer });
    expect(html).toContain(desk.writer);
  });

  it('gives a page to every man named in a column', () => {
    const desk = writerPage(after, ON)!;
    for (const id of new Set(desk.columns.flatMap(itemsOf).flatMap((i) => i.players))) expect(storyOf(desk, id).years.length, id).toBeGreaterThan(0);
  });

  it('shows nothing with the switch off, whatever the save holds, and all of it as shipped', () => {
    expect(writerPage(after, { enabled: false })).toBeNull();
    expect(writerBook(after, { enabled: false })).toBeNull();
    expect(writerPage(after)?.columns).toEqual(writerPage(after, { enabled: true })?.columns);
    expect(writerPage(after)).not.toBeNull();
  });
});
