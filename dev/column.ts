/**
 * Dev-only page (never built into the app): the writer's page over a small new league, with the shell's bar, served by
 * `vite` at /football-game/dev/column.html. The lines are SAMPLES written by hand to judge the page by, not the
 * writer's: no game here was played. `?view=story` opens a man's story, `?view=quiet` an honest short week.
 */
import { fullName, generateFranchise, type FranchiseState, type PlayerId } from '../src/franchise';
import type { Column, Item } from '../src/league/writer/types';
import { teamName } from '../src/teams';
import { careerPage } from '../src/client/franchise/career';
import { columnSection, storyPage } from '../src/client/franchise/column';
import type { WriterPage } from '../src/client/franchise/column_text';
import { openSeason } from '../src/client/franchise/season';
import { leagueSim } from '../src/client/league/job_app';
import { worldKey } from '../src/league/store/chunks';
import { setFaceSource } from '../src/client/faces';
import { appBar, hero } from '../src/client/kit';
import { returnTo } from '../src/client/nav/keep';
import { installShell, setShellFranchise } from '../src/client/shell/shell';
import { render } from '../src/client/ui';

function sample(f: FranchiseState): { desk: WriterPage; back: PlayerId } {
  const mine = f.rosters[f.userTeamId!]!.active, at = (pos: string, n = 0): PlayerId => mine.filter((id) => f.players[id]!.position === pos)[n]!;
  const rb = at('RB', 1), qb = at('QB'), lt = at('OT'), name = (id: PlayerId): string => fullName(f.players[id]!), last = (id: PlayerId): string => f.players[id]!.lastName;
  const it = (text: string, players: PlayerId[] = [], thread?: string): Item => ({ text, facts: [], players, ...(thread ? { thread } : {}) });
  const col = (year: number, week: number, headline: Item, ...items: Item[]): Column => ({ when: { year, week }, headline, items });
  const y = f.clock.year;
  const columns: Column[] = [
    col(y - 4, 0, it('Seven picks and one long shot'), it(`${name(rb)}, a back, went in round six. Five backs were already here.`, [rb], 'rb')),
    col(y - 4, 17, it('Seventeen weeks, no carries'), it(`${name(rb)} was on the roster for all seventeen weeks and in uniform for four.`, [rb], 'rb')),
    col(y - 2, 9, it('A first carry, two years on'), it(`${name(rb)} got the ball for the first time on Sunday. It went for three yards.`, [rb], 'rb')),
    col(y - 1, 0, it('They kept the back'), it(`Two years more for ${name(rb)}, who has 31 carries to show for three seasons. I would have let him go.`, [rb], 'rb')),
    col(y - 1, 12, it(`${last(rb)} starts`, [rb], 'rb'), it(`It took ${name(rb)} 62 games on this roster to start one. He had 88 yards.`, [rb], 'rb')),
    col(y, 6, it(`${last(rb)} has gone past 100 yards three weeks running`, [rb], 'rb'),
      it(`In March I wrote that I would have let ${name(rb)} go. He leads the team with 612 yards, and I was wrong.`, [rb], 'rb'),
      it(`${name(qb)} has thrown one interception in five games. Last year he had six by now.`, [qb]),
      it(`${name(lt)} has not missed a snap since he signed.`, [lt])),
  ];
  return { back: rb, desk: { writer: 'Sample Writer', columns, facts: [], threads: [{ id: 'rb', kind: 'late_pick', player: rb, opened: { year: y - 4, week: 0 }, beats: [], asks: '', closed: null, turns: [{ when: { year: y - 1, week: 12 }, kind: 'late_pick', asks: 'can_he_keep_it', answer: { when: { year: y, week: 6 }, how: 'kept_it', by: [] } }, { when: { year: y, week: 6 }, kind: 'one_that_stayed', asks: 'was_it_right', answer: null }] }], nameOf: (id) => { const p = f.players[id]; return p ? { first: p.firstName, last: p.lastName } : null; } } };
}

const q = new URLSearchParams(location.search), f0 = generateFranchise(21, { league: { conferences: 2, divisionsPerConference: 2, teamsPerDivision: 2 } });
const f: FranchiseState = { ...f0, userTeamId: f0.league.teams[0]!.id }, team = f.league.teams[0]!, nothing = (): void => {};
const s = sample(f);
const desk: WriterPage = q.get('view') === 'quiet' ? { ...s.desk, columns: [{ when: { year: f.clock.year, week: 7 }, headline: { text: 'A bye week, and nobody hurt', facts: [], players: [] }, items: [] }] } : s.desk;
setFaceSource(f);
installShell();
setShellFranchise({ label: team.abbreviation, team: nothing, league: nothing, roster: nothing, film: nothing, design: nothing });
const story = (id: PlayerId, backTo: () => void): void => {
  const back = returnTo(backTo);
  const draw = (): void => render(storyPage(f, desk, id, {
    back, backLabel: 'Back', open: (x) => story(x, draw),
    player: () => { render(careerPage(f, id, { back: returnTo(draw), backLabel: 'Back', following: false, onFollow: nothing })); window.scrollTo(0, 0); },
  }));
  draw();
  window.scrollTo(0, 0);
};
const home = (): void => openSeason({
  state: () => f, sim: leagueSim(), host: { world: worldKey(f), state: () => f, save: async () => {}, open: nothing }, save: async () => {},
  frame: {
    bar: () => appBar({ kicker: 'Franchise', title: team.abbreviation }), top: () => [hero(teamName(team), 'Sample lines, to judge the page by')], column: () => columnSection(desk, (id) => story(id, home), nothing),
    middle: () => [], sim: () => document.createElement('div'), bottom: () => [],
  },
});
if (q.get('view') === 'story') story(s.back, home); else home();
document.body.dataset['ready'] = '1';
