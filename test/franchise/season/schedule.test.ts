import { describe, expect, it } from 'vitest';
import { generateLeague } from '../../../src/teams';
import { DEFAULT_CALENDAR, deriveSeed } from '../../../src/franchise';
import { DEFAULT_SCHEDULE_CONFIG, byeWindowOf, gamesPerTeam, generateSchedule, teamGames, teamPlaces, weekGames, type Schedule } from '../../../src/franchise/season';

const league = generateLeague(7);
const seasons = [2027, 2028, 2029, 2030].map((year) => generateSchedule({ league, year, seed: deriveSeed(42, 'schedule', year) }));
const key = (a: string, b: string): string => [a, b].sort().join('|');

/** Every hard rule a schedule keeps, whatever the league shape. */
function checkValid(s: Schedule, lg = league): void {
  const ids = lg.teams.map((t) => t.id);
  for (const id of ids) {
    const games = teamGames(s, id);
    expect(games.length).toBe(s.gamesPerTeam);
    const weeks = games.map((g) => g.week);
    expect(new Set(weeks).size).toBe(weeks.length); // never twice in a week
    expect(s.byes[id]!.length).toBe(s.weeks - s.gamesPerTeam);
    for (const b of s.byes[id]!) expect(weeks).not.toContain(b);
    const home = games.filter((g) => g.home === id).length;
    expect(Math.abs(home - (games.length - home))).toBeLessThanOrEqual(1);
  }
  for (const g of s.games) {
    expect(g.home).not.toBe(g.away);
    expect(g.week).toBeGreaterThanOrEqual(1);
    expect(g.week).toBeLessThanOrEqual(s.weeks);
  }
  expect(new Set(s.games.map((g) => g.id)).size).toBe(s.games.length);
}

describe('schedule: the default league', () => {
  it('every team plays the configured games, at most one a week, home and away within one', () => {
    for (const s of seasons) {
      expect(s.gamesPerTeam).toBe(DEFAULT_SCHEDULE_CONFIG.gamesPerSeason);
      expect(s.weeks).toBe(DEFAULT_CALENDAR.regularSeasonWeeks);
      checkValid(s);
    }
  });

  it('division rivals meet twice, once at each place', () => {
    const places = teamPlaces(league);
    for (const s of seasons) {
      expect(s.divisionMeetings).toBe(2);
      for (const a of places) for (const b of places) {
        if (a.id >= b.id || a.division !== b.division) continue;
        const games = s.games.filter((g) => key(g.home, g.away) === key(a.id, b.id));
        expect(games.length).toBe(2);
        expect(games.filter((g) => g.home === a.id).length).toBe(1);
        expect(games.every((g) => g.kind === 'division')).toBe(true);
      }
    }
  });

  it('teams outside the division meet at most once, and conference games outnumber the rest', () => {
    for (const s of seasons) {
      const seen = new Map<string, number>();
      for (const g of s.games) if (g.kind !== 'division') seen.set(key(g.home, g.away), (seen.get(key(g.home, g.away)) ?? 0) + 1);
      expect(Math.max(...seen.values())).toBe(1);
      const conf = s.games.filter((g) => g.kind === 'conference').length, inter = s.games.filter((g) => g.kind === 'interconference').length;
      expect(conf).toBeGreaterThan(inter);
      expect(inter).toBeGreaterThan(0);
    }
  });

  it('byes fall in the window, one a team, no more than the cap in a week', () => {
    const { first, last } = DEFAULT_SCHEDULE_CONFIG.byeWindow;
    for (const s of seasons) {
      for (const ws of Object.values(s.byes)) for (const w of ws) { expect(w).toBeGreaterThanOrEqual(first); expect(w).toBeLessThanOrEqual(last); }
      for (let w = 1; w <= s.weeks; w++) {
        const off = league.teams.length - 2 * weekGames(s, w).length;
        expect(off).toBeLessThanOrEqual(DEFAULT_SCHEDULE_CONFIG.maxByesPerWeek);
        expect(off).toBe(Object.values(s.byes).filter((ws) => ws.includes(w)).length);
      }
    }
  });

  it('division rematches are spaced out (at most a couple short of the gap a season)', () => {
    for (const s of seasons) {
      const at = new Map<string, number[]>();
      for (const g of s.games) at.set(key(g.home, g.away), [...(at.get(key(g.home, g.away)) ?? []), g.week]);
      const short = [...at.values()].filter((w) => w.length > 1 && w[1]! - w[0]! < DEFAULT_SCHEDULE_CONFIG.minRematchGap).length;
      expect(short).toBeLessThanOrEqual(3);
      for (const w of at.values()) if (w.length > 1) expect(w[1]! - w[0]!).toBeGreaterThanOrEqual(1);
    }
  });

  it('is deterministic per seed, and opponents rotate from year to year', () => {
    expect(generateSchedule({ league, year: 2027, seed: deriveSeed(42, 'schedule', 2027) })).toEqual(seasons[0]);
    const team = league.teams[0]!.id;
    const opp = (s: Schedule): string => teamGames(s, team).filter((g) => g.kind !== 'division').map((g) => (g.home === team ? g.away : g.home)).sort().join();
    expect(new Set(seasons.map(opp)).size).toBe(seasons.length);
    expect(generateSchedule({ league, year: 2027, seed: 1 })).not.toEqual(seasons[0]);
  });

  it('generates a season fast enough for a phone', () => {
    const t = performance.now();
    generateSchedule({ league, year: 2031, seed: 9 });
    expect(performance.now() - t).toBeLessThan(1500);
  });
});

