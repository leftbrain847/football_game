/** A player's page counts the games of the season in progress, and never tells a man who has played that he hasn't. */
import { afterAll, beforeAll, expect, it } from 'vitest';
import { careerPage } from '../../src/client/franchise/career';
import { emptyBox, recordGame } from '../../src/franchise';
import { DEFAULT_KICK_STATS } from '../../src/league/config';
import { newSeason } from '../../src/league';
import { franchiseOf, worldOf } from '../../src/league/saved';
import { checkpointIn, withCheckpoint, type YearCheckpoint } from '../../src/league/store/rewind';
import { smallFranchise } from '../league/fixtures';
import { fakePage } from './fake_dom';

let page: ReturnType<typeof fakePage>;
beforeAll(() => { page = fakePage(); });
afterAll(() => page.restore());

const s0 = smallFranchise(31), men = s0.rosters[s0.league.teams[0]!.id]!.active;
const at = (pos: string): string => men.find((id) => s0.players[id]!.position === pos)!;
const words = (s: typeof s0, id: string): string => careerPage(s, id, { back: () => {}, backLabel: 'Back', following: false, onFollow: () => {} }).textContent!;
const year = s0.clock.year, back = at('RB'), other = at('WR');
const inWeek5 = (y: number): typeof s0 => withCheckpoint(s0, {
  kind: 'year-checkpoint', v: 1, year: y, week: 5, check: 1,
  season: { ...newSeason(s0), year: y, week: 5, players: { [back]: { team: s0.league.teams[0]!.id, gp: 5, line: { ra: 60, ry: 301, rt: 2 } } } },
} as YearCheckpoint);

it('a man with games this season shows them; one with none still has none', () => {
  const s = inWeek5(year);
  expect(words(s, back)).toContain(`This season${year} regular season: 5 games`);
  expect(words(s, back)).toContain('301');
  expect(words(s, back)).not.toContain('No games yet');
  expect(words(s, other)).toContain('No games yet');
});

it('games you played yourself are not called his career beside a longer count', () => {
  const [home, away] = s0.league.teams.map((t) => t.id);
  const played = recordGame(inWeek5(year), { home: home!, away: away!, score: [7, 3], box: { ...emptyBox(), lines: { [back]: { ra: 9, ry: 40 } } } });
  expect(words(played, back)).toContain('Games you played or watched1 game');
  expect(words(played, back)).not.toContain('Career1 game');
});

it('a season already among his finished ones is not told twice, nor is another year’s file this season', () => {
  const w = worldOf(inWeek5(year)), team = s0.league.teams[0]!.id;
  const folded = franchiseOf({ ...w, careers: { ...w.careers, [back]: { gp: 5, seasons: 1, first: year, last: year, line: { ra: 60, ry: 301 }, teams: [team] } } }, s0.userTeamId);
  const kept = withCheckpoint(folded, checkpointIn(inWeek5(year))!);
  expect(words(kept, back)).toContain('League seasons1 season');
  expect(words(kept, back)).not.toContain('This season');
  expect(words(inWeek5(year - 1), back)).not.toContain('This season');
});

// Said of a build that doesn't count them (`DEFAULT_KICK_STATS`, on since 2026-12-31): stated here, as test/client/franchise/kicking.test.ts does.
it('a kicker is told his kicks are not counted, also in a season he made a tackle in', () => {
  const was = DEFAULT_KICK_STATS.enabled;
  DEFAULT_KICK_STATS.enabled = false;
  try {
    const k = at('K'), s = inWeek5(year), cp = checkpointIn(s)!;
    expect(words(s0, k)).toContain('aren’t counted');
    expect(words(s0, k)).not.toContain('No games yet');
    const tackled = withCheckpoint(s, { ...cp, season: { ...cp.season, players: { [k]: { team: s0.league.teams[0]!.id, gp: 1, line: { tk: 1 } } } } });
    expect(words(tackled, k)).toContain('regular season: 1 game');
    expect(words(tackled, k)).toContain('aren’t counted');
  } finally { DEFAULT_KICK_STATS.enabled = was; }
});
