/** Roster's All time section: the hall of fame (and its pages), career leaders, and the insight People pages. */
import { careerWords } from '../franchise/career';
import { kicksNote } from '../franchise/kicking';
import { coachedLines } from '../franchise/coach';
import { countOf, type FranchiseState } from '../../franchise';
import { hallRows, adaptTold, leagueOf, type AlmanacSource, type HallRow } from '../../league';
import { facePortrait } from '../faces';
import { drawPage, leagueSource } from '../insight';
import { peopleTab } from '../insight/people';
import { mountSection } from '../insight/shell';
import { emptyState, teamBandEl } from '../kit';
import type { PlaysStore } from '../plays/store';
import { el } from '../ui';
import { ALL_TIME, ROSTER_UI, type AllTime } from './config';
import { careerBoards } from './leaders';
import '../franchise/franchise.css';

export interface AllTimeOptions {
  state: FranchiseState;
  store: () => Promise<PlaysStore>;
  tab: AllTime;
  hallId: string | null;
  shown: number;
  setTab: (t: AllTime) => void;
  openHall: (id: string | null) => void;
  more: () => void;
  /** A current player's career page; absent: their names don't open. */
  openPlayer?: ((id: string) => void) | undefined;
}

const almanacOf = (f: FranchiseState): AlmanacSource | null => {
  const l = leagueOf(f);
  return l ? { franchise: f, history: l.history, hall: l.hall, adapt: adaptTold(f) } : null;
};

function hallPage(state: FranchiseState, r: HallRow): HTMLElement {
  const last = r.teams[r.teams.length - 1], words = careerWords(r.entry.line), note = kicksNote(state, r.entry.pos, r.entry.first, r.entry.line), kicks = note ? [el('p', { className: 'muted', text: note })] : [], coached = coachedLines(state, r.entry.id);
  const sec = (title: string, ...kids: Node[]): HTMLElement => el('section', { className: 'cr-sec ui-card' }, [el('h3', { text: title }), ...kids]);
  return el('div', { className: 'rh-hallpage' }, [
    el('div', { className: 'cr-head' }, [
      ...(last ? [teamBandOf(last.id, r)] : []).filter((x): x is SVGElement => !!x),
      facePortrait(r.entry.id, 'card'),
      el('div', { className: 'cr-id' }, [
        el('span', { className: 'ui-kicker', text: `${r.entry.pos} · Hall of fame` }),
        el('h1', { text: r.entry.name }),
        el('p', { text: `Played ${r.years} · ${r.entry.gp} game${r.entry.gp === 1 ? '' : 's'}` }),
        el('p', { text: r.teams.map((t) => t.name).join(', then ') }),
      ]),
    ]),
    sec('Career', ...(words.length ? [...words.map((x) => el('p', { text: x })), ...kicks] : kicks.length ? kicks : [el('p', { className: 'muted', text: 'No numbers: he did his work where stats don’t reach.' })])),
    ...(r.honours.length ? [sec('Honours', el('ul', {}, r.honours.map((x) => el('li', { text: x }))))] : []),
    ...(coached.length ? [sec('Coaching', ...coached)] : []),
    ...(r.moments.length ? [sec('Memory', el('ol', { className: 'cr-memory' }, r.moments.map((m) => el('li', {}, [el('span', { className: 'cr-year', text: String(m.year) }), el('span', { text: m.text })]))))] : []),
  ]);
}

let teamsOf: FranchiseState['league']['teams'] = [];
function teamBandOf(id: string, r: HallRow): SVGElement | null {
  const t = teamsOf.find((x) => x.id === id);
  return t ? teamBandEl(t, `rh-hall-${r.entry.id}`) : null;
}