describe('schedule: other league shapes and configs', () => {
  it('clamps the games to what the weeks and an odd league allow', () => {
    expect(gamesPerTeam(32, 18, 17)).toBe(17);
    expect(gamesPerTeam(32, 18, 30)).toBe(18);
    expect(gamesPerTeam(9, 18, 17)).toBe(16); // someone sits every week; n × games stays even
    expect(gamesPerTeam(1, 18, 17)).toBe(0);
    expect(byeWindowOf(9, 18, 16)).toEqual({ first: 1, last: 18 });
    expect(byeWindowOf(32, 18, 17)).toEqual(DEFAULT_SCHEDULE_CONFIG.byeWindow);
  });

  it.each([
    [1, 1, 4], [1, 2, 3], [2, 2, 3], [1, 3, 3], [1, 1, 5], [2, 2, 4], [4, 4, 2], [3, 3, 3],
  ])('%i conferences × %i divisions × %i teams: a valid schedule', (conferences, divisionsPerConference, teamsPerDivision) => {
    const lg = generateLeague(3, { conferences, divisionsPerConference, teamsPerDivision });
    const s = generateSchedule({ league: lg, year: 2027, seed: 5 });
    checkValid(s, lg);
    expect(s.gamesPerTeam).toBeGreaterThan(0);
  });

  it('honours games per season, division meetings and the bye window from the config', () => {
    const config = { ...DEFAULT_SCHEDULE_CONFIG, gamesPerSeason: 14, divisionMeetings: 1, byeWindow: { first: 3, last: 16 } };
    const s = generateSchedule({ league, year: 2027, seed: 5, config });
    checkValid(s);
    expect(s.gamesPerTeam).toBe(14);
    expect(s.divisionMeetings).toBe(1);
    for (const ws of Object.values(s.byes)) { expect(ws.length).toBe(4); for (const w of ws) expect(w >= 3 && w <= 16).toBe(true); }
    const short = generateSchedule({ league, year: 2027, seed: 5, calendar: { ...DEFAULT_CALENDAR, regularSeasonWeeks: 10 }, config: { ...config, gamesPerSeason: 10, byeWindow: { first: 1, last: 10 } } });
    checkValid(short);
    expect(short.gamesPerTeam).toBe(10);
  });
});
