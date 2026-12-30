import { describe, expect, it } from 'vitest';
import { generateFranchise } from '../../../src/franchise';
import { pairsOf } from '../../../src/league/writer/pairs';
import { rootOf, type FactsWorld } from '../../../src/league/writer/facts';
import { emptyPress, writeColumn } from '../../../src/league/writer/column';
import { emptyStoryBook, followStories, type Story } from '../../../src/league/writer/threads';
import { noTakes, takesThrough } from '../../../src/league/writer/takes';
import type { Column, Fact } from '../../../src/league/writer/types';
import { FACTS_FIXTURE } from './facts_fixture';

/** Where one part of the writer meets the next, on three real seasons of two teams. */
type Team = keyof typeof FACTS_FIXTURE;
function columnsOf(team: Team, city: string, change: (f: Fact) => Fact = (f) => f, seen: (f: Fact) => boolean = () => true): { facts: Fact[]; columns: Column[] } {
  const facts = FACTS_FIXTURE[team].filter(seen).map(change), columns: Column[] = [];
  let press = emptyPress(), book = emptyStoryBook(), past: Fact[] = [];
  for (const at of new Set(facts.map((f) => `${f.when.year}.${f.when.week}`))) {
    const now = facts.filter((f) => `${f.when.year}.${f.when.week}` === at), when = now[0]!.when;
    past = [...past, ...now];
    book = followStories(book, now);
    const r = writeColumn({ when, city, facts: now, past, seed: 11, book }, press);
    press = r.press;
    if (r.column) columns.push(r.column);
  }
  return { facts, columns };
}
const TEAMS = [['chicago_downbursts', 'Chicago'], ['des_moines_polestars', 'Des Moines']] as const;

