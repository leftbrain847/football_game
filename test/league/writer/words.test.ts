import { describe, expect, it } from 'vitest';
import { DEFAULT_COLUMN_CONFIG, emptyPress, fill, writeColumn } from '../../../src/league/writer/column';
import { pairsOf } from '../../../src/league/writer/pairs';
import { emptyStoryBook, followStories, type Story } from '../../../src/league/writer/threads';
import type { Column, Fact } from '../../../src/league/writer/types';
import { PHRASES } from '../../../src/league/writer/words';
import { YEARS } from '../../../src/league/writer/words_years';
import { FACTS_FIXTURE } from './facts_fixture';
import { pretend, PRETEND_CITY, storyWeeks, takeWeeks } from './pretend';
import { readBack } from './read_back';

function write(seed: number, years: number): { p: ReturnType<typeof pretend>; columns: Column[]; used: Map<string, number[]> } {
  const p = pretend(seed, years), columns: Column[] = [], used = new Map<string, number[]>();
  let press = emptyPress();
  for (const w of p.weeks) {
    const r = writeColumn(w, press);
    if (r.column) for (const [id, n] of Object.entries(r.press.used)) if (n === r.press.n) used.set(id, [...(used.get(id) ?? []), n]);
    press = r.press;
    if (r.column) columns.push(r.column);
  }
  return { p, columns, used };
}
const books = [1, 2, 3, 4, 5, 6, 7, 8].map((seed) => write(seed, 12));

