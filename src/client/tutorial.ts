/**
 * The first-run tutorial ("Your first snap"): three lessons on the game screen (src/game/tutorial.ts holds the rules).
 * The first open goes straight into it; finishing or skipping it marks it done; "Learn to play" on the title screen
 * replays it any time.
 */
import { generateLeague } from '../teams';
import { DEFAULT_TUTORIAL, firstScreen, markTutorialDone, type KeyValueStore, type TutorialConfig } from '../game';
import { runGame } from './game/screen';
import { EDITOR } from './teams/editor';

const storage = (): KeyValueStore | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

/** Run the tutorial; afterwards `onMenu` (Skip) or `onPlay` (the end card's Play). */
export function startTutorial(onMenu: () => void, onPlay: () => void, config: TutorialConfig = DEFAULT_TUTORIAL): void {
  const teams = generateLeague(EDITOR.leagueSeed).teams;
  const [home, away] = [teams[0], teams[1]];
  if (!home || !away) return onMenu();
  runGame(home, away, onMenu, {
    seed: config.setup.seed,
    tutorial: {
      config,
      onFinish: () => markTutorialDone(storage(), config),
      onDone: (then) => {
        markTutorialDone(storage(), config);
        (then === 'play' ? onPlay : onMenu)();
      },
    },
  });
}

/** Open the app: the tutorial the first time, otherwise the title screen. */
export function openApp(showMenu: () => void, play: () => void): void {
  if (firstScreen(storage()) === 'tutorial') startTutorial(showMenu, play);
  else showMenu();
}
