/**
 * The title screen (Play): a quick game, the Daily Gauntlet, Oklahoma Run and Learn to play (J, 2026-12-22:
 * docs/decisions/reorg_2026_12_22.md). Franchises are the League tab; teams, plays and rules are Design; reels are Film.
 * The Daily Drive and the Season Gauntlet (daily.ts, gauntlet/) are off the menu, their code and saved scores kept.
 */
import config from '../../app.config.json';
import { BUILD_WORDS } from './build_stamp';
import { startGameFlow } from './game/pick';
import { oklahomaTile, startOklahoma } from './oklahoma';
import { startLearned } from './learned';
import { showLicences } from './licences';
import { DIFFICULTY_COPY, showSettings } from './difficulty';
import { drillsNow, startDrills, startTutorial } from './tutorial';
import { GAUNTLET_UI, showGauntlet } from './gauntlet/screen';
import { DEFAULT_TUTORIAL, DRILL_COPY, drillsTile } from '../game';
import { officeBackdrop } from './office';
import { markRoute } from './shell/shell';
import { el, render } from './ui';

/** A title-screen tile: what it is, one line on what you do there. */
const menuTile = (title: string, sub: string, onClick: () => void): HTMLElement =>
  el('button', { className: 'title-tile', onClick }, [el('b', { text: title }), el('span', { text: sub })]);

/** The title screen: the game's name over a corner office above the city (office.ts), Play first, then the quick modes. */
export function showMenu(): void {
  markRoute('play');
  const drills = drillsNow();
  render(el('main', { className: 'menu title' }, [
    officeBackdrop(),
    el('header', { className: 'title-head' }, [
      el('span', { className: 'title-kicker', text: 'The front office' }),
      el('h1', { className: 'title-name', text: config.title }),
      el('p', { className: 'title-tag', text: 'Call the play. Read the field. Make the throw.' }),
    ]),
    el('nav', { className: 'menu-actions' }, [
      el('button', { className: 'menu-play', onClick: () => startGameFlow(showMenu) }, [el('b', { text: 'Play' }), el('span', { text: 'Quick game · any two teams' })]),
      el('div', { className: 'title-tiles' }, [
        menuTile('Daily Gauntlet', GAUNTLET_UI.words.tile, () => showGauntlet(showMenu, 'daily')),
        menuTile(oklahomaTile().title, oklahomaTile().sub, () => void startOklahoma(showMenu)),
        menuTile(DEFAULT_TUTORIAL.words.learn, DEFAULT_TUTORIAL.words.tile, () => startTutorial(showMenu, () => startGameFlow(showMenu))),
        // The learned matchups' MVP (docs/decisions/learned_matchups.md): take this line out and the mode is gone.
        menuTile('Learned Oklahoma', 'One on one · they learn from you', () => void startLearned(showMenu)),
        // Next gameplay on (the gear sheet): its drills. Off, the menu is as it always was.
        ...(drills ? [menuTile(DRILL_COPY.title, drillsTile(drills), () => startDrills(showMenu))] : []),
      ]),
    ]),
    el('footer', { className: 'title-foot' }, [
      el('button', { text: DIFFICULTY_COPY.settings, className: 'title-licences', onClick: () => showSettings(showMenu) }),
      el('button', { text: 'Licences', className: 'title-licences', onClick: () => showLicences(showMenu) }),
    ]),
    el('p', { className: 'build-stamp', text: BUILD_WORDS }),
  ]));
  window.scrollTo(0, 0);
}
