/**
 * "What pays" (the commissioner's check, docs/decisions/adjusted_overall.md): each position's measured weights that
 * stand clear of noise, and its players with Overall, Adjusted overall, their own staff's score and this year's draft
 * pick. Also the Adjusted overall column for the Roster table. The numbers are src/league/adjusted's; DOM only here.
 */
import type { Table } from '../../franchise/explore';
import { RATING_LABELS } from '../../franchise/explore/table';
import type { FranchiseState } from '../../franchise/types';
import { DEFAULT_LEAGUE_SIM_CONFIG, franchiseOf, leagueFor, leagueOf, measuring, ruledOf, usageModelOf, withLeague, worldOf, type LeagueWorld } from '../../league';
import { DEFAULT_ADJUSTED_CONFIG } from '../../league/adjusted/config';
import { paysView, withAdjustedColumn, type PaysPosition, type PaysView } from '../../league/adjusted/view';
import { isBodyKey, type AttributeKey } from '../../league/usage/attributes';
import { el } from '../ui';
import { followedLines } from '../tips/followed';
import { tipBox } from '../tips/wait';
import './league.css';

export const WHAT_PAYS_UI = {
  /** Players shown per position before "Show all". */
  players: 12,
  /** Milliseconds of measuring between two paints of the progress line. */
  sliceMs: 40,
};

export const WHAT_PAYS_WORDS = {
  title: 'What pays',
  intro: 'Measured, not learned: the league’s own teams replay snaps under its rules with every attribute nudged up and down, and the change in EPA is counted. Only you see this; no staff reads it.',
  none: 'This league has not been measured yet.',
  measure: 'Measure this league',
  again: 'Measure more',
  moved: 'The league moved on to another season, so this was not kept. Measure again.',
  stale: 'The rules have changed since this was measured.',
  running: 'Measuring',
  noise: 'within noise, not shown',
  nothing: 'Nothing here stands clear of noise yet.',
  all: 'Show all',
};

const BODY_LABELS: Record<string, string> = { heightIn: 'Height (in)', weightLb: 'Weight (lb)' };
export const attributeLabel = (k: AttributeKey): string => (isBodyKey(k) ? BODY_LABELS[k] ?? k : RATING_LABELS[k][0]);

/** The Roster table with the Adjusted overall column (blank until the league is measured). */
export const withAdjusted = (base: Table, state: FranchiseState): Table => withAdjustedColumn(base, state, leagueOf(state)?.adjusted);

const signed = (v: number, d: number): string => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(d)}`;
const cell = (tag: 'td' | 'th', text: string, className = ''): HTMLElement => el(tag, { text, ...(className ? { className } : {}) });

function positionCard(p: PaysPosition, teamOf: (id: string) => string, open?: (id: string) => void): HTMLElement {
  const box = el('section', { className: 'wp-pos' }, [el('h3', { className: 'wp-h', text: `${p.pos}${p.r === null ? '' : ` · overall and adjusted go together r = ${p.r.toFixed(2)}`}` })]);
  if (p.weights.length) {
    const body = el('tbody');
    for (const w of p.weights) body.appendChild(el('tr', {}, [cell('td', attributeLabel(w.key), 'wp-name'), cell('td', signed(w.points, 2)), cell('td', `±${w.error.toFixed(2)}`), cell('td', w.overall ? w.overall.toFixed(2) : '–')]));
    box.appendChild(el('table', { className: 'ui-table wp-table' }, [
      el('thead', {}, [el('tr', {}, [cell('th', 'Attribute', 'wp-name'), cell('th', 'Measured'), cell('th', 'Error'), cell('th', 'Overall counts')])]), body,
    ]));
  } else box.appendChild(el('p', { className: 'muted wp-note', text: WHAT_PAYS_WORDS.nothing }));
  if (p.hidden) box.appendChild(el('p', { className: 'muted wp-note', text: `${p.hidden} ${WHAT_PAYS_WORDS.noise}. Measured and Overall counts: overall points one more point (inch, pound) is worth.` }));
  const rows = el('tbody');
  let shown = WHAT_PAYS_UI.players;
  const more = el('button', { className: 'ghost wp-more', text: WHAT_PAYS_WORDS.all, onClick: () => { shown = p.players.length; fill(); } });
  function fill(): void {
    rows.replaceChildren(...p.players.slice(0, shown).map((x) => {
      const name = cell('td', x.name, 'wp-name');
      if (open) { name.classList.add('wp-link'); name.addEventListener('click', () => open(x.id)); }
      return el('tr', {}, [name, cell('td', teamOf(x.team)), cell('td', String(x.overall)), cell('td', x.adjusted.toFixed(1)), cell('td', signed(x.adjusted - x.overall, 1)),
        cell('td', x.teamScore === null ? '–' : `${x.teamScore.toFixed(1)}${x.depth ? ` (#${x.depth})` : ''}`), cell('td', x.pick ? `R${x.pick.round} #${x.pick.pick}` : '–')]);
    }));
    more.hidden = shown >= p.players.length;
  }
  fill();
  box.appendChild(el('div', { className: 'wp-wrap' }, [el('table', { className: 'ui-table wp-table' }, [
    el('thead', {}, [el('tr', {}, [cell('th', 'Player', 'wp-name'), cell('th', 'Team'), cell('th', 'OVR'), cell('th', 'ADJ'), cell('th', '±'), cell('th', 'His staff'), cell('th', 'Pick')])]), rows,
  ])]));
  box.appendChild(more);
  return box;
}

