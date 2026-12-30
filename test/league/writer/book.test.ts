import { describe, expect, it } from 'vitest';
import { bookFrom, DEFAULT_BOOK_CONFIG, paragraphs, seasonFacts, shortNames, weekName, writeBook, type BookSeason, type BookSource } from '../../../src/league/writer/book';
import { bookFileName, bookHtml } from '../../../src/league/writer/book_file';
import type { Chapter, Column, Fact, Item, Take, Thread } from '../../../src/league/writer/types';

const TEAMS = { me: 'Harbor', a: 'Reno', b: 'Dover' };
type R = [number, number, number, number, number];
/** A season as the league keeps it. `end`: the playoff game that finished it (round, their id, us, them), the title, or none. */
const season = (year: number, rec: R, end: 'missed' | 'title' | [number, number, number] = 'missed', leaders: BookSeason['leaders'] = {}): BookSeason => {
  const g = (r: number, h: string, a: string, s: [number, number]): BookSeason['playoffs'][number] => ({ r, h, a, s, ot: false });
  const playoffs = end === 'missed' ? [g(1, 'a', 'b', [20, 10])] : end === 'title' ? [g(1, 'a', 'b', [20, 10]), g(2, 'a', 'me', [17, 24])] : end[0] === 2 ? [g(2, 'a', 'me', [end[2], end[1]])] : [g(1, 'me', 'a', [end[1], end[2]]), g(2, 'b', 'a', [3, 6])];
  return { year, champion: end === 'title' ? 'me' : 'a', records: { me: [...rec, 40], a: [9, 8, 0, 300, 300, 40] }, playoffs, leaders };
};
const item = (text: string, o: Partial<Item> = {}): Item => ({ text, facts: [], players: [], ...o });
const column = (year: number, week: number, headline: Item, items: Item[] = []): Column => ({ when: { year, week }, headline, items });
const source = (o: Partial<BookSource>): BookSource => ({ team: 'me', title: 'Harbor Anchors', teams: TEAMS, seasons: [], columns: [], facts: {}, threads: [], takes: [], names: { p1: 'Mack Dunn', p2: 'Theo Ray' }, short: new Set(), ...o });
const texts = (xs: readonly Item[]): string => xs.map((x) => x.text).join(' ');
const chapter = (o: Partial<BookSource>, i = 0): Chapter => writeBook(source(o)).chapters[i]!;

