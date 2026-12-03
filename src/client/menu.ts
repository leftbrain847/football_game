/**
 * The main menu: play a game (pick your team and the opponent), and teams (create, edit saved ones, browse the
 * made-up league).
 */
import config from '../../app.config.json';
import { generateLeague, teamName, type TeamSpec } from '../teams';
import { drawLogo } from './teams/draw';
import { EDITOR, openEditor } from './teams/editor';
import { loadTeams, type KeyValue } from './teams/store';
import { mount } from './teams/svg';
import { startGameFlow } from './game/pick';
import { showFranchises } from './franchise/screen';
import { showLicences } from './licences';
import { DIFFICULTY_COPY, showSettings } from './difficulty';
import { startTutorial } from './tutorial';
import { DEFAULT_TUTORIAL } from '../game';
import { el, render } from './ui';
import './title.css';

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
    el('div', { className: 'row' }, [el('button', { text: '‹ Menu', className: 'ghost', onClick: showMenu })]),
    el('h1', { text: L.name }),
    el('p', { className: 'muted', text: `${L.teams.length} made-up teams, season ${L.season}. Tap one to edit a copy.` }),
  ];
  for (const c of L.conferences) {
    parts.push(el('h2', { text: c.name }));
    for (const d of c.divisions) {
      parts.push(el('h3', { text: d.name }));
      parts.push(el('div', { className: 'team-list' }, d.teams.map((id) => { const t = L.teams.find((x) => x.id === id)!; return teamButton(t, `lg-${t.id}`, () => edit(t)); })));
    }
  }
  render(el('main', { className: 'menu' }, parts));
}

/** A night game under the lights, drawn in CSS (decorative: hidden from screen readers). */
function backdrop(): HTMLElement {
  const b = el('div', { className: 'title-backdrop' }, [el('div', { className: 'title-lights' }), el('div', { className: 'title-stands' }), el('div', { className: 'title-field' }), el('div', { className: 'title-shade' })]);
  b.setAttribute('aria-hidden', 'true');
  return b;
}

/** The title screen: the game's name over a stadium at night, Play first, then teams. */
export function showMenu(): void {
  const mine = loadTeams(storage());
  render(el('main', { className: 'menu title' }, [
    backdrop(),
    el('header', { className: 'title-head' }, [
      el('span', { className: 'title-kicker', text: 'Under the lights' }),
      el('h1', { className: 'title-name', text: config.title }),
      el('p', { className: 'title-tag', text: 'Call the play. Read the field. Make the throw.' }),
    ]),
    el('div', { className: 'menu-actions' }, [
      el('button', { text: 'Play', className: 'menu-play', onClick: () => startGameFlow(showMenu) }),
      el('button', { text: DEFAULT_TUTORIAL.words.learn, className: 'ghost', onClick: () => startTutorial(showMenu, () => startGameFlow(showMenu)) }),
      el('button', { text: 'Franchise', className: 'ghost', onClick: () => void showFranchises(showMenu) }),
      el('button', { text: 'Create a team', className: 'ghost', onClick: () => edit() }),
      el('button', { text: 'League teams', className: 'ghost', onClick: showLeague }),
      el('button', { text: DIFFICULTY_COPY.settings, className: 'ghost', onClick: () => showSettings(showMenu) }),
    ]),
    el('section', { className: 'title-teams' }, [
      el('h2', { text: `My teams (${mine.length})` }),
      mine.length ? el('div', { className: 'team-list' }, mine.map((t) => teamButton(t, `my-${t.id}`, () => edit(t, true)))) : el('p', { className: 'muted', text: 'Teams you save show up here.' }),
    ]),
    el('footer', { className: 'title-foot' }, [el('button', { text: 'Licences', className: 'title-licences', onClick: () => showLicences(showMenu) })]),
  ]));
}
