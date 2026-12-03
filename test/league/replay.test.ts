import { describe, expect, it } from 'vitest';
import { generateFranchise } from '../../src/franchise';
import { newWorld, setRules, simYears, type LeagueWorld } from '../../src/league';
import { SMALL } from './fixtures';

// The tiniest league that still has divisions: 4 teams, 3 games, 2 make the playoffs.
const TINY = { ...SMALL, calendar: { ...SMALL.calendar, regularSeasonWeeks: 4 }, schedule: { ...SMALL.schedule, gamesPerSeason: 3, byeWindow: { first: 2, last: 3 } }, playoffs: { ...SMALL.playoffs, perConference: 2 } };
const start = (): LeagueWorld => newWorld(generateFranchise(21, { league: { conferences: 1, divisionsPerConference: 2, teamsPerDivision: 2 } }));

describe('a league that runs itself is deterministic', () => {
  it('10 seasons straight = 5 seasons, saved as JSON, reloaded, then 5 more', () => {
    const straight = simYears(start(), 10, TINY);
    const half = JSON.parse(JSON.stringify(simYears(start(), 5, TINY))) as LeagueWorld;
    const resumed = simYears(half, 5, TINY);
    expect(resumed.history).toEqual(straight.history);
    expect(resumed.franchise).toEqual(straight.franchise);
    expect(straight.history.map((h) => h.year)).toEqual([...Array(10)].map((_, i) => straight.history[0]!.year + i));
  }, 300_000);
  it('a rule change takes from the next season on and is written into the history', () => {
    const w = simYears(setRules(start(), { sport: { series: { downsPerSeries: 3 } } }), 1, TINY);
    expect(w.history[0]!.rules).toEqual({ sport: { series: { downsPerSeries: 3 } } });
  }, 60_000);
});
