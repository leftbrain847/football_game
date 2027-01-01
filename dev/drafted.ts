/**
 * Dev-only page (never built into the app): the line on a player's card that says where he was drafted, served by `vite`
 * at /football-game/dev/drafted.html. `?man=` drafted (default), moved, undrafted, prospect, taken or full; `?page` his
 * career page instead of his card. The league and the men are the game's own.
 */
import { changePosition, draftOf, finishDraft, makePick, simRest, startFranchise, teamOfPlayer, type FranchiseState, type PlayerId } from '../src/franchise';
import { draftKnowledge } from '../src/franchise/draft';
import { buildTable, sourceFromFranchise } from '../src/franchise/explore';
import { openCard } from '../src/client/explore/card';
import { registerExploreHooks } from '../src/client/explore/hooks';
import { facePortrait } from '../src/client/faces';
import { careerPage } from '../src/client/franchise/career';
import '../src/client/franchise/franchise.css';
import '../src/client/explore/explore.css';
import { render } from '../src/client/ui';

const q = new URLSearchParams(location.search), which = q.get('man') ?? 'drafted', league = { conferences: 2, divisionsPerConference: 2, teamsPerDivision: 4 };
const start = (mode: 'post_draft' | 'pre_draft' | 'full_draft'): FranchiseState => {
  const s = startFranchise(21, mode, { league, pastDrafts: mode === 'pre_draft' ? 'to_come' : 'held' });
  return { ...s, userTeamId: s.league.teams[0]!.id };
};
function pick(): [FranchiseState, PlayerId] {
  if (which === 'full') { const s = simRest(start('full_draft')); return [finishDraft(s), draftOf(s)!.picks[45]!.playerId]; }
  if (which === 'prospect' || which === 'taken') { const s = start('pre_draft'), id = draftOf(s)!.pool.find((x) => s.players[x]!.position === 'WR')!; return [which === 'taken' ? makePick(s, id) : s, id]; }
  const s = start('post_draft'), him = Object.values(s.players).find((p) => p.position === 'WR' && !p.draft === (which === 'undrafted') && teamOfPlayer(s, p.id))!;
  return [which === 'moved' ? changePosition(s, him.id, 'RB') : s, him.id];
}
const [state, id] = pick(), none = (): void => {};
registerExploreHooks({ franchise: () => state, face: (p, size) => facePortrait(p.id, size) });
if (q.has('page')) render(careerPage(state, id, { back: none, backLabel: 'Roster', following: false, onFollow: none }));
else {
  const table = buildTable(sourceFromFranchise(state, { knowledge: draftKnowledge(state), ...(draftOf(state) ? { noTeam: 'In the draft', noRound: true } : {}) })), host = document.getElementById('app')!;
  openCard({ table, host, open: none, inCompare: () => false, toggleCompare: none, list: () => table.players.map((_, i) => i) }, table.players.findIndex((p) => p.id === id));
}
document.body.dataset['ready'] = '1';
