/**
 * The main menu: teams (create, edit saved ones, browse the made-up league) and, until the football game lands, the
 * template's sample run. Another screen (the game) adds itself here as a button.
 */
import config from '../../app.config.json';
import { generateLeague, teamName, type TeamSpec } from '../teams';
import { drawLogo } from './teams/draw';
import { EDITOR, openEditor } from './teams/editor';
import { loadTeams, type KeyValue } from './teams/store';
import { mount } from './teams/svg';
import { startSample } from './sample';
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

export function showMenu(): void {
  const mine = loadTeams(storage());
  render(el('main', { className: 'menu' }, [
    el('h1', { text: config.title }),
    el('div', { className: 'menu-actions' }, [
      el('button', { text: 'Create a team', onClick: () => edit() }),
      el('button', { text: 'League teams', className: 'ghost', onClick: showLeague }),
      el('button', { text: 'Sample run', className: 'ghost', onClick: () => startSample(showMenu) }),
    ]),
    el('h2', { text: `My teams (${mine.length})` }),
    mine.length ? el('div', { className: 'team-list' }, mine.map((t) => teamButton(t, `my-${t.id}`, () => edit(t, true)))) : el('p', { className: 'muted', text: 'Teams you save show up here.' }),
  ]));
}
