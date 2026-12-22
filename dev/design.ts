/**
 * Dev-only page (never built into the app): the Design screen on its own, served by `vite` at
 * /football-game/dev/design.html. `?franchise` shows it inside a new franchise; `?at=play` / `?at=kickoff` open a quick
 * game or Oklahoma Run so the rules question can be seen.
 */
import { startFranchise } from '../src/franchise';
import { openDesignHome } from '../src/client/design';
import { startGameFlow } from '../src/client/game/pick';
import { startOklahoma } from '../src/client/oklahoma';

const q = new URLSearchParams(location.search);
const home = (): void => {
  if (!q.has('franchise')) return openDesignHome({ onBack: home, backLabel: 'Back to the menu' });
  let state = startFranchise(7, 'post_draft');
  state = { ...state, userTeamId: state.userTeamId ?? state.league.teams[0]!.id };
  openDesignHome({ onBack: home, franchise: { name: state.league.name, state: () => state, save: (s) => { state = s; }, busy: () => false, onRules: () => {} } });
};
if (q.get('at') === 'play') startGameFlow(home);
else if (q.get('at') === 'oklahoma') void startOklahoma(home);
else home();
