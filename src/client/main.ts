/** Client entry: the first open plays the tutorial, then the menu. Screens (the game, the team editor, the league) open from it. */
import { showMenu } from './menu';
import { startGameFlow } from './game/pick';
import { openApp } from './tutorial';

openApp(showMenu, () => startGameFlow(showMenu));
