import { afterEach, describe, expect, it } from 'vitest';
import { generateFranchise, type FranchiseState } from '../../../src/franchise';
import { columnSection, storyPage } from '../../../src/client/franchise/column';
import { nameParts, recordLine, storyOf, whenWords, type PersonName, type WriterPage } from '../../../src/client/franchise/column_text';
import type { Turn } from '../../../src/league/writer/threads';
import type { Column, Fact, Item } from '../../../src/league/writer/types';
import { addToYear, bookOf, emptyYear, putYear, withBook, withWriter } from '../../../src/league/writer';
import { writerPage, WRITER_NAME } from '../../../src/client/franchise/writer_page';
import { fakePage, type FakeNode } from '../fake_dom';

const people: Record<string, PersonName> = {
  a: { first: 'Dane', last: 'Ortega' }, b: { first: 'Luis', last: 'Ortega' }, c: { first: 'Cal', last: 'West' }, d: { first: 'Will', last: 'Westbrook' }, e: { first: 'Ortega', last: 'Lee' },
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
    const s = storyOf({ facts: [], columns, threads: [thread] }, 'a').years;
    expect(s.map((y) => [y.year, y.lines.map((l) => l.item.text)])).toEqual([[2030, ['Round six']], [2032, ['Ortega started.']]]);
  });
  it('counts a line on his thread that doesn’t name him', () => {
    expect(storyOf({ facts: [], columns: [col(2030, 1, item('x'), item('The long shot is still here.', [], { thread: 't' }))], threads: [thread] }, 'a').years).toHaveLength(1);
  });
  it('a full year shows the lines his thread stands on first, in order, and keeps the rest', () => {
    const columns = [1, 2, 3, 4].map((w) => col(2030, w, item('h'), item(`week ${w}`, ['a'], w === 4 ? { facts: ['f1'] } : {})));
    const [y] = storyOf({ facts: [], columns, threads: [thread] }, 'a', { perYear: 2 }).years;
    expect(y!.lines.map((l) => l.item.text)).toEqual(['week 1', 'week 4']);
    expect(y!.more.map((l) => l.item.text)).toEqual(['week 2', 'week 3']);
  });
  const turn = (asks: Turn['asks'], how: NonNullable<Turn['answer']>['how'] | null, year = 2031, kind: Turn['kind'] = 'late_pick'): Turn => ({ when: { year: 2030, week: 1 }, kind, asks, answer: how && { when: { year, week: 101 }, how, by: [] } });
  it('puts each question his story asked in the year that settled it, and the open one last', () => {
    const s = storyOf({ facts: [], columns: [], threads: [{ ...thread, turns: [turn('can_he_keep_it', 'kept_it'), turn('was_it_right', 'wrong', 2033, 'big_signing'), turn('will_he_be_back', null)] }] }, 'a');
    expect(s.years.map((y) => [y.year, y.turns])).toEqual([[2031, [{ asks: 'Can he keep the job?', answer: 'He kept it.' }]], [2033, [{ asks: 'Was it right to sign him?', answer: 'It wasn’t.' }]]]);
    expect([s.open, s.ended]).toEqual(['Will he be back?', null]);
  });
  it('says nothing of a question nobody settles or one overtaken, and how it ended', () => {
    const s = storyOf({ facts: [], columns: [], threads: [{ ...thread, turns: [turn('can_he_keep_it', 'overtaken'), turn('how_long', null)], closed: { when: { year: 2036, week: 0 }, how: 'retired' } }] }, 'a');
    expect(s).toEqual({ years: [], open: null, ended: 'He retired in 2036.' });
  });
  const fact = (year: number, kind: string, data: Fact['data'], who = 'a'): Fact => ({ id: `${year}.${kind}`, when: { year, week: 0 }, kind, team: 't', players: [who], data, weight: 0.5 });
  it('has every year he was here on the record, the ones nobody wrote about too', () => {
    const facts = [
      fact(2030, 'drafted', { round: 6, pick: 181 }), fact(2030, 'player_season', { games: 0, starts: 0, of: 17 }), fact(2031, 'player_season', { games: 9, starts: 0, of: 17, st: 'ry', n: 1, rank: 22 }),
      fact(2032, 'kept', { years: 1 }), fact(2032, 'player_season', { games: 17, starts: 16, of: 17, st: 'ry', n: 1204, rank: 1 }), fact(2032, 'growth', { was: 60, now: 70 }), fact(2032, 'player_season', { games: 17, starts: 17, of: 17 }, 'c'),
    ];
    expect(storyOf({ facts, columns: [], threads: [] }, 'a').years.map((y) => [y.year, y.record])).toEqual([
      [2030, ['Drafted in round 6, 181st overall', 'Didn’t play a game']],
      [2031, ['Played in 9 of 17 games, no starts. 1 rushing yard, 22nd in the league']],
      [2032, ['Signed for 1 more year', 'Started 16 of 17 games. 1,204 rushing yards, most in the league']],
    ]);
  });
  it('says nothing of a kicker’s games, which nobody counts', () => {
    expect(recordLine(fact(2030, 'player_season', { starts: 17, of: 17 }))).toBeNull();
  });
  it('says when in plain words', () => {
    expect([0, 6, 102].map((week) => whenWords({ year: 2030, week }))).toEqual(['Offseason', 'Week 6', 'Playoffs, round 2']);
  });
});

describe('the page', () => {
  let undo = (): void => {};
  afterEach(() => undo());
  const desk: WriterPage = { writer: 'A Writer', facts: [], nameOf, threads: [], columns: [col(2029, 3, item('Old news', ['c'])), col(2030, 6, item('Ortega starts', ['a']), item('Dane Ortega and Cal West played.', ['a', 'c']))] };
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

describe('what the franchise keeps', () => {
  const f0 = generateFranchise(3, { league: { conferences: 1, divisionsPerConference: 1, teamsPerDivision: 2 } });
  const f = withWriter({ ...f0, userTeamId: f0.league.teams[0]!.id }, true), team = f.userTeamId!, me = f.rosters[team]!.active[0]!, book = bookOf(f)!;
  const story = { id: 's', kind: 'late_pick', player: me, opened: { year: 2030, week: 0 }, beats: [], asks: '', closed: null, turns: [], men: [me], said: null, owed: null };
  const kept = withBook(f, { ...putYear(book, addToYear(emptyYear(2030, team), [], col(2030, 3, item('A headline', [me])))), mind: { stories: { stories: [story] } } });
  it('comes back as it was printed, with the stories followed', () => {
    const p = writerPage(kept, { enabled: true })!;
    expect(p.writer).toBe(WRITER_NAME);
    expect(p.columns.map((c) => c.headline.text)).toEqual(['A headline']);
    expect(p.threads.map((t) => t.player)).toEqual([me]);
    expect(p.nameOf(me)).toEqual({ first: f.players[me]!.firstName, last: f.players[me]!.lastName });
  });
  it('off, nothing is read, whatever the file holds; on, a file without him has no page', () => {
    expect(writerPage(kept, { enabled: false })).toBeNull();
    expect(writerPage(f0, { enabled: true })).toBeNull();
  });
});
