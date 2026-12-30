import { describe, expect, it } from 'vitest';
import { generateFranchise } from '../../../src/franchise';
import { rootOf, type FactsWorld } from '../../../src/league/writer/facts';
import { emptyPress, writeColumn } from '../../../src/league/writer/column';
import { emptyStoryBook, followStories } from '../../../src/league/writer/threads';
import { noTakes, takesThrough } from '../../../src/league/writer/takes';
import type { Column, Fact } from '../../../src/league/writer/types';
import { FACTS_FIXTURE } from './facts_fixture';

/** Where one part of the writer meets the next, on three real seasons of two teams. */
type Team = keyof typeof FACTS_FIXTURE;
function columnsOf(team: Team, city: string, change: (f: Fact) => Fact = (f) => f): { facts: Fact[]; columns: Column[] } {
  const facts = FACTS_FIXTURE[team].map(change), columns: Column[] = [];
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
        if (c.items.length) expect(c.headline.facts.some((f) => under.has(f)), at).toBe(true);
        else expect(games.has(`${c.when.year}.${c.when.week}`), at).toBe(false);
      }
    }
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
