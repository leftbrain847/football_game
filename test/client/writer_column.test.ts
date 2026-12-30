import { afterEach, describe, expect, it } from 'vitest';
import { generateFranchise, type FranchiseState } from '../../src/franchise';
import { columnSection, storyPage } from '../../src/client/franchise/column';
import { nameParts, storyOf, whenWords, type PersonName, type WriterDesk } from '../../src/client/franchise/column_text';
import type { Column, Item } from '../../src/league/writer/types';
import { fakePage, type FakeNode } from './fake_dom';

const people: Record<string, PersonName> = {
  a: { firstName: 'Dane', lastName: 'Ortega' }, b: { firstName: 'Luis', lastName: 'Ortega' }, c: { firstName: 'Cal', lastName: 'West' }, d: { firstName: 'Will', lastName: 'Westbrook' }, e: { firstName: 'Ortega', lastName: 'Lee' },
};
const nameOf = (id: string): PersonName | null => people[id] ?? null;
const named = (text: string, ...ids: string[]): [string, string][] => nameParts(text, ids, nameOf).flatMap((p) => (p.player ? [[p.player, p.text] as [string, string]] : []));
const item = (text: string, players: string[] = [], more: Partial<Item> = {}): Item => ({ text, facts: [], players, ...more });
const col = (year: number, week: number, headline: Item, ...items: Item[]): Column => ({ when: { year, week }, headline, items });

describe('names in a line', () => {
  it('marks the full name first, else the last name, once, and never changes the words', () => {
    const text = 'Ortega ran well. Dane Ortega’s line held.';
    expect(named(text, 'a')).toEqual([['a', 'Dane Ortega']]);
    expect(named('Ortega ran. Ortega ran again.', 'a')).toEqual([['a', 'Ortega']]);
    expect(nameParts(text, ['a'], nameOf).map((p) => p.text).join('')).toBe(text);
  });
  it('never marks part of a word, or a piece of another man’s name', () => {
    expect(named('Westbrook and West both started.', 'c', 'd')).toEqual([['d', 'Westbrook'], ['c', 'West']]);
    expect(named('Ortega Lee blocked for Ortega.', 'e', 'a')).toEqual([['e', 'Ortega Lee'], ['a', 'Ortega']]);
  });
  it('leaves a shared last name alone, since it can’t say who', () => {
    expect(named('Ortega threw to Luis Ortega.', 'a', 'b')).toEqual([['b', 'Luis Ortega']]);
  });
  it('leaves a man it has no name for alone', () => {
    expect(nameParts('Someone ran.', ['zz'], nameOf)).toEqual([{ text: 'Someone ran.' }]);
    expect(nameParts('', ['a'], nameOf)).toEqual([]);
  });
});

describe('a man’s story', () => {
  const thread = { id: 't', kind: 'late_pick', player: 'a', opened: { year: 2030, week: 0 }, beats: ['f1'], asks: '', closed: null };
  it('holds the lines printed about him, by year, oldest first', () => {
    const columns = [
      col(2030, 0, item('Round six', ['a'])), col(2031, 4, item('West again', ['c']), item('West ran.', ['c'])),
      col(2032, 5, item('Ortega starts', ['a']), item('Ortega started.', ['a']), item('West sat.', ['c'])),
    ];
    const s = storyOf({ columns, threads: [thread] }, 'a');
    expect(s.map((y) => [y.year, y.lines.map((l) => l.item.text)])).toEqual([[2030, ['Round six']], [2032, ['Ortega started.']]]);
  });
  it('counts a line on his thread that doesn’t name him', () => {
    expect(storyOf({ columns: [col(2030, 1, item('x'), item('The long shot is still here.', [], { thread: 't' }))], threads: [thread] }, 'a')).toHaveLength(1);
  });
  it('a full year shows the lines his thread stands on first, in order, and keeps the rest', () => {
    const columns = [1, 2, 3, 4].map((w) => col(2030, w, item('h'), item(`week ${w}`, ['a'], w === 4 ? { facts: ['f1'] } : {})));
    const [y] = storyOf({ columns, threads: [thread] }, 'a', { perYear: 2 });
    expect(y!.lines.map((l) => l.item.text)).toEqual(['week 1', 'week 4']);
    expect(y!.more.map((l) => l.item.text)).toEqual(['week 2', 'week 3']);
  });
  it('says when in plain words', () => {
    expect([0, 6, 102].map((week) => whenWords({ year: 2030, week }))).toEqual(['Offseason', 'Week 6', 'Playoffs, round 2']);
  });
});

describe('the page', () => {
  let undo = (): void => {};
  afterEach(() => undo());
  const desk: WriterDesk = { writer: 'A Writer', nameOf, threads: [], columns: [col(2029, 3, item('Old news', ['c'])), col(2030, 6, item('Ortega starts', ['a']), item('Dane Ortega and Cal West played.', ['a', 'c']))] };
  it('shows only the newest column, signed, and a name opens that man', () => {
    undo = fakePage().restore;
    const opened: string[] = [], root = columnSection(desk, (id) => opened.push(id)) as unknown as FakeNode;
    expect(root.textContent).toBe('2030 · Week 6Ortega startsDane Ortega and Cal West played.A Writer');
    root.button('Cal West').click();
    expect(opened).toEqual(['c']);
  });
  it('is nothing at all while nothing is written', () => {
    undo = fakePage().restore;
    expect(columnSection(null, () => {})).toBeNull();
    expect(columnSection({ ...desk, columns: [] }, () => {})).toBeNull();
  });
  it('a man who has left the league still has his story, without a way to numbers that are gone', () => {
    undo = fakePage().restore;
    const f: FranchiseState = generateFranchise(3, { league: { conferences: 1, divisionsPerConference: 1, teamsPerDivision: 2 } });
    const root = storyPage(f, desk, 'c', { back: () => {}, backLabel: 'Back', open: () => {}, player: null }) as unknown as FakeNode;
    expect(root.textContent).toContain('Cal West');
    expect(root.textContent).toContain('2029');
    expect(root.textContent).not.toContain('His numbers');
    // His own name isn't a link on his own page; the other man's is.
    expect(root.byClass('wr-name').map((b) => b.textContent)).toEqual(['Dane Ortega']);
  });
});
