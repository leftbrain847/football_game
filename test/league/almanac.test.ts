import { beforeAll, describe, expect, it } from 'vitest';
import { generateFranchise, migrateFranchise, readSave, writeSave, type FranchiseState } from '../../src/franchise';
import {
  DEFAULT_ALMANAC_CONFIG, copycats, diversity, franchiseOf, hallRows, honoursOf, leagueFor, leagueOf, loreRows, playsOfTheYear, rankRecords, recordText, roundLabel, seasonNotes,
  seasonPage, seasonRows, simYear, startYear, stepYear, styleRows, worldOf, yearProgress, type LeagueWorld, type SeasonSummary,
} from '../../src/league';
import { SMALL } from './fixtures';
import { quickLearn } from './quick_learn';
import { loreRow } from '../../src/league';
import { playRowOf } from '../../src/client/league/play_link';

// The tiniest league that still has divisions: 4 teams, 3 games, 2 make the playoffs.
const TINY = quickLearn({ ...SMALL, calendar: { ...SMALL.calendar, regularSeasonWeeks: 4 }, schedule: { ...SMALL.schedule, gamesPerSeason: 3, byeWindow: { first: 2, last: 3 } }, playoffs: { ...SMALL.playoffs, perConference: 2 } });
const mine = (): FranchiseState => {
  const f = generateFranchise(21, { league: { conferences: 1, divisionsPerConference: 2, teamsPerDivision: 2 } });
  return { ...f, userTeamId: f.league.teams[0]!.id };
};

const runYear = (w: LeagueWorld): LeagueWorld => {
  let j = startYear(w, TINY), last = -1;
  while (j.stage !== 'done') {
    const p = yearProgress(j).share;
    expect(p).toBeGreaterThanOrEqual(last);
    last = p;
    j = stepYear(j);
  }
  expect(yearProgress(j).share).toBe(1);
  return j.world!;
};

describe('the league in the franchise save', () => {
  it('a version 4 save migrates to no league; the first sim starts an adaptive one', () => {
    const f = mine(), v4 = { ...f, version: 4, extra: { explore: { views: [] }, career: { games: [], players: {}, follow: [] }, draft: null } };
    const m = migrateFranchise(JSON.parse(JSON.stringify(v4))) as FranchiseState;
    expect(m.extra?.['league']).toBeNull();
    expect(leagueOf(m)).toBeNull();
    const w = worldOf(m);
    expect(w.adapt).not.toBeNull();
    expect(w.franchise.userTeamId).toBeNull();
    expect(w.history).toEqual([]);
  });

  it('leagueFor leaves the franchise alone (a rule change before the first season)', () => {
    const f = mine(), l = leagueFor(f);
    expect(l.kind).toBe('league-world');
    expect(f.extra?.['league']).toBeUndefined();
    expect(Object.keys(l)).not.toContain('franchise');
  });
});

describe('simming in steps', () => {
  it('steps one game at a time to exactly the world simYear gives, and the save keeps it', () => {
    const f = mine(), w = worldOf(f);
    const stepped = runYear(w), straight = simYear(w, TINY);
    expect(stepped).toEqual(straight);
    const back = franchiseOf(stepped, f.userTeamId);
    expect(back.userTeamId).toBe(f.userTeamId);
    expect(back.clock.year).toBe(f.clock.year + 1);
    const r = readSave(writeSave(back, 'Mine', '2026-12-03T00:00:00Z'));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(leagueOf(r.state)?.history).toEqual(stepped.history);
    // Reopened, the world is the one that was saved (the franchise's own league is never copied inside it).
    const again = worldOf(r.state);
    expect(again.history).toEqual(stepped.history);
    expect(again.franchise.extra?.['league']).toBeNull();
    expect(again.franchise.players).toEqual(stepped.franchise.players);
  }, 120_000);
});