describe('the book: what a chapter says of its season', () => {
  it('tells the record and the end as the league has them', () => {
    expect(texts(chapter({ seasons: [season(2030, [11, 6, 0, 400, 350], [1, 20, 27])] }).closing)).toBe('Harbor finished 11–6 and went out in the semifinals, losing 27–20 to Reno.');
    expect(texts(chapter({ seasons: [season(2030, [11, 6, 0, 400, 350], 'title')] }).closing)).toBe('Harbor finished 11–6 and won the title, 24–17 over Reno. It is the first title in this book.');
    expect(texts(chapter({ seasons: [season(2030, [4, 13, 0, 200, 350])] }).closing)).toBe('Harbor finished 4–13 and missed the playoffs.');
  });

  it('names a chapter for the title or the record', () => {
    const names = writeBook(source({ seasons: [season(2030, [11, 6, 0, 1, 1]), season(2031, [12, 5, 0, 1, 1], 'title'), season(2032, [12, 5, 0, 1, 1], 'title'), season(2033, [0, 17, 0, 1, 1]), season(2034, [8, 8, 1, 1, 1])] })).chapters.map((c) => c.title);
    expect(names).toEqual(['Eleven and six', 'Champions', 'Champions again', 'Winless', 'Eight, eight and one']);
  });

  it('remembers across chapters: the years without a playoff game, the title before', () => {
    const b = writeBook(source({ seasons: [season(2030, [10, 7, 0, 1, 1], 'title'), ...[2031, 2032, 2033].map((y) => season(y, [5, 12, 0, 1, 1])), season(2034, [10, 7, 0, 1, 1], [1, 3, 6]), season(2035, [10, 7, 0, 1, 1], 'title')] })).chapters;
    expect(texts(b[4]!.opening)).toMatch(/2030/);
    expect(texts(b[4]!.closing)).toContain('It was a first playoff game after three seasons without one.');
    expect(texts(b[5]!.closing)).toContain('It is the second title in this book, and the first since 2030.');
  });

  it('never looks ahead: a chapter reads the same however many follow it', () => {
    const seasons = Array.from({ length: 12 }, (_, i) => season(2030 + i, [(i * 5) % 17, 17 - ((i * 5) % 17), 0, 300 + i, 310 - i], i % 3 === 0 ? [1, 10, 13] : i % 5 === 0 ? 'title' : 'missed'));
    const threads: Thread[] = [{ id: 't', kind: 'late_pick', player: 'p1', opened: { year: 2031, week: 2 }, beats: ['f'], asks: '', closed: { when: { year: 2036, week: 0 }, how: '' } }];
    const columns = seasons.map((s) => column(s.year, 3, item(`Week three of ${s.year}.`, { thread: 't', players: ['p1'] })));
    const whole = writeBook(source({ seasons, threads, columns })).chapters;
    for (let n = 1; n < 12; n++) {
      const asOf = threads.map((t) => (t.closed!.when.year > 2029 + n ? { ...t, closed: null } : t));
      expect(writeBook(source({ seasons: seasons.slice(0, n), threads: asOf.filter((t) => t.opened.year <= 2029 + n), columns: columns.slice(0, n) })).chapters).toEqual(whole.slice(0, n));
    }
  });

  it('never opens or closes two neighbouring chapters with the same words', () => {
    const bare = (s: string): string => s.replace(/\d+/g, '#');
    const b = writeBook(source({ seasons: Array.from({ length: 30 }, (_, i) => season(2030 + i, [6, 11, 0, 300, 310], [1, 10 + i, 13 + i])) })).chapters;
    for (let i = 2; i < b.length; i++) for (const k of ['opening', 'closing'] as const) expect(bare(b[i]![k][0]!.text)).not.toBe(bare(b[i - 1]![k][0]!.text));
  });

  it('every number in an opening or a closing is one of its facts', () => {
    const seasons = Array.from({ length: 40 }, (_, i) => season(2030 + i, [(i * 7) % 18, 17 - ((i * 7) % 18), 0, 250 + ((i * 37) % 200), 250 + ((i * 53) % 200)], i % 4 === 1 ? [1, 10 + i, 13 + i] : i % 7 === 3 ? 'title' : 'missed'));
    const b = writeBook(source({ seasons }));
    let checked = 0;
    for (const c of b.chapters) for (const i of [...c.opening, ...c.closing]) {
      const said = i.text.match(/\d+/g) ?? [], known = new Set(i.facts.flatMap((id) => [String(b.facts[id]!.when.year), ...Object.values(b.facts[id]!.data).map(String)]));
      if (i.text.startsWith('The book opens')) known.add(String(c.year));
      for (const n of said) { expect(known, i.text).toContain(n); checked++; }
    }
    expect(checked).toBeGreaterThan(100);
  });

  it('places a man among the leaders only as far as the list can show', () => {
    const at = (id: string, team: string, value: number): NonNullable<BookSeason['leaders']['ry']>[number] => ({ id, name: `Man ${id}`, pos: 'RB', team, value, gp: 17 });
    const line = (rows: ReturnType<typeof at>[], key: 'ry' | 'pt' = 'ry'): string => texts(chapter({ seasons: [season(2030, [9, 8, 0, 1, 1], 'missed', { [key]: rows })] }).closing.slice(1));
    expect(line([at('1', 'me', 1412), at('2', 'a', 1200), at('3', 'a', 900)])).toBe('Man 1 led the league with 1,412 rushing yards.');
    expect(line([at('1', 'a', 1412), at('2', 'me', 1200), at('3', 'a', 900)])).toBe('Man 2 had 1,200 rushing yards, second in the league.');
    expect(line([at('1', 'a', 1412), at('2', 'a', 1200), at('3', 'me', 900)])).toBe('Man 3 had 900 rushing yards, among the top three in the league.');
    expect(line([at('1', 'me', 2), at('2', 'a', 2), at('3', 'a', 1)], 'pt')).toBe('Man 1 tied for the league lead with 2 touchdown passes.');
    // All three level: a fourth may be too, so nothing is claimed.
    expect(line([at('1', 'me', 1), at('2', 'a', 1), at('3', 'a', 1)])).toBe('');
  });
});

