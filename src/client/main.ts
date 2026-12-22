/** Client entry: the first open plays the tutorial, then the menu. Screens (the game, the team editor, the league) open from it. */
import { showMenu } from './menu';
import { startGameFlow } from './game/pick';
import { showFranchises } from './franchise/screen';
import { installShell, setShellHome } from './shell/shell';
import { openDesignHome } from './design';
import { showFilm } from './film/page';
import { markRoute } from './shell/shell';
import { openApp } from './tutorial';

// One navigation for the whole game (shell/shell.ts): these four with no franchise open, the franchise's own inside one.
setShellHome({
  play: showMenu,
  league: () => void showFranchises(showMenu),
  design: () => { markRoute('design'); openDesignHome({ onBack: showMenu, backLabel: 'Back to the menu' }); },
  film: () => showFilm(showMenu),
});
installShell();
openApp(showMenu, () => startGameFlow(showMenu));