export interface WhatPaysOptions {
  state: () => FranchiseState;
  /** Keep the franchise with the league's new measurement in it (absent: the page only reads). */
  save?: (next: FranchiseState) => void;
  openPlayer?: (id: string) => void;
}

/**
 * The franchise to save once `measured` is in: only the measurement goes onto the franchise as it stands now (`now`),
 * since a trade, a follow or a simmed week may have changed it while the measuring ran from `from`. Null: the league is
 * in another season by now, so the measurement is of one that is over.
 */
export function withMeasurement(now: FranchiseState, from: FranchiseState, measured: LeagueWorld): FranchiseState | null {
  if (now === from) return franchiseOf(measured, from.userTeamId);
  return now.clock.year === from.clock.year && measured.adjusted ? withLeague(now, { ...leagueFor(now), adjusted: measured.adjusted }) : null;
}

/** The page. Measuring runs here in small slices, so the screen stays alive and shows how far it is. */
export function whatPaysSection(o: WhatPaysOptions): HTMLElement {
  const root = el('div', { className: 'rh-scroll wp' });
  let running = false;
  function view(): PaysView | null {
    const state = o.state(), w = worldOf(state);
    return paysView(state, w.adjusted, ruledOf(w, DEFAULT_LEAGUE_SIM_CONFIG).game, usageModelOf(w));
  }
  function measure(status: HTMLElement, button: HTMLButtonElement, waiting: HTMLElement): void {
    if (running || !o.save) return;
    running = true; button.disabled = true;
    waiting.appendChild(tipBox(() => followedLines(o.state())));
    const state = o.state(), run = measuring(worldOf(state), DEFAULT_LEAGUE_SIM_CONFIG, DEFAULT_ADJUSTED_CONFIG);
    const slice = (): void => {
      if (!root.isConnected) { running = false; return; }
      const until = performance.now() + WHAT_PAYS_UI.sliceMs;
      for (;;) {
        const r = run.next();
        if (r.done) { running = false; const next = withMeasurement(o.state(), state, r.value); if (next) o.save!(next); draw(); if (!next) root.querySelector('.wp-status')!.textContent = WHAT_PAYS_WORDS.moved; return; }
        status.textContent = `${WHAT_PAYS_WORDS.running} ${Math.round(r.value * 100)}%`;
        if (performance.now() >= until) break;
      }
      setTimeout(slice, 0);
    };
    slice();
  }
  function draw(): void {
    const v = view(), status = el('span', { className: 'muted wp-status' }), waiting = el('div', {});
    status.setAttribute('role', 'status');
    const button = el('button', { className: 'primary wp-go', text: v ? WHAT_PAYS_WORDS.again : WHAT_PAYS_WORDS.measure, onClick: () => measure(status, button, waiting) });
    button.hidden = !o.save;
    const teams = new Map(o.state().league.teams.map((t) => [t.id, t.abbreviation]));
    root.replaceChildren(
      el('h2', { className: 'wp-title', text: WHAT_PAYS_WORDS.title }),
      el('p', { className: 'muted wp-note', text: WHAT_PAYS_WORDS.intro }),
      el('p', { className: 'wp-note', text: v ? `Measured for ${v.year}: ${v.pairs.toLocaleString('en-US')} paired replays over ${v.seasons} season${v.seasons === 1 ? '' : 's'}. Measure more adds to this season’s; it is measured again every offseason.${v.stale ? ` ${WHAT_PAYS_WORDS.stale}` : ''}` : WHAT_PAYS_WORDS.none }),
      el('div', { className: 'wp-bar' }, [button, status]),
      waiting,
      ...(v ? v.positions.map((p) => positionCard(p, (id) => teams.get(id) ?? id, o.openPlayer)) : []),
    );
  }
  draw();
  return root;
}