describe("the writer's words", () => {
  it('claims nothing the facts do not say: every sentence of 96 seasons, worked out again', () => {
    const wrong = new Set<string>();
    for (const { p, columns } of books) for (const c of columns) for (const i of [c.headline, ...c.items]) for (const x of readBack(i, i === c.headline, c.when, PRETEND_CITY, p.facts)) wrong.add(x);
    expect([...wrong].slice(0, 60)).toEqual([]);
  });

  it('tells every turn a story can take, and says only what the story and the facts do', () => {
    const wrong = new Set<string>(), used = new Set<string>();
    for (const { p } of books) for (const { week } of storyWeeks(p)) {
      // A man who is simply gone is asked after only when he was in print before.
      const { column, press } = writeColumn(week, { ...emptyPress(), stories: { 'story.x': 2 } });
      for (const id of Object.keys(press.used)) used.add(id);
      const story: Story = week.book!.stories[0]!;
      for (const i of column ? [column.headline, ...column.items] : []) for (const x of readBack(i, i === column!.headline, week.when, PRETEND_CITY, p.facts, { story })) wrong.add(x);
    }
    expect([...wrong].slice(0, 40)).toEqual([]);
    expect(YEARS.map((p) => p.id).filter((id) => id.startsWith('story.') && !used.has(id))).toEqual([]);
  });

  it('prints every kind of opinion, and owns up to it in the words that ran', () => {
    const wrong = new Set<string>(), used = new Set<string>();
    for (const { p } of books) for (const { made, settled } of takeWeeks(p)) {
      const first = writeColumn(made, emptyPress()), then = writeColumn(settled, first.press), ran = first.column?.items.find((i) => i.take)?.text;
      for (const id of Object.keys({ ...first.press.used, ...then.press.used })) used.add(id);
      expect(ran, made.takes![0]!.kind).toBeDefined();
      for (const [w, r] of [[made, first], [settled, then]] as const) for (const i of r.column ? [r.column.headline, ...r.column.items] : []) {
        for (const x of readBack(i, i === r.column!.headline, w.when, PRETEND_CITY, p.facts, { take: w.takes![0]!, ran: ran! })) wrong.add(x);
      }
      expect(then.column!.items.some((i) => i.take && /"/.test(i.text)), JSON.stringify(then.column)).toBe(true);
    }
    expect([...wrong].slice(0, 40)).toEqual([]);
    expect(YEARS.map((p) => p.id).filter((id) => id.startsWith('take.') && !used.has(id))).toEqual([]);
  });

  it('never owns up to an opinion nobody read', () => {
    const { settled } = takeWeeks(books[0]!.p)[0]!, { column } = writeColumn(settled, emptyPress());
    expect(column?.items.some((i) => i.take)).toBe(false);
  });

  it('would catch a lie', () => {
    const { p, columns } = books[0]!;
    let caught = 0, tried = 0;
    const missed: string[] = [];
    // Every number one higher, one at a time: the reader must object to nearly all of them.
    for (const c of columns.slice(0, 120)) for (const i of c.items) {
      if (i.take || i.thread) continue;
      for (const m of i.text.matchAll(/\d+(?:,\d{3})*/g)) {
        tried++;
        const n = Number(m[0].replace(/,/g, '')) + 1, text = i.text.slice(0, m.index) + String(n) + i.text.slice(m.index + m[0].length);
        if (readBack({ ...i, text }, false, c.when, PRETEND_CITY, p.facts).length) caught++; else missed.push(text);
      }
    }
    expect(tried).toBeGreaterThan(200);
    expect(missed).toEqual([]);
  });

  it('says nothing the facts do not say of three real seasons of two teams', () => {
    for (const [team, city] of [['chicago_downbursts', 'Chicago'], ['des_moines_polestars', 'Des Moines']] as const) {
      const facts = FACTS_FIXTURE[team], all = new Map(facts.map((f) => [f.id, f])), wrong: string[] = [];
      let press = emptyPress(), book = emptyStoryBook(), past: Fact[] = [], printed = 0;
      for (const at of new Set(facts.map((f) => `${f.when.year}.${f.when.week}`))) {
        const now = facts.filter((f) => `${f.when.year}.${f.when.week}` === at), when = now[0]!.when;
        past = [...past, ...now];
        book = followStories(book, now);
        const r = writeColumn({ when, city, facts: now, past, seed: 7, book }, press);
        press = r.press;
        for (const i of r.column ? [r.column.headline, ...r.column.items] : []) {
          const story = book.stories.find((x) => x.id === i.thread);
          printed++;
          wrong.push(...readBack(i, i === r.column!.headline, when, city, all, story ? { story } : {}));
        }
      }
      expect(wrong).toEqual([]);
      expect(printed).toBeGreaterThan(100);
    }
  });

  it('never lets a title, a lost final or the end of a season go by unsaid', () => {
    for (const { p, columns } of books) {
      const at = (f: Fact): Column | undefined => columns.find((c) => c.when.year === f.when.year && c.when.week === f.when.week);
      for (const f of p.facts.values()) {
        const last = f.kind === 'game' && f.data['final'] === true && f.data['won'] === false;
        if (f.kind === 'champion' || last) expect(at(f)!.headline.facts, `${f.id}: ${at(f)!.headline.text}`).toContain(f.id);
        if (f.kind === 'playoffs' || f.kind === 'season') expect([at(f)!.headline, ...at(f)!.items].flatMap((i) => i.facts), f.id).toContain(f.id);
      }
    }
  });

  it('never says "He" of a man when another was the last one named, nor tells one game twice', () => {
    for (const { p, columns } of books) for (const c of columns) for (const i of c.items) {
      const facts = i.facts.map((id) => p.facts.get(id)!), him = facts.find((f) => f.data['name'] && f.players[0] === i.players[0]);
      const last = (name: unknown): string => String(name).split(' ').slice(1).join(' ');
      if (him && !i.take && !i.thread) for (const m of i.text.matchAll(/(?<=[.] )He /g)) for (const f of facts) for (const k of ['from', 'to', 'for']) {
        const other = f.data[k];
        if (typeof other !== 'string' || !other.includes(' ')) continue;
        const before = i.text.slice(0, m.index);
        expect(before.lastIndexOf(last(other)), i.text).toBeLessThanOrEqual(before.lastIndexOf(last(him.data['name'])));
      }
      const again = facts.find((f) => f.kind === 'rematch');
      if (again) expect(facts.some((f) => f.kind === 'game' && f.when.year === again.data['year'] && f.when.week > 100 && f.data['vs'] === again.data['vs']), i.text).toBe(false);
    }
  });

  it('puts no two halves of a season over a line that does not tell them', () => {
    for (const { columns } of books) for (const c of columns) {
      const halves = /^([\d–]+), then ([\d–]+)$/.exec(c.headline.text);
      if (halves) for (const half of halves.slice(1)) expect(c.items[0]!.text).toContain(half);
    }
  });

  it('uses no phrase twice in nearby weeks', () => {
    for (const { used } of books) for (const [id, ns] of used) ns.forEach((n, i) => { if (i) expect(n - ns[i - 1]!, id).toBeGreaterThan(DEFAULT_COLUMN_CONFIG.gap); });
  });

  it('owns no phrase that is never true or not checked: each one, filled in from facts, reads back', () => {
    const facts = books.flatMap(({ p }) => [...p.facts.values()].map((f) => ({ f, all: p.facts, past: [...p.facts.values()] })));
    const wrong: string[] = [], never: string[] = [];
    for (const p of PHRASES) {
      let n = 0;
      for (const { f, all, past } of facts) {
        if (f.kind !== p.on && !(p.at === 'past' && f.data['how'] === p.on) && !(p.on === 'score' && f.kind === 'game') && !(p.on === 'name' && f.data['name'])) continue;
        for (const said of [false, true]) {
          const t = fill(p, f, PRETEND_CITY, true, pairsOf(f, past.filter((x) => x.when.year < f.when.year || (x.when.year === f.when.year && x.when.week <= f.when.week))), { said, first: true });
          if (t) { n++; wrong.push(...readBack({ text: t.text, facts: t.facts, players: [] }, p.at === 'headline', f.when, PRETEND_CITY, all)); }
        }
        if (n >= 4) break;
      }
      if (!n && p.on !== 'quiet') never.push(p.id);
    }
    expect([...new Set(wrong)].slice(0, 60)).toEqual([]);
    expect(never).toEqual([]);
    const ids = [...PHRASES, ...YEARS].map((p) => p.id);
    expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
  });

  it('is short: three items at most, about twenty seconds in all; the summer a little more', () => {
    for (const { columns } of books) for (const c of columns) {
      const most = c.when.week === 0 ? DEFAULT_COLUMN_CONFIG.summer : DEFAULT_COLUMN_CONFIG;
      expect(c.items.length).toBeLessThanOrEqual(most.items);
      expect(c.items.map((i) => i.text).join(' ').split(/\s+/).length).toBeLessThanOrEqual(most.words);
      expect(c.headline.text.split(/\s+/).length, c.headline.text).toBeLessThanOrEqual(DEFAULT_COLUMN_CONFIG.headline);
    }
  });

  it('writes the same column from the same facts', () => {
    expect(write(3, 2).columns).toEqual(write(3, 2).columns);
  });
});