describe('the almanac', () => {
  let w: LeagueWorld;
  beforeAll(() => { w = worldOf(mine()); for (let i = 0; i < 3; i++) w = simYear(w, TINY); }, 300_000);

  it('lists every season newest first, with its champion, best record and leaders', () => {
    const rows = seasonRows(w);
    expect(rows.map((r) => r.year)).toEqual([...w.history].reverse().map((h) => h.year));
    for (const r of rows) {
      expect(r.champion).not.toBeNull();
      expect(r.final).toMatch(/^beat .+ \d+–\d+/);
      expect(r.best?.record).toMatch(/^\d+–\d+/);
      expect(r.leaders.length).toBeGreaterThan(0);
    }
  });

  it("a season's page: every team in the standings once, a bracket ending in the final, boards, injuries and notes", () => {
    const h = w.history[1]!, p = seasonPage(w, h.year)!;
    expect(p.standings.flatMap((g) => g.rows.map((r) => r.team.id)).sort()).toEqual(Object.keys(h.records).sort());
    expect(p.bracket[p.bracket.length - 1]!.label).toBe('Final');
    expect(p.bracket[p.bracket.length - 1]!.games[0]!.winner).toBe(h.champion);
    expect(p.boards[0]!.rows.length).toBeGreaterThan(0);
    expect(p.injuries?.league.n).toBe(h.injuries?.league.n);
    expect(p.notes.some((n) => n.includes(p.champion!.name))).toBe(true);
    expect(seasonPage(w, 1)).toBeNull();
  });

  it('the lore: plays with their inventor, spread and points-added trend; a play of the year each season', () => {
    const lore = loreRows(w);
    expect(lore.length).toBeGreaterThan(0);
    for (let i = 1; i < lore.length; i++) expect(lore[i - 1]!.peakTeams).toBeGreaterThanOrEqual(lore[i]!.peakTeams);
    const base = lore.find((l) => l.by === null)!;
    expect(base.trend.length).toBeGreaterThan(0);
    for (const p of base.trend) expect(p.teams).toBeLessThanOrEqual(4);
    const poy = playsOfTheYear(w);
    expect(poy.length).toBe(w.history.length);
    for (const p of poy) expect(p.name).not.toBe('');
    expect(copycats(w).spread).toBeGreaterThanOrEqual(0);
  });

  it('play links: every play named on a page carries the id its page opens by, and the id resolves to that play', () => {
    const f = franchiseOf(w, null);
    // Every play the lore has resolves, top of the list or not, to the same row the Plays tab shows.
    const lore = loreRows(w, { ...DEFAULT_ALMANAC_CONFIG, loreShown: 1e9 });
    expect(lore.length).toBe(Object.keys(w.adapt!.lore).length);
    for (const r of lore) {
      expect(loreRow(w, r.id)).toEqual(r);
      expect(playRowOf(f, r.id)).toEqual(r);
      if (r.fromId) expect(loreRow(w, r.fromId)!.name).toBe(r.from);
    }
    expect(loreRow(w, 'no-such-play')).toBeNull();
    expect(playRowOf(f, 'no-such-play')).toBeNull();
    expect(playRowOf(f, lore[0]!.id)).not.toBeNull();
    expect(loreRow({ ...w, adapt: null }, lore[0]!.id)).toBeNull();
    // Plays of the year, the fastest copycat, each staff's signature and a season's new plays name plays by id.
    for (const p of playsOfTheYear(w)) if (w.adapt!.lore[p.id]) expect(playRowOf(f, p.id)!.name).toBe(p.name);
    const fast = copycats(w).fastest;
    if (fast) expect(playRowOf(f, fast.id)!.name).toBe(fast.name);
    for (const s of styleRows(w)) if (s.signatureId && w.adapt!.lore[s.signatureId]) expect(playRowOf(f, s.signatureId)!.name).toBe(s.signature);
    for (const h of w.history) {
      const np = seasonPage(w, h.year)!.newPlays;
      expect(np.map((x) => x.id)).toEqual((h.adapt?.born ?? []).filter((id) => w.adapt!.lore[id]));
      for (const x of np) expect(playRowOf(f, x.id)!.name).toBe(x.name);
    }
  });

  it('styles: every staff in words, and the league variety each season', () => {
    const s = styleRows(w);
    expect(s.length).toBe(4);
    for (const r of s) { expect(r.words).toHaveLength(4); expect(r.book).toBeGreaterThan(0); }
    const d = diversity(w);
    expect(d.map((x) => x.year)).toEqual(w.history.map((h) => h.year));
    for (const x of d) { expect(x.overlap).toBeGreaterThanOrEqual(0); expect(x.overlap).toBeLessThanOrEqual(1); }
  });

  it('a league without staffs has no lore or styles', () => {
    const plain = { ...w, adapt: null };
    expect(loreRows(plain)).toEqual([]);
    expect(styleRows(plain)).toEqual([]);
    expect(copycats(plain)).toEqual({ spread: 0, meanYears: null, fastest: null });
  });
});

