/**
 * The first-run tutorial ("Your first snap"): three lessons on the game screen (src/game/tutorial.ts holds the rules).
 * The first open goes straight into it; finishing or skipping it marks it done; "Learn to play" on the title screen
 * replays it any time.
 */
import { generateLeague } from '../teams';
import { DEFAULT_TUTORIAL, firstScreen, markTutorialDone, type KeyValueStore, type TutorialConfig } from '../game';
import { runGame } from './game/screen';
import { EDITOR } from './teams/editor';
import { stadiumBackdrop } from './stadium';
import { el, render } from './ui';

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
        // Finished or skipped, the tutorial hands over to the main menu (franchise, quick play, teams).
        void then;
        onMenu();
      },
    },
  });
}

/** Open the app: the tutorial the first time, otherwise the title screen. */
export function openApp(showMenu: () => void, play: () => void): void {
  if (firstScreen(storage()) === 'tutorial') showIntro(showMenu, play);
  else showMenu();
}

/**
 * The first screen a new player sees: a light card (no 3D yet, so it opens instantly on any device and in
 * automated checks), with Start into the tutorial or Skip to the title screen.
 */
function showIntro(showMenu: () => void, play: () => void): void {
  render(
    el('main', { className: 'intro' }, [
      stadiumBackdrop(),
      el('header', { className: 'title-head' }, [
        el('span', { className: 'title-kicker', text: 'Welcome' }),
        el('h1', { className: 'title-name', text: DEFAULT_TUTORIAL.words.heading }),
        el('p', { className: 'intro-copy', text: 'Three quick plays and you’re ready for a game.' }),
      ]),
      el('ol', { className: 'intro-steps' }, [el('li', { text: 'Make a throw' }), el('li', { text: 'Read the defense' }), el('li', { text: 'Run through four tacklers' })]),
      el('button', { className: 'intro-start', text: 'Start', onClick: () => startTutorial(showMenu, play) }),
      el('button', {
        className: 'intro-skip',
        text: 'Skip for now',
        onClick: () => {
          markTutorialDone(storage(), DEFAULT_TUTORIAL);
          showMenu();
        },
      }),
    ]),
  );
}
