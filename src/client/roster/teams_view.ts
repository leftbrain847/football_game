/** Roster's Teams section: the table of every team, and one team's page (grader sheet, staff style, its players). */
import { ratesOf } from '../../league/adapt/speed';
import type { ModelOutput } from '../../../vendor/nfl_data/index.ts';
import { mountNflData } from '../../../vendor/nfl_data/index.ts';
import { unitRatings, type FranchiseState } from '../../franchise';
import { adaptNow, adaptTold, leagueOf, styleRows } from '../../league';
import { simLabels } from '../../league/nfldata/adapter';
import { coachTraits } from '../../league/adapt/coach';
import { staffList, traitLines } from '../franchise/coach';
import { el } from '../ui';
import { ROSTER_WORDS } from './config';
import { sortTeams, type TeamTableData } from './team_rows';

export function teamTable(t: TeamTableData, sort: { key: string; flip: boolean }, onSort: (key: string, flip: boolean) => void, open: (id: string) => void): HTMLElement {
  const s = sortTeams(t, sort.key, sort.flip);
  const head = [el('th', { className: 'rh-team-name', text: 'Team' }), ...t.columns.map((c) => {
    const on = c.key === s.key;
    const b = el('button', { className: `rh-th${on ? ' on' : ''}`, text: `${c.label}${on ? (s.desc ? ' ▾' : ' ▴') : ''}`, onClick: () => onSort(c.key, on ? !sort.flip : false) });
    b.setAttribute('aria-label', `Sort by ${c.title}`);
    return el('th', {}, [b]);
  })];
  const rows = s.rows.map((r) => {
    const name = el('button', { className: 'rh-team-go', onClick: () => open(r.id) }, [el('b', { text: r.abbr }), el('span', { text: r.name })]);
    name.setAttribute('aria-label', `${r.name}: open team`);
    const tr = el('tr', { className: r.mine ? 'mine' : '' }, [el('th', { className: 'rh-team-name' }, [name]), ...r.cells.map((c) => el('td', { text: c.text }))]);
    tr.addEventListener('click', (e) => { if (!(e.target as HTMLElement).closest?.('button')) open(r.id); });
    return tr;
  });
  return el('div', { className: 'rh-table-wrap' }, [el('table', { className: 'rh-table' }, [el('thead', {}, [el('tr', {}, head)]), el('tbody', {}, rows)])]);
}

/** The staff's style in words and numbers (styleRows), or null before the league has staffs. */
function staffCard(f: FranchiseState, teamId: string): HTMLElement | null {
  const l = leagueOf(f);
  if (!l?.adapt) return null;
  const r = styleRows({ franchise: f, history: l.history, hall: l.hall, adapt: adaptTold(f) }).find((x) => x.team.id === teamId);
  if (!r) return null;
  const facts = [r.runShare !== null ? `${r.runShare}% runs last season` : '', `${r.book} play${r.book === 1 ? '' : 's'} in the book`, r.signature ? `Ran most: ${r.signature}` : ''];
  return el('section', { className: 'ui-card rh-staff' }, [
    el('h3', { text: 'The staff' }),
    ...((s) => (s ? [s] : []))(staffList(f, teamId)),
    traitLines(coachTraits(adaptNow(f)!.staffs[teamId]!.style, true, ratesOf(f))),
    ...facts.filter(Boolean).map((x) => el('p', { className: 'muted', text: x })),
  ]);
}

export interface TeamPageOptions {
  state: FranchiseState;
  teamId: string;
  /** Where the grader's model will appear (it may still be building). */
  model: Promise<ModelOutput | null>;
  seePlayers: (abbr: string) => void;
  /** The grader's sheet was closed (Escape). */
  close: () => void;
}

/** One team's page. Returns it and a teardown for the grader mounted in it. */
export function teamPage(o: TeamPageOptions): { node: HTMLElement; stop: () => void } {
  const t = o.state.league.teams.find((x) => x.id === o.teamId)!, u = unitRatings(o.state, o.teamId);
  const sheet = el('div', { className: 'nd-area rh-sheet' });
  let stop: (() => void) | null = null, gone = false;
  const node = el('div', { className: 'rh-teampage' }, [
    el('div', { className: 'rh-teamhead' }, [
      el('h2', { text: `${t.city} ${t.nickname}` }),
      el('p', { className: 'muted', text: `Overall ${u.team} · Offense ${u.offense} · Defense ${u.defense}` }),
      el('button', { className: 'rh-see', text: ROSTER_WORDS.seePlayers, onClick: () => o.seePlayers(t.abbreviation) }),
    ]),
    staffCard(o.state, o.teamId),
    sheet,
  ].filter((x): x is HTMLElement => !!x));
  void o.model.then((out) => {
    if (gone || !out || !out.teams.some((x) => x.team === t.abbreviation)) return;
    sheet.setAttribute('data-theme', 'dark');
    // The package's sheet names the team itself.
    node.querySelector('h2')!.hidden = true;
    stop = mountNflData(sheet, out, {
      source: simLabels(o.state.league.name), title: ROSTER_WORDS.title, route: `team-${t.abbreviation}`,
      onRoute: (route) => { if (route === '') o.close(); },
    });
  });
  return { node, stop: () => { gone = true; stop?.(); } };
}