describe('almanac words', () => {
  const summary = (year: number, champion: string, leaders: SeasonSummary['leaders'] = {}): SeasonSummary => ({
    year, champion, runnerUp: 'b', records: { a: [10, 3, 0, 300, 200, 50], b: [12, 1, 0, 350, 150, 40] }, playoffs: [{ r: 1, h: 'b', a: champion, s: [10, 20], ot: false }],
    averages: { points: 0, plays: 0, runShare: 0, ypc: 0, compPct: 0, ypa: 0, sacks: 0, ints: 0, brokenTackles: 0 }, leaders, archetypes: {},
    tape: { plays: {}, defense: {}, carriers: {}, teams: {}, matchups: {}, sits: {}, defSits: {}, ep: {} }, rules: {}, moves: { retired: 1, drafted: 2, trades: 0 },
  });
  const src = (history: SeasonSummary[]) => ({ franchise: { league: { teams: [], conferences: [] } as unknown as FranchiseState['league'] }, history, hall: [], adapt: null });

  it('records, rounds and ranking', () => {
    expect(recordText([11, 5, 1])).toBe('11–5–1');
    expect(recordText([12, 5, 0])).toBe('12–5');
    expect([1, 2, 3].map((r) => roundLabel(r, 3))).toEqual(['Quarterfinals', 'Semifinals', 'Final']);
    expect(rankRecords({ a: [10, 3, 0, 300, 200, 50], b: [12, 1, 0, 350, 150, 40] }, ['a', 'b'])).toEqual(['b', 'a']);
  });

  it('titles, streaks, the best record that lost, and league records', () => {
    const lead = (v: number) => ({ ry: [{ id: 'p1', name: 'Cartavious Jeffrey', pos: 'RB' as const, team: 'a', value: v, gp: 17 }] });
    const h = [summary(2030, 'a', lead(1000)), summary(2031, 'a', lead(1100)), summary(2032, 'a', lead(1500))];
    expect(seasonNotes(src(h), 2030)[0]).toBe('a won their first title.');
    expect(seasonNotes(src(h), 2031)[0]).toBe('a won it back to back.');
    expect(seasonNotes(src(h), 2032)[0]).toBe('a won it 3 years running.');
    expect(seasonNotes(src(h), 2032)[1]).toBe('b had the best record (12–1) but went out in the final.');
    expect(seasonNotes(src(h), 2032)).toContain('Cartavious Jeffrey set a league record: 1,500 rushing yards.');
    expect(seasonNotes(src(h), 2031).some((n) => n.includes('league record'))).toBe(false);
    expect(honoursOf(h, 'p1')).toEqual(['Led the league in rushing 3 times (2030, 2031, 2032)']);
    const hall = hallRows({ ...src(h), hall: [{ id: 'p1', name: 'Cartavious Jeffrey', pos: 'RB', first: 2030, last: 2032, gp: 51, line: { ry: 3600 }, teams: ['a'] }] });
    expect(hall[0]).toMatchObject({ years: '2030–2032', honours: ['Led the league in rushing 3 times (2030, 2031, 2032)'] });
  });
});