describe('the book: the columns in it', () => {
  const seasons = [season(2030, [9, 8, 0, 300, 290]), season(2031, [9, 8, 0, 300, 290])];
  it('keeps every column of a season in order, and a season being played has no closing', () => {
    const columns = [column(2032, 2, item('Two.')), column(2032, 1, item('One.')), column(2030, 101, item('Playoffs.')), column(2030, 4, item('Four.'))];
    const b = writeBook(source({ seasons, columns })).chapters;
    expect(b.map((c) => c.year)).toEqual([2030, 2031, 2032]);
    expect(b[0]!.columns.map((c) => c.headline.text)).toEqual(['Four.', 'Playoffs.']);
    expect(b[2]!.columns.map((c) => c.headline.text)).toEqual(['One.', 'Two.']);
    expect(b[2]!.title).toBe('This season');
    expect(b[2]!.closing).toEqual([]);
  });

  it('dates each column, the look back at a year included, before that year is in the history', () => {
    const whole: Fact = { id: 's', when: { year: 2032, week: 102 }, kind: 'season', team: 'me', players: [], data: {}, weight: 1 };
    const b = writeBook(source({ seasons, facts: { s: whole }, columns: [column(2030, 101, item('x')), column(2032, 3, item('x')), column(2032, 101, item('x')), column(2032, 102, item('x', { facts: ['s'] }))] }));
    expect(b.dates).toEqual({ '2030.101': 'After the season', '2032.3': 'Week 3', '2032.101': 'Round one of the playoffs', '2032.102': 'After the season' });
  });

  it('a season simmed in one go is short: its last column and its weightiest, in order', () => {
    const fact = (id: string, weight: number): Fact => ({ id, when: { year: 2030, week: 1 }, kind: 'game', team: 'me', players: [], data: {}, weight });
    const columns = [1, 2, 3, 4, 5].map((w) => column(2030, w, item(`Week ${w}.`, { facts: [`f${w}`] })));
    const facts = Object.fromEntries([0.2, 0.9, 0.1, 0.8, 0.05].map((w, i) => [`f${i + 1}`, fact(`f${i + 1}`, w)]));
    const c = chapter({ seasons, columns, facts, short: new Set([2030]) });
    expect(c.columns.map((x) => x.when.week)).toEqual([2, 4, 5]);
    expect(c.closing.length).toBeLessThanOrEqual(DEFAULT_BOOK_CONFIG.shortClosing);
  });

  const about = (id: string, year: number, week: number, kind: string, data: Fact['data'], weight = 0.5): Fact => ({ id: `${id}.${year}.${week}.${kind}`, when: { year, week }, kind, team: 'me', players: [id], data: { name: id === 'p1' ? 'Mack Dunn' : 'Theo Ray', ...data }, weight });
  const byId = (...fs: Fact[]): Record<string, Fact> => Object.fromEntries(fs.map((f) => [f.id, f]));
  const LATE = { pos: 'RB', how: 'drafted', joined: 2030, round: 6 }, year = (id: string, y: number, starts: number, more: Fact['data'] = {}): Fact => about(id, y, 101, 'player_season', { ...LATE, starts, of: 17, ...more });
  const on = (y: number, w: number, ids: string[], more: Partial<Item> = {}): Column => column(y, w, item('x', { players: ids, ...more }));

  it('names the man most written about and who he is; nobody when two are level', () => {
    const columns = [1, 2, 3, 4].flatMap((w) => [on(2031, w, w < 4 ? ['p1', 'p2'] : ['p1'])]);
    expect(texts(chapter({ seasons, columns, facts: byId(year('p1', 2030, 3)) }, 1).opening)).toContain('The name that keeps coming back is Mack Dunn, a sixth-round pick in 2030.');
    expect(texts(chapter({ seasons, columns: [on(2030, 1, ['p1']), ...columns] }, 1).opening)).toContain('Mack Dunn, in this book since 2030.');
    expect(texts(chapter({ seasons, columns: columns.slice(0, 3) }, 1).opening)).not.toContain('Dunn');
  });

  it('sets a summer’s deal beside the season it bought', () => {
    const facts = byId(about('p1', 2030, 0, 'kept', { pos: 'OG', years: 4, apy: 4650 }), year('p1', 2030, 17), about('p2', 2030, 0, 'signed', { pos: 'QB', years: 1, apy: 850 }, 0.9), year('p2', 2030, 0), year('p2', 2031, 9));
    expect(texts(chapter({ seasons, facts }).opening)).toBe('The book opens in 2030. In the summer they signed Theo Ray, a quarterback, for one year at $850,000. He did not start a game.');
    // Nobody is said to have done well on a season that isn't over.
    expect(texts(chapter({ seasons: [], facts, columns: [on(2030, 1, ['p1'])] }).opening)).toBe('The book opens in 2030.');
  });

  const story = (o: object = {}): Thread => ({ id: 't', kind: 'late_pick', player: 'p1', opened: { year: 2030, week: 17 }, beats: ['d'], asks: 'x', closed: null, ...o });
  const printed = [on(2030, 17, ['p1'], { thread: 't' })];
  it('says what a man was here when he goes, once a reader has met him and only when none of his stories goes on', () => {
    const facts = byId(year('p1', 2030, 3, { st: 'ry', n: 300 }), year('p1', 2031, 15, { st: 'ry', n: 1204, rank: 4 })), gone = story({ closed: { when: { year: 2031, week: 102 }, how: 'let_go' } });
    expect(texts(chapter({ seasons, columns: printed, facts, threads: [gone] }, 1).closing)).toContain('The team let Mack Dunn, a running back, go. He was a sixth-round pick in 2030 and started 18 games here. His best year was 2031: 1,204 rushing yards, fourth in the league.');
    expect(texts(chapter({ seasons, facts, threads: [gone] }, 1).closing)).not.toContain('let Mack');
    expect(texts(chapter({ seasons, columns: [...printed, on(2030, 16, [], { thread: 'u' })], facts, threads: [gone, story({ id: 'u' })] }, 1).closing)).not.toContain('let Mack');
    // What came later isn't known yet.
    expect(texts(chapter({ seasons, columns: printed, facts, threads: [story({ closed: { when: { year: 2030, week: 17 }, how: 'retired' } })] }).closing)).toContain('started 3 games here');
  });

  it('adds up a man’s games only when every season of his is still on file', () => {
    const gone = story({ closed: { when: { year: 2032, week: 0 }, how: 'retired' } }), three = [...seasons, season(2032, [9, 8, 0, 1, 1])], told = (...fs: Fact[]): string => texts(chapter({ seasons: three, columns: printed, facts: byId(...fs), threads: [gone] }, 2).closing);
    expect(told(year('p1', 2030, 3), year('p1', 2031, 15))).toContain('He was a sixth-round pick in 2030 and started 18 games here.');
    expect(told(year('p1', 2031, 15))).toContain('He was a sixth-round pick in 2030.');
  });

  it('answers a year’s question with the two counts that settled it', () => {
    const turn = (asks: string, how: string): object => ({ turns: [{ when: { year: 2030, week: 17 }, kind: 'late_pick', asks, answer: { when: { year: 2031, week: 101 }, how, by: [] } }] });
    const told = (asks: string, how: string, facts: Record<string, Fact>, i = 1): string => texts(chapter({ seasons, columns: printed, facts, threads: [story(turn(asks, how))] }, i).closing);
    const seasonsOf = [year('p1', 2030, 12), year('p1', 2031, 2)], kept = (years: number): Fact => about('p1', 2030, 0, 'kept', { years, apy: 12000 });
    expect(told('can_he_keep_it', 'lost_it', byId(...seasonsOf))).toContain('Mack Dunn, a sixth-round pick in 2030, started 2 of 17 games, after 12 the year before.');
    expect(told('was_it_right', 'wrong', byId(kept(2), ...seasonsOf))).toContain('Mack Dunn was kept in 2030 for two years at $12 million a year. He started 14 of its 34 games.');
    expect(told('was_it_right', 'wrong', byId(kept(4), ...seasonsOf))).toContain('He has started 14 of 34 games since.');
    // What the money bought, beside what earned it.
    const paid = byId(year('p1', 2030, 17, { st: 'ry', n: 1638 }), about('p1', 2031, 0, 'kept', { years: 1, apy: 7300 }), about('p2', 2031, 0, 'kept', { years: 2, apy: 9000 }, 0.9), year('p2', 2031, 17), year('p1', 2031, 17, { st: 'ry', n: 644 }));
    expect(told('was_it_right', 'right', paid)).toContain('Mack Dunn was kept in 2031 for one year at $7.3 million. He started all 17 games of it. He had 1,638 rushing yards the year before it, and 644 this year.');
    expect(told('can_he_do_it_again', 'one_year', paid)).toContain('Mack Dunn had 1,638 rushing yards in 2030, and 644 this year.');
    expect(told('is_he_the_same', 'same', byId(year('p1', 2031, 17)))).toContain('Mack Dunn started all 17 games in his first full season after the injury.');
    expect(told('can_he_keep_it', 'never', byId(...seasonsOf))).not.toContain('Dunn');
    expect(told('can_he_keep_it', 'lost_it', byId(...seasonsOf), 0)).not.toContain('Dunn');
  });

  it('sets a man’s year beside the one before, and a season’s two halves side by side', () => {
    const facts = byId(year('p1', 2031, 17, { st: 'ry', n: 1638, rank: 6, prev: 599 }), year('p2', 2031, 17, { st: 'sk', n: 14, rank: 1 }), { ...about('p1', 2031, 101, 'split', { w1: 3, l1: 0, t1: 0, w2: 6, l2: 8, t2: 0 }), players: [] });
    const end = (columns: Column[]): string => texts(chapter({ seasons, facts, columns }, 1).closing);
    expect(end([on(2031, 1, ['p1'])])).toMatch(/ They began 3–0 and went 6–8 from there\. Mack Dunn went from 599 rushing yards to 1,638, sixth in the league\.$/);
    expect(end([])).toMatch(/Theo Ray had 14 sacks, and nobody in the league had more\.$/);
  });

  it('gives the team one paragraph and each man his own', () => {
    expect(paragraphs([item('A.'), item('B.'), item('C.', { players: ['p1'] }), item('D.', { players: ['p2'] }), item('E.', { take: 'k' })])).toEqual(['A. B.', 'C.', 'D.', 'E.']);
  });

  it('owns up to its opinions, quoting what was printed', () => {
    const take = (id: string, right: boolean): Take => ({ id, made: { year: 2030, week: 3 }, kind: 'x', because: [], about: null, test: {}, settled: { when: { year: 2030, week: 9 }, right, by: [] } });
    const columns = [column(2030, 3, item('What Reno is worth', { take: 'k1' }), [item('Reno will win six at most.', { take: 'k1' }), item('Dunn starts by November.', { take: 'k2' })]), column(2030, 10, item('Later.'))];
    expect(texts(chapter({ seasons, columns, takes: [take('k1', false), take('k2', true)] }).closing)).toContain('Two opinions printed here were settled this year: one right, one wrong. From week 3: “Reno will win six at most.” That was wrong.');
    expect(texts(chapter({ seasons, columns: [], takes: [take('k1', false)] }).closing)).not.toContain('opinion');
    // Owned up to in its own column: once is enough.
    expect(texts(chapter({ seasons, columns: [...columns, column(2030, 9, item('I was wrong about Reno.', { take: 'k1' }))], takes: [take('k1', false)] }).closing)).not.toContain('opinion');
  });
});

