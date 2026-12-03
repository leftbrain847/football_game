import { generateFranchise, type FranchiseState } from '../../src/franchise';
import { DEFAULT_LEAGUE_SIM_CONFIG, type LeagueSimConfig } from '../../src/league';

/** A small, fast league for tests: 8 teams in 2 divisions, 6 games in 7 weeks, 1-minute quarters, 4 playoff teams. */
export const SMALL: LeagueSimConfig = {
  ...DEFAULT_LEAGUE_SIM_CONFIG,
  game: { ...DEFAULT_LEAGUE_SIM_CONFIG.game, engine: { clock: { quarterSeconds: 60 } } },
  calendar: { ...DEFAULT_LEAGUE_SIM_CONFIG.calendar, regularSeasonWeeks: 7 },
  schedule: { ...DEFAULT_LEAGUE_SIM_CONFIG.schedule, gamesPerSeason: 6, byeWindow: { first: 2, last: 6 } },
  playoffs: { ...DEFAULT_LEAGUE_SIM_CONFIG.playoffs, perConference: 4, byes: 0 },
};

export const smallFranchise = (seed = 11): FranchiseState => generateFranchise(seed, { league: { conferences: 1, divisionsPerConference: 2, teamsPerDivision: 4 } });
