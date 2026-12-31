/** A player's page counts the games of the season in progress, and never tells a man who has played that he hasn't. */
import { afterAll, beforeAll, expect, it } from 'vitest';
import { careerPage } from '../../src/client/franchise/career';
import { emptyBox, recordGame } from '../../src/franchise';
import { newSeason } from '../../src/league';
import { withCheckpoint, type YearCheckpoint } from '../../src/league/store/rewind';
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
  expect(words(s, back)).toContain(`This season5 games in ${year}`);
  expect(words(s, back)).toContain('301');
  expect(words(s, back)).not.toContain('No games yet');
  expect(words(s, other)).toContain('No games yet');
});

it('games you played yourself are not called his career beside a longer count', () => {
  const [home, away] = s0.league.teams.map((t) => t.id);
  const played = recordGame(inWeek5(year), { home: home!, away: away!, score: [7, 3], box: { ...emptyBox(), lines: { [back]: { ra: 9, ry: 40 } } } });
  expect(words(played, back)).toContain('Games you played1 game');
  expect(words(played, back)).not.toContain('Career1 game');
});

it('last season’s file is not this season, and a kicker is told his kicks are not counted', () => {
  expect(words(inWeek5(year - 1), back)).not.toContain('This season');
  expect(words(s0, at('K'))).toContain('aren’t counted');
  expect(words(s0, at('K'))).not.toContain('No games yet');
});