describe('the book as a file', () => {
  const seasons = [season(2030, [9, 8, 0, 300, 290]), season(2031, [9, 8, 0, 300, 290])];
  const opts = { writer: 'Al <b>' };
  it('stands alone: no script, nothing loaded, every name as text', () => {
    const b = writeBook(source({ title: '<script>alert(1)</script> & "Co"', seasons, columns: [column(2030, 101, item('A <img src=x> day.'))] })), page = bookHtml(b, opts);
    expect(page).not.toMatch(/<script|<img|<link|<[^>]*\bsrc=|https?:|url\(|@import/i);
    expect(page).toContain('&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;Co&quot;');
    expect(page).toContain('By Al &lt;b&gt;');
    expect(page).toContain('After the season');
    for (const c of b.chapters) expect(page.split(`href="#y${c.year}"`).length + page.split(`id="y${c.year}"`).length).toBe(4);
  });
  it('is named for the team and its years', () => {
    expect(bookFileName(writeBook(source({ seasons })))).toBe('harbor-anchors-2030-2031.html');
    expect(bookFileName(writeBook(source({ title: '/../', seasons: seasons.slice(0, 1) })))).toBe('the-book-2030.html');
  });
});

it('opens with the first year the writer covered, and leaves out a man with no name', () => {
  const league = { teams: [{ id: 'me', city: 'Harbor', nickname: 'Anchors' }, { id: 'a', city: 'Reno', nickname: 'Rams' }] } as unknown as Parameters<typeof bookFrom>[1];
  const columns = [1, 2, 3, 4].map((w) => column(2031, w, item('x', { players: ['p1', ...(w < 3 ? ['p2'] : [])] }))), seasons = [2030, 2031, 2032].map((y) => season(y, [9, 8, 0, 1, 1]));
  const read = (nameOf: (id: string) => { first: string; last: string } | null): ReturnType<typeof bookFrom> => bookFrom({ team: 'me', columns: [column(2030, 1, item('y', { players: ['p1'] })), ...columns], facts: [], mind: {}, short: [2032], nameOf }, league, [season(2029, [1, 16, 0, 1, 1]), ...seasons]);
  const b = read(() => ({ first: 'Mack', last: 'Dunn' }));
  expect([b.team, ...b.chapters.map((c) => c.year)]).toEqual(['Harbor Anchors', 2030, 2031, 2032]);
  expect(texts(b.chapters[1]!.opening)).toContain('Mack Dunn, in this book since 2030');
  expect(texts(read(() => null).chapters[1]!.opening)).not.toContain('in this book');
});

it('calls a team by its city, by its full name where two share one', () => {
  expect(shortNames([{ id: '1', city: 'Reno', nickname: 'Rams' }, { id: '2', city: 'Dover', nickname: 'Dogs' }, { id: '3', city: 'Dover', nickname: 'Cats' }, { id: '4', city: '', nickname: 'Owls' }])).toEqual({ 1: 'Reno', 2: 'Dover Dogs', 3: 'Dover Cats', 4: 'Owls' });
});
it('names weeks and rounds', () => {
  const won = [season(2030, [9, 8, 0, 1, 1], 'title'), season(2031, [9, 8, 0, 1, 1], [1, 3, 6])], at = (year: number, week: number): string => weekName({ year, week }, won, 'me');
  expect([at(2030, 0), at(2030, 5), at(2030, 102), at(2031, 101), at(2032, 101)]).toEqual(['before the season', 'week 5', 'the final', 'the semifinals', 'round one of the playoffs']);
  // The year is looked back on in the final's week; a team that wasn't in it reads "after the season".
  expect(at(2031, 102)).toBe('after the season');
  expect(seasonFacts(season(2030, [9, 8, 0, 1, 1]), 'nobody', TEAMS)).toEqual([]);
});
