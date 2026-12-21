/**
 * The main menu: play a game (pick your team and the opponent), the franchise, the tutorial, and teams (create, edit
 * saved ones, browse the made-up league).
 */
import config from '../../app.config.json';
import { BUILD_WORDS } from './build_stamp';
import { generateLeague, teamName, type TeamSpec } from '../teams';
import { drawLogo } from './teams/draw';
import { EDITOR, openEditor } from './teams/editor';
import { loadTeams, type KeyValue } from './teams/store';
import { mount } from './teams/svg';
import { startGameFlow } from './game/pick';
import { oklahomaTile, startOklahoma } from './oklahoma';
import { showFranchises } from './franchise/screen';
import { showLicences } from './licences';
import { DIFFICULTY_COPY, showSettings } from './difficulty';
import { openSandbox } from './sandbox';
import { startTutorial } from './tutorial';
import { showDaily } from './daily';
import { GAUNTLET_UI, showGauntlet } from './gauntlet/screen';
import { showChallenge } from './challenge/screen';
import { CHALLENGE_UI } from './challenge/history';
import { DEFAULT_TUTORIAL } from '../game';
import { appBar, hero, page } from './kit';
import { stadiumBackdrop } from './stadium';
import { markRoute } from './shell/shell';
import { el, render } from './ui';

const add = (parent: Node, ...children: Node[]): void => { for (const c of children) parent.appendChild(c); };
const storage = (): KeyValue | null => { try { return window.localStorage; } catch { return null; } };

function teamButton(t: TeamSpec, key: string, onClick: () => void): HTMLElement {
  const b = el('button', { className: 'team-btn', onClick });
  const logo = el('span', { className: 'team-btn-logo' });
  add(logo, mount(drawLogo(t, key)));
  add(b, logo, el('span', { className: 'team-btn-name', text: teamName(t) }), el('span', { className: 'team-btn-abbr', text: t.abbreviation }));
  return b;
}

function edit(team?: TeamSpec, saved = false): void {
  render(el('main', { className: 'menu' }));
  openEditor({ ...(team ? { team } : {}), saved, storage: storage(), onClose: showMenu });
}

export function showLeague(): void {
  const L = generateLeague(EDITOR.leagueSeed);
  const parts: Node[] = [
    appBar({ kicker: 'Teams', title: 'League teams', back: { label: 'Back to the menu', onClick: showMenu } }),
    hero(L.name, `${L.teams.length} teams, ${L.season} season. Tap any team to make your own copy of it.`),
  ];
  for (const c of L.conferences) {
    parts.push(el('h2', { text: c.name }));
    for (const d of c.divisions) {
      parts.push(el('h3', { text: d.name }));
      parts.push(el('div', { className: 'team-list' }, d.teams.map((id) => { const t = L.teams.find((x) => x.id === id)!; return teamButton(t, `lg-${t.id}`, () => edit(t)); })));
    }
  }
  render(page(null, parts));
  window.scrollTo(0, 0);
}

/** A title-screen tile: what it is, one line on what you do there. */
const menuTile = (title: string, sub: string, onClick: () => void): HTMLElement =>
  el('button', { className: 'title-tile', onClick }, [el('b', { text: title }), el('span', { text: sub })]);

/** The title screen: the game's name over a stadium at night, Play first, then the modes and your teams. */
export function showMenu(): void {
  markRoute('play');
  const mine = loadTeams(storage());
  render(el('main', { className: 'menu title' }, [
    stadiumBackdrop(),
    el('header', { className: 'title-head' }, [
      el('span', { className: 'title-kicker', text: 'Under the lights' }),
      el('h1', { className: 'title-name', text: config.title }),
      el('p', { className: 'title-tag', text: 'Call the play. Read the field. Make the throw.' }),
    ]),
    el('nav', { className: 'menu-actions' }, [
      el('button', { className: 'menu-play', onClick: () => startGameFlow(showMenu) }, [el('b', { text: 'Play' }), el('span', { text: 'Quick game · any two teams' })]),
      el('div', { className: 'title-tiles' }, [
        menuTile('Daily Drive', 'One drive a day, same for everyone', () => showDaily(showMenu)),
        menuTile('Daily Gauntlet', GAUNTLET_UI.words.tile, () => showGauntlet(showMenu, 'daily')),
        menuTile(oklahomaTile().title, oklahomaTile().sub, () => void startOklahoma(showMenu)),
        menuTile('Season Gauntlet', GAUNTLET_UI.words.seasonTile, () => showGauntlet(showMenu, 'season')),
        menuTile(CHALLENGE_UI.words.kicker, CHALLENGE_UI.words.tile, () => showChallenge(showMenu)),
        menuTile('Franchise', 'Run a team for seasons', () => void showFranchises(showMenu)),
        menuTile(DEFAULT_TUTORIAL.words.learn, DEFAULT_TUTORIAL.words.tile, () => startTutorial(showMenu, () => startGameFlow(showMenu))),
        menuTile('Create a team', 'Name, colours, uniforms', () => edit()),
        menuTile('League teams', 'Browse and copy teams', showLeague),
      ]),
    ]),
    el('section', { className: 'title-teams' }, [
      el('h2', { text: mine.length ? `My teams · ${mine.length}` : 'My teams' }),
      mine.length
        ? el('div', { className: 'title-team-row' }, mine.map((t) => teamButton(t, `my-${t.id}`, () => edit(t, true))))
        : el('p', { className: 'muted', text: 'Teams you create and save show up here.' }),
    ]),
    el('footer', { className: 'title-foot' }, [
      el('button', { text: DIFFICULTY_COPY.settings, className: 'title-licences', onClick: () => showSettings(showMenu) }),
      el('button', { text: 'Sandbox', className: 'title-licences', onClick: () => openSandbox({ onBack: showMenu, backLabel: 'Back to the menu' }) }),
      el('button', { text: 'Licences', className: 'title-licences', onClick: () => showLicences(showMenu) }),
    ]),
    el('p', { className: 'build-stamp', text: BUILD_WORDS }),
  ]));
  window.scrollTo(0, 0);
}
