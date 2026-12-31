/**
 * Dev-only page (never built into the app): the writer's book over a small league simmed in the browser, at
 * /football-game/dev/book.html. `?years=4` sims that many seasons, `?chapter=1` opens one. The seasons, records,
 * scores and leaders are the sim's own. The weekly columns are stand-ins (a result a week) until the writer's words
 * are on main.
 */
import { DEFAULT_LEAGUE_SIM_CONFIG, newWorld, startYear, stepYear, type LeagueSeason, type LeagueSimConfig } from '../src/league';
import { generateFranchise } from '../src/franchise';
import { teamName } from '../src/teams';
import { openBook, openChapter } from '../src/client/franchise/book';
import { shortNames, writeBook } from '../src/league/writer/book';
import type { Column } from '../src/league/writer/types';

const SMALL: LeagueSimConfig = {
  ...DEFAULT_LEAGUE_SIM_CONFIG,
  game: { ...DEFAULT_LEAGUE_SIM_CONFIG.game, engine: { clock: { quarterSeconds: 180 } } },
  calendar: { ...DEFAULT_LEAGUE_SIM_CONFIG.calendar, regularSeasonWeeks: 7 },
  schedule: { ...DEFAULT_LEAGUE_SIM_CONFIG.schedule, gamesPerSeason: 6, byeWindow: { first: 2, last: 6 } },
  playoffs: { ...DEFAULT_LEAGUE_SIM_CONFIG.playoffs, perConference: 4, byes: 0 },
};

function results(s: LeagueSeason, team: string, names: Readonly<Record<string, string>>): Column[] {
  const line = (week: number, g: { home: string; away: string; score: [number, number] }): Column[] => {
    if (g.home !== team && g.away !== team) return [];
    const home = g.home === team, us = g.score[home ? 0 : 1], them = g.score[home ? 1 : 0], other = names[home ? g.away : g.home]!;
    return [{ when: { year: s.year, week }, headline: { text: `${us > them ? 'A win' : us < them ? 'A loss' : 'A tie'} ${home ? 'at home to' : 'at'} ${other}`, facts: [], players: [] }, items: [{ text: `${names[team]} ${us}, ${other} ${them}.`, facts: [], players: [] }] }];
  };
  return [...s.games.flatMap((g) => line(g.week, g)), ...s.playoffs.flatMap((g) => line(100 + g.round, g))];
}

function main(): void {
  const q = new URLSearchParams(location.search), years = Number(q.get('years') ?? 4), columns: Column[] = [];
  let w = newWorld(generateFranchise(5, { league: { conferences: 1, divisionsPerConference: 2, teamsPerDivision: 4 } }));
  const teams = w.franchise.league.teams, names = shortNames(teams), team = teams[1]!;
  for (let i = 0; i < years; i++) {
    let j = startYear(w, SMALL), s = j.season;
    while (j.stage !== 'done') { j = stepYear(j); s = j.season; }
    columns.push(...results(s, team.id, names));
    w = j.world!;
  }
  const book = writeBook({ team: team.id, title: teamName(team), teams: names, seasons: w.history, columns, facts: {}, threads: [], takes: [], names: {}, short: new Set() });
  const screen = { book, writer: 'the writer', back: () => {} };
  if (q.has('chapter')) openChapter(screen, Number(q.get('chapter'))); else openBook(screen);
  document.body.dataset['ready'] = '1';
}
main();
