/**
 * The depth chart screen: the tweaking hub. Each spot in a package is a table of its depth (starter first): drag a
 * row by its ≡ handle to reorder, or onto another spot's table (or a disc on the field) to move him there, with the
 * rating change shown while you hold him; arrow keys on the handle, or its menu, do the same. Each table shows the
 * spot's key ratings and the production the game recorded for that position (season or career), sortable for
 * reading (the sort never changes the depth). The field diagram stays as the overview: tap a disc for ranked
 * candidates, drag one disc onto another to swap their starters. Undo/redo, auto-fill, locks and 📌 pins as before.
 * One tap on a player's name (a depth row, a candidate's ⓘ, the row menu's Player card) opens the shared player card
 * over the chart; it swipes through that table's rows as shown (or the candidates as listed).
 * Logic is in src/franchise/chart (pure: order.ts moves, columns.ts columns); this file only draws.
 */
import {
  ageOf, autoFill, candidatesFor, keyRatingsFor, moveBetween, productionOf, ratingDeltas, reorderSlot, statColumnsFor, FIT_SHORT, fitLabel, gapsLine, isRoleSlot, moveOutlook, outlookLine, repsOf, chartIssues, compareAt, CHART_SLOTS, isLocked, PACKAGE_IDS, PACKAGES, packageRating, placePlayer, previewMove,
  removeFromSlot, slotFit, swapStarters, teamChart, toggleLock, unitRatings, DEFAULT_CHART_CONFIG, pinOf, pinPlayer, unpinPlayer,
  type CandidateFilter, type ChartSlot, type FitKey, type FranchiseState, type PackageId, type PlayerId, type Production, type StatScope, type TeamId, type UnitId,
} from '../../franchise';
import { leagueOf } from '../../league/saved';
import { buildTable, sourceFromFranchise, type Table } from '../../franchise/explore';
import { openCard } from '../explore/card';
import { nextSort, sortOrder, type Cell, type SortState } from '../ds/data';
import type { Side } from '../../franchise';
import { teamName } from '../../teams';
import { mount } from '../teams/svg';
import { el, render } from '../ui';
import { keepScroll, keepState, sameState } from '../nav/keep';
import { back, drawField, forward, push, refHistory, type SlotView } from './layout';
import './depth.css';

/** Screen settings. */
export interface DepthScreenConfig {
  /** Candidate rows shown before "More" (each row previews its move) (12). */
  pageSize: number;
  /** Undo steps kept (60). */
  undoLimit: number;
  /** Units shown in the rating strip per side. */
  units: Record<Side, readonly UnitId[]>;
  /** The strip's short labels, so five tiles fit a phone (the full name is the tile's tooltip). */
  short: Record<UnitId | 'team' | 'offense' | 'defense', string>;
  /** The 📌 button's words (pins.ts): off, then on. */
  pin: string;
  pinned: string;
  /** The line under a slot's list for each player pinned there. */
  pinNote: string;
  /** Key-rating columns per table (the slot's heaviest fit parts) (3). */
  keyRatings: number;
  /** Pixels a held handle moves before it lifts the row (6). */
  dragSlop: number;
  /** Auto-scroll while dragging: within `edge` px of the list's top or bottom, up to `speed` px a frame. */
  autoScroll: { edge: number; speed: number };
  /** The one-line first-visit tip, and where its "got it" is remembered. */
  coach: string;
  coachKey: string;
  /** The sheet's swap button and the field's hint while it waits for the other spot. */
  swap: string;
  swapHint: string;
}

export const DEPTH_SCREEN: DepthScreenConfig = {
  pageSize: 12,
  undoLimit: 60,
  units: { offense: ['passing', 'rushing', 'protection'], defense: ['passRush', 'runDefense', 'coverage'], special: ['special'] },
  short: { team: 'Team', offense: 'Off', defense: 'Def', passing: 'Pass', rushing: 'Run', protection: 'Block', passRush: 'Rush', runDefense: 'Run D', coverage: 'Cover', special: 'Special' },
  pin: 'Pin him here: the coach keeps him at this spot through every rebuild',
  pinned: 'Pinned here: the coach keeps him at this spot (tap to unpin)',
  pinNote: 'pinned to this spot. Rebuilds and the coach keep him here; hurt, he sits until healed, then returns here.',
  keyRatings: 3,
  dragSlop: 6,
  autoScroll: { edge: 56, speed: 14 },
  coach: 'Drag ≡ to reorder · drag onto another spot to move him there · 📌 keeps him in place',
  coachKey: 'football-game.depth-coach.v1',
  swap: 'Swap starter with…',
  swapHint: 'Tap another spot on the field: the two starters trade places',
};

const UNIT_LABEL = (u: UnitId): string => DEFAULT_CHART_CONFIG.units[u].label;
const signed = (n: number): string => (n > 0 ? `+${n}` : String(n));
const badge = (n: number | undefined): HTMLElement | null => (n ? el('span', { className: `dc-d ${n > 0 ? 'up' : 'down'}`, text: signed(n) }) : null);
const kids = (xs: (Node | null | false)[]): Node[] => xs.filter((x): x is Node => !!x);

export interface DepthScreenOptions {
  state: FranchiseState;
  teamId: TeamId;
  /** Every change (commit, undo, redo) hands the new state back. */
  onChange: (s: FranchiseState) => void;
  onExit: () => void;
  config?: DepthScreenConfig;
  /** Open on this slot's sheet (in its first package, or `pkg`), with this player's row picked out; `sheet: false` opens the package with no sheet. */
  focus?: { slot: ChartSlot; pkg?: PackageId; playerId?: string; sheet?: boolean };
  /** A player's face for the lineup and depth rows (src/client/faces' row size); absent: names only. */
  face?: (id: string) => Node | null;
  /** Follow a player's career from his depth row (careers); absent: no star. */
  follow?: { is: (id: string) => boolean; toggle: (id: string) => void };
}

/** The first package that has a slot. */
export const packageOf = (slot: ChartSlot): PackageId => PACKAGE_IDS.find((p) => (PACKAGES[p].slots as readonly ChartSlot[]).includes(slot)) ?? 'off_base';