describe('the writer, where its parts meet', () => {
  it('a headline is about something under it, and a week with a game says what came of it or what a man did', () => {
    for (const [team, city] of TEAMS) {
      const { facts, columns } = columnsOf(team, city), games = new Set(facts.filter((f) => f.kind === 'game').map((f) => `${f.when.year}.${f.when.week}`));
      for (const c of columns) {
        const under = new Set(c.items.flatMap((i) => i.facts)), at = `${c.when.year}.${c.when.week}: ${c.headline.text}`;
        // "3–0, then 3–11" is said under it as well.
        const halves = /^([\d–]+), then [\d–]+$/.exec(c.headline.text);
        if (halves) expect(c.items[0]!.text).toContain(halves[1]!);
        // No game is told twice in one item: "the last time" and "in the playoffs" may be the same one.
        for (const i of c.items) for (const [score, n] of Object.entries((i.text.match(/\d+–\d+/g) ?? []).reduce<Record<string, number>>((a, x) => ({ ...a, [x]: (a[x] ?? 0) + 1 }), {}))) if (/ playoffs/.test(i.text)) expect(n, `${score} in ${i.text}`).toBe(1);
        if (c.items.length) expect(c.headline.facts.some((f) => under.has(f)), at).toBe(true);
        else expect(games.has(`${c.when.year}.${c.when.week}`), at).toBe(false);
      }
    }
  });

  it('a writer who came late sums up nobody he did not see from the start', () => {
    let left = 0;
    for (const [team, city] of TEAMS) {
      const years = [...new Set(FACTS_FIXTURE[team].map((f) => f.when.year))].sort(), from = years[1]!;
      const { columns } = columnsOf(team, city, (f) => f, (f) => f.when.year > from || (f.when.year === from && f.when.week > 0));
      const byId = new Map(FACTS_FIXTURE[team].map((f) => [f.id, f]));
      for (const i of columns.flatMap((c) => c.items)) {
        const f = i.facts.map((id) => byId.get(id)!).find((x) => x.kind === 'retired' || x.kind === 'left');
        if (!f || Number(f.data['joined'] ?? 0) >= from) continue;
        left++;
        expect(i.text).not.toMatch(/ here he had |here, over |[Bb]est year here|best day|day to remember|starter here for/);
      }
    }
    expect(left).toBeGreaterThan(0);
  });

  it('a man who goes in the middle of a season gets no total: this year\'s games are in no line yet', () => {
    const f = (year: number, week: number, kind: string, data: Fact['data'], who = ['m']): Fact => ({ id: `${year}.${week}.${kind}`, when: { year, week }, kind, team: 't', players: who, data: who.length ? { name: 'Sam Reed', pos: 'RB', age: 27, how: 'signed', joined: 2039, seasons: year - 2039, ...data } : data, weight: 0.8 });
    const past = [2039, 2040, 2041].flatMap((y) => [f(y, 1, 'game', { us: 20, them: 10, won: true, w: 1, l: 0, t: 0, vsName: 'Reno' }, []), f(y, 104, 'season', { w: 1, l: 0, t: 0 }, []), f(y, 104, 'player_season', { st: 'ry', n: 800, starts: 1, games: 1, of: 1 })]);
    const goes = (year: number, week: number): string => {
      const left = f(year, week, 'left', { way: 'traded', toName: 'Reno' }), when = left.when;
      const story = { id: 's', kind: 'the_star', player: 'm', men: ['m'], opened: { year: 2041, week: 104 }, beats: past.map((x) => x.id), asks: 'how_long', said: null, owed: null, asked: false, closed: { when, how: 'traded' }, turns: [{ when: { year: 2041, week: 104 }, kind: 'the_star', asks: 'how_long', answer: null }] } as unknown as Story;
      return writeColumn({ when, city: 'Boise', facts: [left], past: [...past, left], seed: 1, book: { stories: [story], table: [{ story: 's', why: 'closed', facts: [left.id], since: when }] } }, emptyPress()).column!.items.map((i) => i.text).join(' ');
    };
    expect(goes(2042, 0)).toContain('2,400 rushing yards');
    expect(goes(2042, 9)).toContain('Reed');
    expect(goes(2042, 9)).not.toMatch(/2,400|day to remember|best day/);
  });

  it('says how long the playoffs were missed only when he saw all of it, and a best of the year only of a man who was here all year', () => {
    const f = (when: Fact['when'], kind: string, data: Fact['data'], who: string[] = []): Fact => ({ id: `${when.year}.${when.week}.${kind}.${who}`, when, kind, team: 't', players: who, data, weight: 0.7 });
    const missed = (year: number, more: Fact['data']): Fact => f({ year, week: 18 }, 'playoffs', { made: false, w: 5, l: 12, t: 0, ...more });
    const run = [missed(2040, {}), missed(2041, {})], now = (more: Fact['data']): Fact => missed(2042, more);
    expect(pairsOf(now({ before: 9, lastPlayoffs: 2039 }), run).raw['dryNow']).toBe(3);
    expect(pairsOf(now({ before: 9, lastPlayoffs: 2033 }), run).raw['dryNow']).toBeUndefined();
    expect(pairsOf(now({ before: 2 }), run).raw['dryNow']).toBe(3);
    const games = Array.from({ length: 9 }, (_, i) => f({ year: 2042, week: i + 1 }, 'game', { us: 20, them: 10, won: true, w: i + 1, l: 0, t: 0 })), day = (week: number, yards: number): Fact => f({ year: 2042, week }, 'big_game', { name: 'Sam Reed', pos: 'RB', how: 'traded', joined: 2042, st: 'ry', n: yards }, ['m']);
    const past = [...games, day(7, 105), day(9, 130)], came = (week: number): Fact => f({ year: 2042, week }, 'traded_for', { name: 'Sam Reed', joined: 2042 }, ['m']);
    expect(pairsOf(day(9, 130), [came(0), ...past]).raw).toMatchObject({ yearHigh: 105, times: 2 });
    for (const k of ['yearHigh', 'times']) expect(pairsOf(day(9, 130), [came(6), ...past]).raw[k]).toBeUndefined();
  });

  it('a short absence is not news in the column about the title either', () => {
    const [team, city] = TEAMS[1], won = FACTS_FIXTURE[team].find((f) => f.kind === 'champion')!.when, hurt = new Set<string>();
    const { columns } = columnsOf(team, city, (f) => {
      if (f.when.year !== won.year || f.when.week !== won.week || (f.kind !== 'big_game' && f.kind !== 'player_season')) return f;
      hurt.add(f.id);
      return { ...f, kind: 'injury', weight: 1, data: { ...f.data, weeks: 2, seasonEnding: false, what: 'hamstring strain' } };
    });
    expect(hurt.size).toBeGreaterThan(0);
    const c = columns.find((x) => x.when.year === won.year && x.when.week === won.week)!;
    for (const i of [c.headline, ...c.items]) expect(i.facts.some((f) => hurt.has(f)), i.text).toBe(false);
  });

  it('a hot start is only doubted in the number his year is told by', () => {
    const at = (week: number): Fact['when'] => ({ year: 2028, week }), big = (week: number, st: string): Fact => ({ id: `b${week}`, when: at(week), kind: 'big_game', team: 't', players: ['m'], data: { name: 'Sam Reed', pos: 'RB', age: 25, st, n: 140 }, weight: 0.8 });
    const kinds = (st: string): string[] => takesThrough(noTakes(), [big(1, st), big(3, st)], at(4), 't', 3).takes.map((t) => t.kind);
    expect(kinds('ry')).toEqual(['hot_start']);
    expect(kinds('cy')).toEqual([]);
  });

  it('a short absence is not news once the season is over', () => {
    for (const [team, city] of TEAMS) {
      // Every last week of a season that ends there, with a man hurt for a week.
      const out = new Set(FACTS_FIXTURE[team].filter((f) => f.kind === 'playoffs' && f.data['made'] === false).map((f) => `${f.when.year}.${f.when.week}`));
      const { facts, columns } = columnsOf(team, city, (f) => (f.kind === 'big_game' && out.has(`${f.when.year}.${f.when.week}`) ? { ...f, kind: 'injury', weight: 1, data: { ...f.data, weeks: 1, seasonEnding: false, what: 'hamstring strain' } } : f));
      const hurt = new Set(facts.filter((f) => f.kind === 'injury' && out.has(`${f.when.year}.${f.when.week}`) && f.data['seasonEnding'] === false).map((f) => f.id));
      for (const c of columns) for (const i of c.items) expect(i.facts.some((f) => hurt.has(f)), i.text).toBe(false);
    }
  });

  it('an opinion that ran is answered in print when it is settled, unless three are at once', () => {
    let answered = 0;
    for (const [team, city] of TEAMS) for (const seed of [1, 2, 3, 4]) {
      const facts = FACTS_FIXTURE[team];
      let press = emptyPress(), book = emptyStoryBook(), mind = noTakes(), past: Fact[] = [];
      for (const at of new Set(facts.map((f) => `${f.when.year}.${f.when.week}`))) {
        const now = facts.filter((f) => `${f.when.year}.${f.when.week}` === at), when = now[0]!.when, ran = press.said;
        past = [...past, ...now];
        book = followStories(book, now);
        const { takes, through } = takesThrough(mind, past, when, team, seed), r = writeColumn({ when, city, facts: now, past, seed, book, takes }, press);
        const due = takes.filter((t) => t.settled && `${t.settled.when.year}.${t.settled.when.week}` === at && ran[t.id]);
        if (due.length < 3) for (const t of due) { answered++; expect(r.column?.items.some((i) => i.take === t.id && i.text.includes(ran[t.id]!.line)), `${team} ${at} ${t.id}`).toBe(true); }
        press = r.press;
        mind = { takes: takes.filter((t) => t.settled || press.said[t.id]), through };
      }
    }
    expect(answered).toBeGreaterThan(8);
  });

  it('a man who signed back in the same summer never left: how he came is what it was', () => {
    const f = generateFranchise(3, { league: { conferences: 1, divisionsPerConference: 2, teamsPerDivision: 2 } }), team = f.league.teams[0]!.id, p = f.players[f.rosters[team]!.active[0]!]!, year = f.clock.year;
    const world = (rows: unknown[]): FactsWorld => ({ franchise: f, history: [{ year: year - 1 }], hall: [], careers: { [p.id]: { gp: 17, seasons: 1, first: year - 1, last: year - 1, line: {}, teams: [team] } }, ledger: { tx: [{ year, rows }], depth: [] } }) as unknown as FactsWorld;
    const expired = [0, 4, p.id, '', team, 0, 0, 0, 0], signed = [0, 1, p.id, team, '', 1000, 1, 0, 0];
    expect(rootOf(world([expired, signed]), team, p)).toEqual({ how: 'here', joined: year - 1 });
    expect(rootOf(world([signed]), team, p)).toEqual({ how: 'signed', joined: year });
  });
});
