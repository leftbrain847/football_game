/** Client entry: the first open plays the tutorial, then the menu. Screens (the game, the team editor, the league) open from it. */
import { showMenu } from './menu';
import { startGameFlow } from './game/pick';
import { showFranchises } from './franchise/screen';
import { installShell, setShellHome } from './shell/shell';
import { openApp } from './tutorial';

// One navigation for the whole game (shell/shell.ts): Play is the title screen; the rest live in a franchise.
setShellHome(showMenu, () => void showFranchises(showMenu));
installShell();
openApp(showMenu, () => startGameFlow(showMenu));