/** Open the depth chart for one team in `#app`. */
export function openDepthChart(o: DepthScreenOptions): void {
  const C = o.config ?? DEPTH_SCREEN, hist = refHistory<FranchiseState>(C.undoLimit);
  const f = o.focus;
  let state = o.state, teamId = o.teamId, pkg: PackageId = f ? f.pkg ?? packageOf(f.slot) : 'off_base', selected: ChartSlot | null = f && f.sheet !== false ? f.slot : null, filter: CandidateFilter = 'best';
  let shown = C.pageSize, compare: string | null = null, last: Record<string, number> = {}, showIssues = false, armed: ChartSlot | null = null, fresh = !!f && f.sheet !== false;
  let picked = f?.playerId ?? null;
  // The tables: stat scope (null = season if it has games, else career), display sorts per spot, sideways scroll.
  let scope: StatScope | null = null, sorts: Partial<Record<ChartSlot, SortState>> = {}, xs: Partial<Record<ChartSlot, number>> = {};
  let menu: { slot: ChartSlot; id: PlayerId; moveTo: boolean } | null = null, focusAfter: { slot: ChartSlot; id: PlayerId } | null = null, said = '';
  let coach = !stored(C.coachKey);
  /** Each spot's rows as shown (depth order or the reading sort), and the candidates as listed: what a card swipes through. */
  const shownIn: Partial<Record<ChartSlot, PlayerId[]>> = {};
  let candidatesShown: PlayerId[] = [];
  /** The card's table (the team's players as the user knows them), rebuilt when the franchise changes. */
  let cardTable: { of: FranchiseState; t: Table } | null = null;

  const commit = (next: FranchiseState): void => {
    menu = null;
    if (next === state) { draw(); return; }
    const before = state;
    push(hist, before);
    last = { ...unitDelta(before, next), [pkg]: packageRating(next, teamId, pkg) - packageRating(before, teamId, pkg) };
    state = next;
    o.onChange(state);
    draw();
  };
  const unitDelta = (a: FranchiseState, b: FranchiseState): Record<string, number> => {
    const ua = unitRatings(a, teamId), ub = unitRatings(b, teamId), out: Record<string, number> = {};
    for (const k of Object.keys(ua) as (keyof typeof ua)[]) if (ub[k] !== ua[k]) out[k] = ub[k] - ua[k];
    return out;
  };
  const step = (dir: 'undo' | 'redo'): void => {
    const s = dir === 'undo' ? back(hist, state) : forward(hist, state);
    if (!s) return;
    last = unitDelta(state, s);
    state = s;
    o.onChange(state);
    draw();
  };
  const select = (s: ChartSlot | null): void => { fresh = s !== null && s !== selected; selected = s; picked = null; filter = 'best'; shown = C.pageSize; compare = null; draw(); };

  function topBar(): HTMLElement {
    const team = state.league.teams.find((x) => x.id === teamId);
    const pick = el('select', { className: 'dc-team' });
    pick.setAttribute('aria-label', 'Team');
    for (const t of state.league.teams) { const op = el('option', { text: teamName(t) }); op.value = t.id; op.selected = t.id === teamId; pick.appendChild(op); }
    pick.addEventListener('change', () => { teamId = pick.value; hist.past.length = 0; hist.future.length = 0; last = {}; selected = null; draw(); });
    const ib = (text: string, label: string, on: () => void, disabled = false): HTMLButtonElement => {
      const b = el('button', { className: 'dc-ib', text, onClick: on }); b.setAttribute('aria-label', label); b.disabled = disabled; return b;
    };
    return el('header', { className: 'dc-top' }, [
      ib('‹', 'Back', o.onExit),
      el('div', { className: 'dc-title' }, [el('b', { text: 'Depth chart' }), team ? pick : el('span', { text: teamId })]),
      ib('↶', 'Undo', () => step('undo'), hist.past.length === 0),
      ib('↷', 'Redo', () => step('redo'), hist.future.length === 0),
      el('button', { className: 'dc-auto', text: 'Auto', onClick: () => commit(autoFill(state, teamId, [pkg])) }),
    ]);
  }

  function tabs(): HTMLElement {
    const side = PACKAGES[pkg].side;
    const sides = (['offense', 'defense', 'special'] as const).map((s) =>
      el('button', { className: `dc-seg${s === side ? ' on' : ''}`, text: s === 'special' ? 'Special' : s === 'offense' ? 'Offense' : 'Defense', onClick: () => { pkg = PACKAGE_IDS.find((p) => PACKAGES[p].side === s)!; select(null); } }));
    const chips = PACKAGE_IDS.filter((p) => PACKAGES[p].side === side).map((p) =>
      el('button', { className: `dc-chip${p === pkg ? ' on' : ''}`, onClick: () => { pkg = p; select(null); } }, kids([el('span', { text: PACKAGES[p].short }), el('b', { text: String(packageRating(state, teamId, p)) }), badge(last[p])])));
    return el('nav', { className: 'dc-tabs' }, [el('div', { className: 'dc-segs' }, sides), el('div', { className: 'dc-chips' }, chips)]);
  }

  function strip(): HTMLElement {
    const u = unitRatings(state, teamId), side = PACKAGES[pkg].side;
    const cell = (label: string, full: string, v: number, d: number | undefined): HTMLElement => {
      const c = el('div', { className: 'dc-u' }, kids([el('span', { text: label }), el('b', { text: String(v) }), badge(d)]));
      c.title = full;
      return c;
    };
    const sideKey = side === 'defense' ? 'defense' : 'offense';
    return el('div', { className: 'dc-strip' }, [
      cell(C.short.team, 'Team', u.team, last['team']),
      ...(side === 'special' ? [] : [cell(C.short[sideKey], side === 'defense' ? 'Defense' : 'Offense', u[sideKey], last[sideKey])]),
      ...C.units[side].map((k) => cell(C.short[k], UNIT_LABEL(k), u[k], last[k])),
    ]);
  }

  function field(): HTMLElement {
    const chart = teamChart(state, teamId), pc = chart.packages[pkg];
    const views: SlotView[] = PACKAGES[pkg].slots.map((slot) => {
      const id = pc[slot]?.[0], f = id ? slotFit(state, id, slot) : null;
      return { slot, fit: f ? f.overall : null, warn: !!f && !isRoleSlot(slot) && f.familiarity < DEFAULT_CHART_CONFIG.warnFamiliarity, locked: isLocked(chart, pkg, slot), selected: slot === selected, target: slot === armed };
    });
    const svg = mount(drawField(pkg, views));
    wireDrag(svg);
    const hint = armed ? `${C.swapHint} (${CHART_SLOTS[armed].short})` : 'Tap a spot for candidates · drag a disc onto another to swap starters';
    return el('section', { className: 'dc-field' }, [svg, el('p', { className: 'dc-hint', text: hint })]);
  }

  /** Tap = select; drag from one disc onto another = swap starters. Keyboard: Enter selects. */
  function wireDrag(svg: SVGElement): void {
    let from: ChartSlot | null = null, sx = 0, sy = 0, moved = false;
    const slotAt = (x: number, y: number): ChartSlot | null => (document.elementFromPoint(x, y)?.closest('[data-slot]')?.getAttribute('data-slot') as ChartSlot | null) ?? null;
    svg.addEventListener('pointerdown', (e) => {
      const g = (e.target as Element).closest('[data-slot]');
      if (!g) return;
      from = g.getAttribute('data-slot') as ChartSlot; sx = e.clientX; sy = e.clientY; moved = false;
      svg.setPointerCapture(e.pointerId);
    });
    svg.addEventListener('pointermove', (e) => { if (from && Math.hypot(e.clientX - sx, e.clientY - sy) > 8) moved = true; });
    svg.addEventListener('pointerup', (e) => {
      if (!from) return;
      const to = moved ? slotAt(e.clientX, e.clientY) : from, a = from;
      from = null;
      if (!to) return;
      if (armed && armed !== to) { const s = armed; armed = null; commit(swapStarters(state, teamId, pkg, s, to)); return; }
      if (moved && to !== a) { commit(swapStarters(state, teamId, pkg, a, to)); return; }
      armed = null;
      select(selected === to ? null : to);
    });
    svg.addEventListener('keydown', (e) => {
      const g = (e.target as Element).closest('[data-slot]');
      if (g && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); select(g.getAttribute('data-slot') as ChartSlot); }
    });
  }

  /** Each spot's depth as a table, under the issues line, the first-visit tip and the stats scope. */
  function lineup(): HTMLElement {
    const chart = teamChart(state, teamId), pc = chart.packages[pkg], careers = leagueOf(state)?.careers ?? {};
    const sc = scopeNow(pc, careers);
    const issues = chartIssues(state, teamId).filter((i) => i.path.includes(`.${pkg}`));
    const errs = issues.filter((i) => i.level === 'error').length, warns = issues.length - errs;
    const head = el('button', { className: `dc-issues${errs ? ' bad' : warns ? ' warn' : ''}`, text: issues.length ? `${errs ? `${errs} to fix` : ''}${errs && warns ? ' · ' : ''}${warns ? `${warns} to check` : ''}` : 'Legal and filled', onClick: () => { showIssues = !showIssues; draw(); } });
    const seg = (v: StatScope, label: string): HTMLElement => {
      const b = el('button', { className: `dc-seg${v === sc ? ' on' : ''}`, text: label, onClick: () => { scope = v; draw(); } });
      b.setAttribute('aria-pressed', String(v === sc));
      return b;
    };
    const tools = el('div', { className: 'dc-tools' }, [el('span', { className: 'dc-tl', text: 'Stats' }), el('div', { className: 'dc-segs' }, [seg('season', 'This season'), seg('career', 'Career')])]);
    let tip: HTMLElement | null = null;
    if (coach) {
      const x = el('button', { className: 'dc-x', text: '✕', onClick: () => { coach = false; remember(C.coachKey); draw(); } });
      x.setAttribute('aria-label', 'Got it: hide this tip');
      tip = el('p', { className: 'dc-coach' }, [el('span', { text: C.coach }), x]);
    }
    const none = PACKAGES[pkg].slots.every((s) => (pc[s] ?? []).every((id) => productionOf(state, id, sc, s, sc === 'career' ? careers[id] ?? null : null).gp === 0));
    const empty = none ? el('p', { className: 'dc-nostats', text: sc === 'season' ? 'No games this season yet (games played from the hub count here): ratings only.' : 'No games yet: ratings only.' }) : null;
    const live = el('p', { className: 'dc-live', text: said });
    live.setAttribute('aria-live', 'polite');
    return el('section', { className: 'dc-list' }, kids([
      head, ...(showIssues ? issues.map((i) => el('p', { className: `dc-issue ${i.level}`, text: i.message })) : []), tip, tools, empty, live,
      ...PACKAGES[pkg].slots.map((slot) => slotTable(slot, pc[slot] ?? [], isLocked(chart, pkg, slot), sc, careers)),
    ]));
  }

  /** Season when anyone in this package played a game from the hub this season, else career (until the user picks). */
  function scopeNow(pc: Partial<Record<ChartSlot, PlayerId[]>>, careers: Readonly<Record<PlayerId, LeagueLine>>): StatScope {
    if (scope) return scope;
    const ids = new Set(PACKAGES[pkg].slots.flatMap((s) => pc[s] ?? []));
    for (const id of ids) if (productionOf(state, id, 'season', 'QB').gp > 0) return 'season';
    return [...ids].some((id) => (careers[id]?.gp ?? 0) > 0 || productionOf(state, id, 'career', 'QB').gp > 0) ? 'career' : 'season';
  }

  /** One spot: ≡ handle and player (sticky left), age, fit, key ratings, production, 📌 and ⋯ (sticky right). */
  function slotTable(slot: ChartSlot, ids: readonly PlayerId[], locked: boolean, sc: StatScope, careers: Readonly<Record<PlayerId, LeagueLine>>): HTMLElement {
    const spec = CHART_SLOTS[slot], keys = keyRatingsFor(slot, C.keyRatings);
    const fits = ids.map((id) => slotFit(state, id, slot));
    const prods = ids.map((id) => productionOf(state, id, sc, slot, sc === 'career' ? careers[id] ?? null : null));
    const stats = statColumnsFor(slot, prods);
    // Sortable columns (cells for sortOrder; column 0 is the depth order itself): age, fit, key ratings, stats.
    interface Col { label: string; help: string; cell: (i: number) => Cell; show: (i: number) => string }
    const fix = (v: number | null, d: number): string => (v === null || !Number.isFinite(v) ? '–' : v.toFixed(d));
    const part = (i: number, k: FitKey): number | null => fits[i]!.components.find((c) => c.key === k)?.value ?? null;
    const cols: Col[] = [
      { label: 'Age', help: 'Age this season', cell: (i) => ageOf(state.players[ids[i]!]!, state.clock.year), show: (i) => String(ageOf(state.players[ids[i]!]!, state.clock.year)) },
      { label: 'Fit', help: `Overall at ${spec.label}`, cell: (i) => fits[i]!.overall, show: (i) => String(fits[i]!.overall) },
      ...keys.map((k): Col => ({ label: FIT_SHORT[k] ?? fitLabel(k), help: `${fitLabel(k)} (a key rating here)`, cell: (i) => part(i, k), show: (i) => fix(part(i, k), 0) })),
      ...stats.map((c): Col => ({ label: c.label, help: `${c.help} (${sc === 'season' ? 'this season' : 'career'})`, cell: (i) => c.value(prods[i]!), show: (i) => fix(c.value(prods[i]!), c.decimals) })),
    ];
    const sort = sorts[slot] ?? null, sorted = !!sort && sort.col > 0 && sort.col <= cols.length;
    const rows = ids.map((_, i) => [i, ...cols.map((c) => c.cell(i))] as Cell[]);
    const order = sorted ? sortOrder(rows, sort) : ids.map((_, i) => i);
    const th = (label: string, col: number, help: string, numeric: boolean, cls = ''): HTMLElement => {
      const on = sorted && sort!.col === col;
      const b = el('button', { className: `ds-th${on ? ' on' : ''}`, text: `${label}${on ? (sort!.dir === 'asc' ? ' ↑' : ' ↓') : ''}`, onClick: () => {
        const nextSorts = { ...sorts };
        if (col === 0) delete nextSorts[slot]; else nextSorts[slot] = nextSort(on ? sort : null, col, numeric);
        sorts = nextSorts;
        draw();
      } });
      const cell = el('th', { className: `${numeric ? 'n' : ''} ${cls}`.trim() }, [b]);
      cell.title = help;
      cell.setAttribute('aria-sort', on ? (sort!.dir === 'asc' ? 'ascending' : 'descending') : 'none');
      return cell;
    };
    const headRow = el('tr', {}, [
      th(sorted ? '↺ Depth order' : 'Depth', 0, sorted ? 'Back to depth order (sorting only changes the view)' : 'In depth order: drag ≡ to change it', false, 'dc-pc'),
      ...cols.map((c, i) => th(c.label, i + 1, c.help, true)),
      el('th', { className: 'dc-pn' }, [el('span', { className: 'dc-sr', text: 'Pin' })]),
      el('th', { className: 'dc-ac' }, [el('span', { className: 'dc-sr', text: 'Options' })]),
    ]);
    const body = el('tbody');
    shownIn[slot] = order.map((i) => ids[i]!);
    for (const i of order) body.appendChild(depthRow(slot, ids[i]!, i, cols.map((c) => c.show(i)), sorted));
    if (!ids.length) {
      const td = el('td', { className: 'dc-none', text: 'Nobody here yet: drag a player in, or + Add' });
      td.colSpan = cols.length + 3;
      body.appendChild(el('tr', {}, [td]));
    }
    const table = el('table', { className: `ds-table dc-tbl${sorted ? ' sorted' : ''}` }, [el('thead', {}, [headRow]), body]);
    const scroll = el('div', { className: 'ds-table-scroll dc-scroll' }, [table]);
    scroll.dataset['x'] = slot;
    scroll.addEventListener('scroll', () => { xs[slot] = scroll.scrollLeft; }, { passive: true });
    const lock = el('button', { className: `dc-sm wide${locked ? ' on' : ''}`, text: locked ? 'Locked' : 'Lock', onClick: () => commit(toggleLock(state, teamId, pkg, slot)) });
    lock.title = 'Auto-fill leaves a locked spot alone';
    lock.setAttribute('aria-pressed', String(locked));
    const add = el('button', { className: 'dc-sm wide', text: '+ Add', onClick: () => select(slot) });
    add.setAttribute('aria-label', `Candidates for ${spec.label}`);
    const note = sorted ? el('p', { className: 'dc-sorted', text: `Sorted by ${cols[sort!.col - 1]!.label} to read: the depth is unchanged. Tap ↺ Depth order to drag again.` }) : null;
    const grp = el('section', { className: `dc-grp${selected === slot ? ' on' : ''}` }, kids([
      el('header', { className: 'dc-gh' }, [el('b', { text: spec.short }), el('span', { text: spec.label }), lock, add]),
      note,
      el('div', { className: 'ds-table-wrap dc-wrap' }, [scroll]),
    ]));
    grp.dataset['grp'] = slot;
    return grp;
  }

  function depthRow(slot: ChartSlot, id: PlayerId, i: number, cells: readonly string[], sorted: boolean): HTMLElement {
    const p = state.players[id]!, f = slotFit(state, id, slot), pinned = pinOf(state, teamId, id)?.slot === slot, hurt = !!p.injury && p.injury.weeksOut > 0;
    const grab = el('button', { className: 'dc-grab', text: '≡' });
    grab.dataset['id'] = id;
    grab.dataset['slot'] = slot;
    grab.dataset['i'] = String(i);
    grab.setAttribute('aria-label', `${p.firstName} ${p.lastName}, ${i === 0 ? 'starter' : `number ${i + 1}`} at ${CHART_SLOTS[slot].short}. Drag or use the arrow keys to move him; Enter for options`);
    grab.disabled = sorted;
    if (sorted) grab.title = 'Back to depth order to drag';
    const who = el('div', { className: 'dc-pw' }, kids([
      grab,
      el('span', { className: 'dc-dn', text: i === 0 ? 'S' : String(i + 1) }),
      o.face ? o.face(id) : null,
      ((b: HTMLButtonElement) => { b.setAttribute('aria-label', `${p.firstName} ${p.lastName}: player card`); return b; })(el('button', { className: 'dc-nm', onClick: () => card(id, () => shownIn[slot] ?? []) }, kids([
        el('span', { className: 'dc-ln', text: `${p.firstName.slice(0, 1)}. ${p.lastName}` }),
        el('span', { className: 'dc-sub' }, kids([
          el('span', { text: `#${p.jersey}` }),
          !f.natural && !isRoleSlot(slot) ? el('span', { className: 'dc-pos', text: p.position }) : null,
          pinned ? el('span', { className: 'dc-pin', text: '📌' }) : null,
          hurt ? el('span', { className: 'dc-hurt', text: `out ${p.injury!.weeksOut}w` }) : null,
        ])),
      ]))),
    ]));
    const more = el('button', { className: 'dc-sm', text: '⋯', onClick: () => openMenu(slot, id) });
    more.setAttribute('aria-label', `Options for ${p.lastName}: move, pin, card`);
    const tr = el('tr', { className: `dc-r${hurt ? ' hurt' : ''}` }, [
      el('td', { className: 'dc-pc' }, [who]),
      ...cells.map((t) => el('td', { className: 'n', text: t })),
      el('td', { className: 'dc-pn' }, [pinButton(id, slot, i)]),
      el('td', { className: 'dc-ac' }, [more]),
    ]);
    tr.dataset['id'] = id;
    tr.dataset['i'] = String(i);
    return tr;
  }

  // ---------- moving rows: drag, keys, menu ----------

  /** The state after dropping `id` (from `from`, place `fi`) on a target; `state` itself when nothing changes. */
  function dropped(id: PlayerId, from: ChartSlot, fi: number, t: Target): FranchiseState {
    if (t.kind === 'disc') return t.slot === from ? reorderSlot(state, teamId, pkg, from, id, 0) : moveBetween(state, teamId, pkg, from, t.slot, id, 0);
    if (t.slot === from) return reorderSlot(state, teamId, pkg, from, id, t.at > fi ? t.at - 1 : t.at);
    return moveBetween(state, teamId, pkg, from, t.slot, id, t.at);
  }

  /** "Z #2 · fit 71 · Base +1 · Pass +2": where he'd land and what it does to the ratings. */
  function previewNodes(id: PlayerId, from: ChartSlot, t: Target, next: FranchiseState): Node[] {
    if (next === state) return [el('span', { text: 'no change' })];
    const d = ratingDeltas(state, next, teamId);
    let unit: { id: UnitId; v: number } | null = null;
    for (const [k, v] of Object.entries(d) as [string, number][]) if (k in DEFAULT_CHART_CONFIG.units && (!unit || Math.abs(v) > Math.abs(unit.v))) unit = { id: k as UnitId, v };
    const fit = t.slot !== from ? slotFit(state, id, t.slot).overall : null;
    const lost = t.slot !== from && pinOf(state, teamId, id)?.slot === from;
    return kids([
      el('span', { className: 'dc-gw', text: placeOf(next, id, t.slot) }),
      fit !== null ? el('span', { className: 'dc-du', text: `fit ${fit}` }) : null,
      el('span', { className: 'dc-du', text: PACKAGES[pkg].short }), badge(d[pkg]) ?? el('span', { className: 'dc-du', text: '±0' }),
      unit ? el('span', { className: 'dc-du', text: C.short[unit.id] }) : null, unit ? badge(unit.v) : null,
      lost ? el('span', { className: 'dc-du', text: '· unpins him' }) : null,
    ]);
  }

  /** Drag a row by its handle (mouse, pen or touch; no long-press on the handle); a tap on it opens the menu. */
  function wireRows(root: HTMLElement): void {
    interface Drag {
      id: PlayerId; from: ChartSlot; fi: number; pid: number; sx: number; sy: number; x: number; y: number; lifted: boolean;
      row: HTMLElement | null; ghost: HTMLElement | null; t: Target | null; key: string; next: FranchiseState; raf: number;
    }
    let d: Drag | null = null;
    const clearMarks = (): void => {
      for (const e of root.querySelectorAll('.drop-before, .drop-after, .drop-into')) e.classList.remove('drop-before', 'drop-after', 'drop-into');
      for (const e of root.querySelectorAll('.dc-svg .tgt')) e.classList.remove('tgt');
    };
    const end = (): void => {
      if (!d) return;
      cancelAnimationFrame(d.raf);
      d.ghost?.remove();
      d.row?.classList.remove('lift');
      root.classList.remove('dragging');
      clearMarks();
      d = null;
    };
    const listOf = (slot: ChartSlot): readonly PlayerId[] => teamChart(state, teamId).packages[pkg][slot] ?? [];
    const targetAt = (x: number, y: number): Target | null => {
      const hit = document.elementFromPoint(x, y);
      if (!hit) return null;
      const disc = hit.closest('.dc-svg [data-slot]');
      if (disc) return { kind: 'disc', slot: disc.getAttribute('data-slot') as ChartSlot };
      const grp = hit.closest<HTMLElement>('[data-grp]');
      if (!grp) return null;
      const slot = grp.dataset['grp'] as ChartSlot, table = grp.querySelector('table'), n = listOf(slot).length;
      if (!table || table.classList.contains('sorted')) return { kind: 'list', slot, at: n };
      for (const r of table.querySelectorAll<HTMLElement>('tbody tr[data-id]')) { const b = r.getBoundingClientRect(); if (y < b.top + b.height / 2) return { kind: 'list', slot, at: Number(r.dataset['i']) }; }
      return { kind: 'list', slot, at: n };
    };
    const mark = (t: Target): void => {
      clearMarks();
      if (t.kind === 'disc') { root.querySelector(`.dc-svg [data-slot="${t.slot}"]`)?.classList.add('tgt'); return; }
      const grp = root.querySelector<HTMLElement>(`[data-grp="${t.slot}"]`), table = grp?.querySelector('table');
      if (!grp || !table) return;
      const rows = [...table.querySelectorAll<HTMLElement>('tbody tr[data-id]')];
      const r = table.classList.contains('sorted') ? undefined : rows.find((x) => Number(x.dataset['i']) === t.at);
      if (r) r.classList.add('drop-before'); else if (rows.length && !table.classList.contains('sorted')) rows[rows.length - 1]!.classList.add('drop-after'); else grp.classList.add('drop-into');
    };
    const track = (): void => {
      if (!d || !d.lifted) return;
      d.ghost!.style.setProperty('transform', `translate(${Math.round(d.x + 16)}px, ${Math.round(d.y - 26)}px)`);
      const t = targetAt(d.x, d.y), key = t ? `${t.kind}:${t.slot}:${t.kind === 'list' ? t.at : ''}` : '';
      if (key === d.key) return;
      d.key = key; d.t = t;
      if (!t) { clearMarks(); d.next = state; d.ghost!.replaceChildren(el('b', { text: nameOf(d.id) }), el('span', { className: 'dc-du', text: 'drop on a spot' })); return; }
      mark(t);
      d.next = dropped(d.id, d.from, d.fi, t);
      d.ghost!.replaceChildren(el('b', { text: nameOf(d.id) }), ...previewNodes(d.id, d.from, t, d.next));
    };
    const tick = (): void => {
      if (!d) return;
      const sc = root.querySelector<HTMLElement>('.dc-body');
      if (sc && d.lifted) {
        const b = sc.getBoundingClientRect(), E = C.autoScroll.edge, S = C.autoScroll.speed;
        const v = d.y < b.top + E ? -S * Math.min(1, (b.top + E - d.y) / E) : d.y > b.bottom - E ? S * Math.min(1, (d.y - b.bottom + E) / E) : 0;
        if (v) { const was = sc.scrollTop; sc.scrollTop += v; if (sc.scrollTop !== was) { d.key = '#'; track(); } }
      }
      d.raf = requestAnimationFrame(tick);
    };
    root.addEventListener('pointerdown', (e) => {
      const g = (e.target as Element).closest<HTMLButtonElement>('.dc-grab');
      if (!g || g.disabled || e.button > 0 || d) return;
      e.preventDefault();
      d = { id: g.dataset['id']!, from: g.dataset['slot'] as ChartSlot, fi: Number(g.dataset['i']), pid: e.pointerId, sx: e.clientX, sy: e.clientY, x: e.clientX, y: e.clientY, lifted: false, row: g.closest('tr'), ghost: null, t: null, key: '', next: state, raf: 0 };
      g.setPointerCapture(e.pointerId);
      d.raf = requestAnimationFrame(tick);
    });
    root.addEventListener('pointermove', (e) => {
      if (!d || e.pointerId !== d.pid) return;
      d.x = e.clientX; d.y = e.clientY;
      if (!d.lifted && Math.hypot(d.x - d.sx, d.y - d.sy) > C.dragSlop) {
        d.lifted = true;
        d.row?.classList.add('lift');
        root.classList.add('dragging');
        d.ghost = el('div', { className: 'dc-ghost' });
        d.ghost.setAttribute('aria-hidden', 'true');
        root.appendChild(d.ghost);
      }
      track();
    });
    root.addEventListener('pointerup', (e) => {
      if (!d || e.pointerId !== d.pid) return;
      const was = d;
      if (!was.lifted) { end(); openMenu(was.from, was.id); return; }
      was.x = e.clientX; was.y = e.clientY; was.key = '#'; track();
      const next = was.next, t = was.t;
      end();
      if (t && next !== state) { said = `${nameOf(was.id)} moved to ${placeOf(next, was.id, t.slot)}`; commit(next); }
    });
    root.addEventListener('pointercancel', end);
    root.addEventListener('keydown', (e) => {
      const g = (e.target as Element).closest<HTMLElement>('.dc-grab');
      if (!g) return;
      const id = g.dataset['id']!, slot = g.dataset['slot'] as ChartSlot, i = Number(g.dataset['i']);
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); keyMove(slot, id, i + (e.key === 'ArrowUp' ? -1 : 1)); }
      else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openMenu(slot, id); }
    });
  }

  const nameOf = (id: PlayerId): string => { const p = state.players[id]!; return `${p.firstName.slice(0, 1)}. ${p.lastName}`; };
  const placeOf = (s: FranchiseState, id: PlayerId, slot: ChartSlot): string => {
    const at = (teamChart(s, teamId).packages[pkg][slot] ?? []).indexOf(id);
    return `${CHART_SLOTS[slot].short} ${at === 0 ? 'starter' : `#${at + 1}`}`;
  };

  /** Arrow keys on a handle (and the menu's Move up/down): one place; focus stays on his handle. */
  function keyMove(slot: ChartSlot, id: PlayerId, to: number): void {
    const n = (teamChart(state, teamId).packages[pkg][slot] ?? []).length;
    if (to < 0 || to >= n) return;
    const next = reorderSlot(state, teamId, pkg, slot, id, to);
    focusAfter = { slot, id };
    said = next === state ? `${nameOf(id)} stays: a pinned player holds that place` : `${nameOf(id)} moved to ${placeOf(next, id, slot)}`;
    commit(next);
  }

  function openMenu(slot: ChartSlot, id: PlayerId): void { menu = { slot, id, moveTo: false }; draw(); }

  /** A row's options: move up/down, move to another spot (with its rating change), 📌, card, follow, remove. */
  function menuSheet(m: { slot: ChartSlot; id: PlayerId; moveTo: boolean }): HTMLElement | null {
    const list = teamChart(state, teamId).packages[pkg][m.slot] ?? [], i = list.indexOf(m.id), p = state.players[m.id];
    if (i < 0 || !p) return null;
    const close = (): void => { menu = null; focusAfter = { slot: m.slot, id: m.id }; draw(); };
    const item = (text: string, on: () => void, disabled = false): HTMLButtonElement => { const b = el('button', { className: 'dc-mi', text, onClick: on }); b.disabled = disabled; return b; };
    const pinned = pinOf(state, teamId, m.id)?.slot === m.slot;
    const targets = m.moveTo ? PACKAGES[pkg].slots.filter((s) => s !== m.slot).map((s) => {
      const next = moveBetween(state, teamId, pkg, m.slot, s, m.id, 0);
      return el('button', { className: 'dc-mi dc-mt', onClick: () => { said = `${nameOf(m.id)} moved to ${placeOf(next, m.id, s)}`; commit(next); } }, [
        el('b', { text: CHART_SLOTS[s].short }), el('span', { className: 'dc-mtl', text: CHART_SLOTS[s].label }), el('span', { className: 'dc-mtp' }, previewNodes(m.id, m.slot, { kind: 'disc', slot: s }, next).slice(1)),
      ]);
    }) : [];
    const mv = item(m.moveTo ? 'Move to… (he starts at the spot you pick)' : 'Move to…', () => { menu = { ...m, moveTo: !m.moveTo }; draw(); });
    mv.setAttribute('aria-expanded', String(m.moveTo));
    const sheet = el('div', { className: 'dc-menu' }, kids([
      el('div', { className: 'dc-mh' }, [el('b', { text: `${p.firstName} ${p.lastName}` }), el('span', { text: `${i === 0 ? 'Starter' : `#${i + 1}`} at ${CHART_SLOTS[m.slot].label}` })]),
      item('↑ Move up', () => keyMove(m.slot, m.id, i - 1), i === 0),
      item('↓ Move down', () => keyMove(m.slot, m.id, i + 1), i >= list.length - 1),
      mv,
      ...targets,
      item(pinned ? '📌 Unpin' : `📌 Pin him here (${i === 0 ? 'starter' : `#${i + 1}`})`, () => commit(pinned ? unpinPlayer(state, teamId, m.id) : pinPlayer(state, teamId, m.id, m.slot, i))),
      pinned ? el('p', { className: 'dc-why', text: `📌 ${p.lastName}: ${C.pinNote}` }) : null,
      item('Player card', () => { menu = null; draw(); card(m.id, () => shownIn[m.slot] ?? []); }),
      o.follow ? item(o.follow.is(m.id) ? '★ Following (tap to stop)' : '☆ Follow his career', () => { o.follow?.toggle(m.id); draw(); }) : null,
      item(`Remove from ${CHART_SLOTS[m.slot].short}`, () => commit(removeFromSlot(state, teamId, pkg, m.slot, m.id))),
      item('Cancel', close),
    ]));
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-label', `Options for ${p.firstName} ${p.lastName}`);
    sheet.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); close(); } });
    return el('div', { className: 'dc-menuwrap' }, [el('div', { className: 'dc-scrim', onClick: close }), sheet]);
  }

  function swapButton(slot: ChartSlot): HTMLElement {
    const b = el('button', { className: 'dc-sm wide', text: C.swap, onClick: () => { armed = slot; selected = null; draw(); } });
    b.title = C.swapHint;
    return b;
  }

  function sheet(slot: ChartSlot): HTMLElement {
    const chart = teamChart(state, teamId), list = chart.packages[pkg][slot] ?? [], spec = CHART_SLOTS[slot];
    const locked = isLocked(chart, pkg, slot);
    const depth = list.map((id, i) => {
      const p = state.players[id]!, f = slotFit(state, id, slot);
      return el('div', { className: 'dc-dep' }, kids([
        el('span', { className: 'dc-dn', text: i === 0 ? 'Starter' : `${i + 1}` }),
        el('span', { className: 'dc-who' }, kids([o.face ? o.face(id) : null, el('span', { className: 'dc-ln', text: `${p.firstName} ${p.lastName}` })])),
        el('b', { text: String(f.overall) }),
        o.follow ? followStar(id) : null,
        pinButton(id, slot, i),
        i > 0 ? el('button', { className: 'dc-sm', text: '↑', onClick: () => commit(placePlayer(state, teamId, pkg, slot, id, i - 1)) }) : null,
        el('button', { className: 'dc-sm', text: '×', onClick: () => commit(removeFromSlot(state, teamId, pkg, slot, id)) }),
      ]));
    });
    const rows = candidatesFor(state, teamId, pkg, slot, filter);
    const starter = list[0] ?? null, at = picked ? rows.findIndex((r) => r.id === picked) : -1;
    if (at >= shown) shown = at + 1;
    if (picked && picked !== starter && compare === null && at >= 0) compare = picked;
    candidatesShown = rows.slice(0, shown).map((r) => r.id);
    const cands = rows.slice(0, shown).map((r) => {
      const pv = r.depth === 0 ? null : previewMove(state, teamId, pkg, slot, r.id);
      const tag = r.natural ? null : el('span', { className: 'dc-pos', text: `${r.position} · ${Math.round(r.familiarity * 100)}%` });
      const where = r.depth === 0 ? 'starting here' : r.startsAt ? `starts at ${CHART_SLOTS[r.startsAt].short}` : r.depth > 0 ? `#${r.depth + 1} here` : '';
      return el('div', { className: `dc-cand${r.depth === 0 ? ' cur' : ''}${r.injured ? ' hurt' : ''}${r.id === picked ? ' pick' : ''}` }, [
        el('button', { className: 'dc-cmain', onClick: () => { if (pv) commit(pv.after); } }, kids([
          el('b', { className: 'dc-cf', text: String(r.fit) }),
          el('span', { className: 'dc-cn' }, kids([el('span', { text: `#${r.jersey} ${r.name}` }), tag, where ? el('em', { text: where }) : null])),
          el('span', { className: 'dc-cd' }, kids([badge(pv?.pkg), pv?.unit ? el('span', { className: 'dc-du', text: UNIT_LABEL(pv.unit.id) }) : null, pv?.unit ? badge(pv.unit.delta) : null])),
          el('span', { className: 'dc-why', text: r.why }),
          learnLine(r.id, slot),
        ])),
        el('div', { className: 'dc-cact' }, kids([
          r.depth < 0 ? el('button', { className: 'dc-sm', text: '+', onClick: () => commit(placePlayer(state, teamId, pkg, slot, r.id, list.length)) }) : null,
          starter && r.id !== starter ? el('button', { className: `dc-sm${compare === r.id ? ' on' : ''}`, text: '⇄', onClick: () => { compare = compare === r.id ? null : r.id; draw(); } }) : null,
          cardLink(r.id),
        ])),
      ]);
    });
    const cmp = compare && starter && compare !== starter ? compareView(slot, starter, compare) : null;
    const chip = (f: CandidateFilter, label: string): HTMLElement => el('button', { className: `dc-chip${filter === f ? ' on' : ''}`, text: label, onClick: () => { filter = f; shown = C.pageSize; draw(); } });
    return el('aside', { className: `dc-sheet${fresh ? ' enter' : ''}` }, kids([
      el('div', { className: 'dc-sh' }, [
        el('b', { text: spec.label }),
        el('button', { className: `dc-sm wide${locked ? ' on' : ''}`, text: locked ? 'Locked' : 'Lock', onClick: () => commit(toggleLock(state, teamId, pkg, slot)) }),
        swapButton(slot),
        el('button', { className: 'dc-sm', text: '✕', onClick: () => select(null) }),
      ]),
      ...depth,
      ...list.filter((id) => pinOf(state, teamId, id)?.slot === slot).map((id) => el('p', { className: 'dc-why', text: `📌 ${state.players[id]!.lastName}: ${C.pinNote}` })),
      cmp,
      el('div', { className: 'dc-chips' }, [chip('best', 'Best fit (anyone)'), chip('position', `${spec.position}s only`)]),
      ...cands,
      rows.length > shown ? el('button', { className: 'dc-more', text: `More (${rows.length - shown})`, onClick: () => { shown += C.pageSize; draw(); } }) : null,
    ]));
  }

  /** The bet of playing him here: now → learned, about how many games, and the technique still to learn. */
  function learnLine(id: string, slot: ChartSlot): HTMLElement | null {
    const p = state.players[id];
    const o = p && !isRoleSlot(slot) ? moveOutlook(p, CHART_SLOTS[slot].position, repsOf(state, id)) : null;
    if (!o || o.repsLeft <= 0) return null;
    return el('span', { className: 'dc-learn' }, [el('b', { text: outlookLine(o) }), el('span', { text: gapsLine(o) })]);
  }

  /** 📌 Pin him to this spot: rebuilds, auto-fill and the coach keep him here (pins.ts). */
  function pinButton(id: string, slot: ChartSlot, index: number): HTMLElement {
    const on = pinOf(state, teamId, id)?.slot === slot;
    const b = el('button', { className: `dc-sm${on ? ' on' : ''}`, text: '📌', onClick: () => commit(on ? unpinPlayer(state, teamId, id) : pinPlayer(state, teamId, id, slot, index)) });
    b.setAttribute('aria-label', on ? C.pinned : C.pin);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    return b;
  }

  function followStar(id: string): HTMLElement {
    const on = o.follow?.is(id) ?? false;
    const b = el('button', { className: `dc-sm${on ? ' on' : ''}`, text: on ? '★' : '☆', onClick: () => { o.follow?.toggle(id); draw(); } });
    b.setAttribute('aria-label', on ? 'Following: tap to unfollow' : 'Follow');
    return b;
  }

  function cardLink(id: string): HTMLElement {
    const b = el('button', { className: 'dc-sm', text: 'ⓘ', onClick: () => card(id, () => candidatesShown) });
    b.setAttribute('aria-label', 'Player card');
    return b;
  }

  /**
   * The shared player card over the chart (on the page body: the chart redraws under it), stepping through `list`
   * (ids as shown). Everyone on the team's books is in its table; a candidate from elsewhere is left out of the steps.
   */
  function card(id: PlayerId, list: () => readonly PlayerId[]): void {
    if (cardTable?.of !== state) {
      const r = state.rosters[teamId];
      const ids = new Set([...(r ? [...r.active, ...r.practice, ...r.reserve] : []), ...list(), id]);
      cardTable = { of: state, t: buildTable({ ...sourceFromFranchise(state), players: [...ids].filter((x) => state.players[x]).map((x) => state.players[x]!) }) };
    }
    const t = cardTable.t, row = t.rowOf.get(id);
    if (row === undefined) return;
    const rows = (): number[] => list().map((x) => t.rowOf.get(x)).filter((x): x is number => x !== undefined);
    const open = (r: number): void => openCard({ table: t, host: document.body, open, inCompare: () => false, toggleCompare: () => undefined, list: rows }, r);
    open(row);
  }

  function compareView(slot: ChartSlot, a: string, b: string): HTMLElement {
    const c = compareAt(state, slot, a, b), pa = state.players[a]!, pb = state.players[b]!;
    const rows = c.rows.map((r) => el('div', { className: 'dc-cr' }, [
      el('b', { className: r.higher && r.a > r.b ? 'win' : '', text: String(r.a) }), el('span', { text: r.label }), el('b', { className: r.higher && r.b > r.a ? 'win' : '', text: String(r.b) }),
    ]));
    return el('section', { className: 'dc-cmp' }, [
      el('div', { className: 'dc-cr head' }, [el('b', { text: pa.lastName }), el('span', { text: `at ${CHART_SLOTS[slot].short}` }), el('b', { text: pb.lastName })]),
      ...rows,
      el('p', { className: 'dc-why', text: c.a }), el('p', { className: 'dc-why', text: c.b }),
    ]);
  }

  function draw(): void {
    // Redraws keep every scroll position (the list, the sheet, each table sideways), so a tweak never throws you back.
    const bodyY = document.querySelector('.dc-body')?.scrollTop ?? 0, sheetY = fresh ? 0 : document.querySelector('.dc-sheet')?.scrollTop ?? 0;
    const body = keepScroll(el('div', { className: 'dc-body' }, [strip(), field(), lineup()]), 'dc-body'), sh = selected ? sheet(selected) : null;
    const mn = menu ? menuSheet(menu) : null;
    if (menu && !mn) menu = null;
    const root = keepView(el('main', { className: `dc${mn ? ' menu-open' : ''}` }, kids([topBar(), tabs(), body, sh, mn])));
    wireRows(root);
    render(root);
    body.scrollTop = bodyY;
    for (const e of root.querySelectorAll<HTMLElement>('[data-x]')) { const x = xs[e.dataset['x'] as ChartSlot]; if (x) e.scrollLeft = x; }
    if (sh) sh.scrollTop = sheetY;
    if (fresh && picked) sh?.querySelector('.dc-cand.pick')?.scrollIntoView({ block: 'center' });
    if (mn) mn.querySelector<HTMLElement>('.dc-mi:not(:disabled)')?.focus();
    else if (focusAfter) {
      const g = root.querySelector<HTMLElement>(`.dc-grab[data-slot="${focusAfter.slot}"][data-id="${focusAfter.id}"]`);
      g?.focus({ preventScroll: true });
      g?.scrollIntoView({ block: 'nearest' });
    }
    focusAfter = null;
    fresh = false;
  }

  /** The package, stat scope, display sorts and sideways scrolls come back with Back (src/client/nav/keep.ts). */
  function keepView(root: HTMLElement): HTMLElement {
    return keepState(root, 'dc-view', {
      get: () => ({ pkg, scope, sorts, xs }),
      set: (v) => {
        const t = v as { pkg?: PackageId; scope?: StatScope | null; sorts?: Partial<Record<ChartSlot, SortState>>; xs?: Partial<Record<ChartSlot, number>> } | null;
        if (!t || typeof t !== 'object') return true;
        const next = { pkg: t.pkg && (PACKAGE_IDS as readonly string[]).includes(t.pkg) ? t.pkg : pkg, scope: t.scope ?? null, sorts: t.sorts ?? {}, xs: t.xs ?? {} };
        if (sameState(next, { pkg, scope, sorts, xs })) return true;
        if (next.pkg !== pkg) selected = null;
        ({ pkg, scope, sorts, xs } = next);
        draw();
        return true;
      },
    });
  }

  draw();
}

/** Where a dragged row would land: a place in a spot's list, or a disc on the field (he starts there). */
type Target = { kind: 'list'; slot: ChartSlot; at: number } | { kind: 'disc'; slot: ChartSlot };
type LeagueLine = { gp: number; line: Production['line'] };

const storage = (): Storage | null => { try { return window.localStorage; } catch { return null; } };
const stored = (key: string): boolean => { try { return storage()?.getItem(key) === '1'; } catch { return false; } };
const remember = (key: string): void => { try { storage()?.setItem(key, '1'); } catch { /* blocked: the tip shows again next time */ } };