function hall(o: AllTimeOptions, rows: HallRow[]): HTMLElement {
  if (!rows.length) return emptyState('★', 'Nobody yet', 'Players with long careers or big numbers go into the hall when they retire.');
  const open = rows.find((r) => r.entry.id === o.hallId);
  if (open) return hallPage(o.state, open);
  return el('div', { className: 'rh-list' }, [
    ...rows.slice(0, o.shown).map((r) => el('button', { className: 'rh-row', onClick: () => o.openHall(r.entry.id) }, [
      facePortrait(r.entry.id, 'thumb'),
      el('span', { className: 'rh-row-main' }, [el('b', { text: `${r.entry.pos} ${r.entry.name}` }), el('span', { className: 'muted', text: `${r.years} · ${r.teams.map((t) => t.abbr).join(', ')} · ${countOf(r.entry.gp, 'game')}` })]),
    ])),
    ...(rows.length > o.shown ? [el('button', { className: 'rh-see', text: `Show more (${rows.length - o.shown} left)`, onClick: o.more })] : []),
  ]);
}

function leaders(o: AllTimeOptions, rows: HallRow[]): HTMLElement {
  const boards = careerBoards(o.state);
  if (!boards.length) return emptyState('◎', 'No careers yet', 'Sim a season and the league starts counting.');
  const inHall = new Set(rows.map((r) => r.entry.id));
  return el('div', { className: 'rh-boards' }, boards.map((b) => el('section', { className: 'ui-card rh-board' }, [
    el('h3', { text: b.label }),
    ...b.leaders.map((p, i) => {
      const go = p.active && o.openPlayer ? () => o.openPlayer!(p.id) : inHall.has(p.id) ? () => { o.setTab('hall'); o.openHall(p.id); } : null;
      const kids = [el('span', { className: 'rh-rank', text: String(i + 1) }), el('span', { className: 'rh-row-main' }, [el('span', { text: `${p.pos} ${p.name}`.trim() })]), el('b', { text: `${p.value.toLocaleString('en-US')} ${b.unit}` })];
      return go ? el('button', { className: 'rh-row', onClick: go }, kids) : el('div', { className: 'rh-row' }, kids);
    }),
  ])));
}

/** The insight People pages (season bests, innovators, schemes) over this league's plays, mounted once. */
export function seasonsAndStaffs(state: FranchiseState, store: () => Promise<PlaysStore>, openPlayer?: (id: string) => void): HTMLElement {
  const host = el('div', { className: 'rh-people' }, [el('p', { className: 'muted', text: 'Reading the league…' })]);
  const almanac = almanacOf(state);
  if (!almanac || !almanac.history.length) { host.replaceChildren(emptyState('◎', 'No seasons yet', 'Sim a season and its players and staffs show up here.')); return host; }
  void store().then((s) => leagueSource(s, state, almanac, { label: state.league.name })).then((source) => {
    host.replaceChildren();
    mountSection(host, {
      source, face: (id, size) => facePortrait(id, size === 'row' ? 'row' : 'card'),
      ...(openPlayer ? { openPlayer: (id: string) => (state.players[id] ? () => openPlayer(id) : null) } : {}),
    }, { k: 'people' }, (nav, r) => (r.k === 'people' ? peopleTab(nav, r) : drawPage(nav, r)));
  }, (e: unknown) => host.replaceChildren(emptyState('!', 'Couldn’t read the plays', e instanceof Error ? e.message : String(e))));
  return host;
}

/** The section's page for its tab. `people` keeps the mounted insight pages between redraws. */
export function allTimeSection(o: AllTimeOptions, people: () => HTMLElement): HTMLElement {
  teamsOf = o.state.league.teams;
  const almanac = almanacOf(o.state), rows = almanac ? hallRows(almanac) : [];
  const chips = el('div', { className: 'rh-chips' }, ALL_TIME.map((t) => {
    const b = el('button', { className: `rh-chip${t.id === o.tab ? ' on' : ''}`, text: t.label, onClick: () => o.setTab(t.id) });
    b.setAttribute('aria-pressed', String(t.id === o.tab));
    return b;
  }));
  const body = o.tab === 'hall' ? hall(o, rows) : o.tab === 'leaders' ? leaders(o, rows) : people();
  return el('div', { className: 'rh-scroll' }, [chips, body]);
}
