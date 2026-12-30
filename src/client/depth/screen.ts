/**
 * The depth chart screen, phone first. One list per spot in the package (QB, RB, X, Z …), rows labelled Starter, 2nd,
 * 3rd …; each row: face, name, age and the spot's key ratings, his fit, 📌 and the ≡ handle. Press and hold the ≡
 * (or the row, ~¼ s) to lift him, drag up or down to reorder, or onto another spot's list (or its disc on the small
 * field at the top) to move him there; the other rows open a gap where he'd land and a tag on the lifted row says
 * what it does to the ratings. Tap a row (or the ≡) for its sheet: ▲ / ▼, Move to…, 📌, player card, follow, remove.
 * Arrow keys on the ≡ move him one place. The sheet's Player card (and a candidate's ⓘ) opens the shared card over
 * the chart; it swipes through that list. The field is an overview: tap a disc to jump to that spot's list.
 * Undo/redo, auto-fill, Lock and 📌 pins as before. Logic is in src/franchise/chart (pure: order.ts moves); this
 * file only draws.
 */
import {
  autoFill, candidatesFor, depthPlace, dropMove, keyRatingsFor, moveBetween, ratingDeltas, reorderSlot, FIT_SHORT, fitLabel, gapsLine, isRoleSlot, moveOutlook, outlookLine, repsOf, chartIssues, compareAt, CHART_SLOTS, isLocked, PACKAGE_IDS, PACKAGES, packageRating, placePlayer, previewMove,
  changePosition, removeFromSlot, slotFit, teamChart, toggleLock, unitRatings, DEFAULT_CHART_CONFIG, pinOf, pinPlayer, unpinPlayer,
  type CandidateFilter, type ChartSlot, type FitKey, type FranchiseState, type PackageId, type PlayerId, type TeamId, type UnitId,
} from '../../franchise';
import { buildTable, sourceFromFranchise, type Table } from '../../franchise/explore';
import { openCard } from '../explore/card';
import { exploreHooks, registerExploreHooks } from '../explore/hooks';
import type { Position, Side } from '../../franchise';
import { moveProgress, progressWords } from '../../league/moved_snaps';
import { coachLines, groupLine } from './words';
import { hurtNow, outWords, wellAgain } from '../../league/myseason/hurt';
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
  /** The line in a row's sheet for a player pinned there. */
  pinNote: string;
  /** Key ratings under each name (the slot's heaviest fit parts) (2). */
  keyRatings: number;
  /** Press-and-hold before a row lifts (ms) (250). A mouse on the ≡ lifts at once once it moves `dragSlop` px. */
  holdMs: number;
  /** Pixels a finger may move during the hold before it counts as a scroll and the lift is off (8). */
  dragSlop: number;
  /** Auto-scroll while dragging: within `edge` px of the list's top or bottom, up to `speed` px a frame. */
  autoScroll: { edge: number; speed: number };
  /** Rows sliding to open the gap, and the dropped row settling (ms). */
  slideMs: number;
  /** A short buzz on lift and drop where the device has one (ms; 0 = never). */
  buzzMs: number;
  /** The one-line first-visit tip, and where its "got it" is remembered. */
  coach: string;
  coachKey: string;
  /** Your coach's in-season changes shown above the lists, newest first (3). */
  coachChanges: number;
}

export const DEPTH_SCREEN: DepthScreenConfig = {
  pageSize: 12,
  undoLimit: 60,
  units: { offense: ['passing', 'rushing', 'protection'], defense: ['passRush', 'runDefense', 'coverage'], special: ['special'] },
  short: { team: 'Team', offense: 'Off', defense: 'Def', passing: 'Pass', rushing: 'Run', protection: 'Block', passRush: 'Rush', runDefense: 'Run D', coverage: 'Cover', special: 'Special' },
  pin: 'Pin him here: the coach keeps him at this spot through every rebuild',
  pinned: 'Pinned here: the coach keeps him at this spot (tap to unpin)',
  pinNote: 'pinned to this spot. Rebuilds and the coach keep him here; hurt, he sits until healed, then returns here.',
  keyRatings: 2,
  holdMs: 250,
  dragSlop: 8,
  autoScroll: { edge: 64, speed: 14 },
  slideMs: 160,
  buzzMs: 8,
  coach: 'Hold ≡ and drag to change the order, or onto another position to move him there. Tap a player for ▲ ▼ and Move to…',
  coachKey: 'football-game.depth-coach.v2',
  coachChanges: 3,
};

const UNIT_LABEL = (u: UnitId): string => DEFAULT_CHART_CONFIG.units[u].label;
const signed = (n: number): string => (n > 0 ? `+${n}` : String(n));
const badge = (n: number | undefined): HTMLElement | null => (n ? el('span', { className: `dc-d ${n > 0 ? 'up' : 'down'}`, text: signed(n) }) : null);
const kids = (xs: (Node | null | false)[]): Node[] => xs.filter((x): x is Node => !!x);
const shortOf = (k: FitKey): string => FIT_SHORT[k] ?? fitLabel(k);

export interface DepthScreenOptions {
  state: FranchiseState;
  teamId: TeamId;
  /** Every change (commit, undo, redo) hands the new state back. */
  onChange: (s: FranchiseState) => void;
  onExit: () => void;
  config?: DepthScreenConfig;
  /** Open on this slot's candidates sheet (in its first package, or `pkg`), with this player's row picked out; `sheet: false` opens the package at that spot's list. */
  focus?: { slot: ChartSlot; pkg?: PackageId; playerId?: string; sheet?: boolean };
  /** A player's face for the depth rows (src/client/faces' row size); absent: names only. */
  face?: (id: string) => Node | null;
  /** Follow a player's career from his row's sheet (careers); absent: no star. */
  follow?: { is: (id: string) => boolean; toggle: (id: string) => void };
}

/** The first package that has a slot. */
export const packageOf = (slot: ChartSlot): PackageId => PACKAGE_IDS.find((p) => (PACKAGES[p].slots as readonly ChartSlot[]).includes(slot)) ?? 'off_base';

/** Open the depth chart for one team in `#app`. */
export function openDepthChart(o: DepthScreenOptions): void {
  const C = o.config ?? DEPTH_SCREEN, hist = refHistory<FranchiseState>(C.undoLimit);
  const f = o.focus;
  let state = o.state, teamId = o.teamId, pkg: PackageId = f ? f.pkg ?? packageOf(f.slot) : 'off_base', selected: ChartSlot | null = f && f.sheet !== false ? f.slot : null, filter: CandidateFilter = 'best';
  let shown = C.pageSize, compare: string | null = null, last: Record<string, number> = {}, showIssues = false, fresh = !!f && f.sheet !== false;
  let picked = f?.playerId ?? null;
  let menu: { slot: ChartSlot; id: PlayerId; moveTo: boolean } | null = null, focusAfter: { slot: ChartSlot; id: PlayerId } | null = null, said = '';
  let landed: { slot: ChartSlot; id: PlayerId } | null = null, jumpTo: ChartSlot | null = f && f.sheet === false ? f.slot : null;
  let coach = !stored(C.coachKey);
  /** Each spot's rows as shown (depth order or the reading sort), and the candidates as listed: what a card swipes through. */
  const shownIn: Partial<Record<ChartSlot, PlayerId[]>> = {};
  let candidatesShown: PlayerId[] = [];
  /** Who is hurt this week (the season's, not kept on the players): shown, never stored in the chart. */
  const out = hurtNow(o.state);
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
  const listOf = (slot: ChartSlot, s: FranchiseState = state): readonly PlayerId[] => teamChart(s, teamId).packages[pkg][slot] ?? [];

  function topBar(): HTMLElement {
    const team = state.league.teams.find((x) => x.id === teamId);
    const pick = el('select', { className: 'dc-team' });
    pick.setAttribute('aria-label', 'Team');
    for (const t of state.league.teams) { const op = el('option', { text: teamName(t) }); op.value = t.id; op.selected = t.id === teamId; pick.appendChild(op); }
    pick.addEventListener('change', () => { teamId = pick.value; hist.past.length = 0; hist.future.length = 0; last = {}; selected = null; draw(); });
    const ib = (text: string, label: string, on: () => void, disabled = false): HTMLButtonElement => {
      const b = el('button', { className: 'dc-ib', text, onClick: on }); b.setAttribute('aria-label', label); b.disabled = disabled; return b;
    };
    const auto = el('button', { className: 'dc-auto', text: 'Auto', onClick: () => commit(autoFill(state, teamId, [pkg])) });
    auto.title = 'Fill this package by fit (locked spots and 📌 pins stay)';
    return el('header', { className: 'dc-top' }, [
      ib('‹', 'Back', o.onExit),
      el('div', { className: 'dc-title' }, [el('b', { text: 'Depth chart' }), team ? pick : el('span', { text: teamId })]),
      ib('↶', 'Undo', () => step('undo'), hist.past.length === 0),
      ib('↷', 'Redo', () => step('redo'), hist.future.length === 0),
      auto,
    ]);
  }

  function tabs(): HTMLElement {
    const side = PACKAGES[pkg].side;
    const sides = (['offense', 'defense', 'special'] as const).map((s) =>
      el('button', { className: `dc-seg${s === side ? ' on' : ''}`, text: s === 'special' ? 'Special' : s === 'offense' ? 'Offense' : 'Defense', onClick: () => { pkg = PACKAGE_IDS.find((p) => PACKAGES[p].side === s)!; select(null); } }));
    const chips = PACKAGE_IDS.filter((p) => PACKAGES[p].side === side).map((p) =>
      el('button', { className: `dc-chip${p === pkg ? ' on' : ''}`, onClick: () => { pkg = p; select(null); } }, kids([el('span', { text: PACKAGES[p].short }), el('b', { text: String(packageRating(state, teamId, p)) }), badge(last[p])])));
    return el('nav', { className: 'dc-tabs' }, [el('div', { className: 'dc-segs' }, sides), el('div', { className: 'dc-chips' }, chips), el('p', { className: 'dc-group', text: groupLine(pkg) })]);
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

  /** The small field overview: each spot's starter's fit; tap (or Enter on) a disc to jump to its list. */
  function field(): HTMLElement {
    const chart = teamChart(state, teamId), pc = chart.packages[pkg];
    const views: SlotView[] = PACKAGES[pkg].slots.map((slot) => {
      const id = pc[slot]?.[0], fv = id ? slotFit(state, id, slot) : null;
      return { slot, fit: fv ? fv.overall : null, warn: !!fv && !isRoleSlot(slot) && fv.familiarity < DEFAULT_CHART_CONFIG.warnFamiliarity, locked: isLocked(chart, pkg, slot), selected: false, target: false };
    });
    const svg = mount(drawField(pkg, views));
    const go = (g: Element | null): void => { const s = g?.getAttribute('data-slot') as ChartSlot | null; if (s) jump(s); };
    svg.addEventListener('click', (e) => go((e.target as Element).closest('[data-slot]')));
    svg.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go((e.target as Element).closest('[data-slot]')); } });
    return el('section', { className: 'dc-field' }, [svg, el('p', { className: 'dc-hint', text: 'Tap a position to jump to its list' })]);
  }

  /** Scroll a spot's list into view and flash its header. */
  function jump(slot: ChartSlot): void {
    const g = document.querySelector<HTMLElement>(`.dc [data-grp="${slot}"]`);
    if (!g) return;
    g.scrollIntoView({ block: 'start', behavior: reduced() ? 'auto' : 'smooth' });
    g.classList.remove('flash');
    void g.offsetWidth;
    g.classList.add('flash');
  }

  /** The issues line, the first-visit tip, then each spot's list. */
  function lineup(): HTMLElement {
    const chart = teamChart(state, teamId), pc = chart.packages[pkg];
    const issues = chartIssues(wellAgain(state), teamId).filter((i) => i.path.includes(`.${pkg}`));
    const errs = issues.filter((i) => i.level === 'error').length, warns = issues.length - errs;
    const words = [errs ? `${errs} ${errs === 1 ? 'problem' : 'problems'} to fix` : '', warns ? `${warns} to check` : ''].filter(Boolean).join(' · ');
    const head = el('button', { className: `dc-issues${errs ? ' bad' : warns ? ' warn' : ''}`, text: issues.length ? `${errs ? '⚠ ' : ''}${words} ${showIssues ? '▴' : '▾'}` : '✓ Every position filled', onClick: () => { showIssues = !showIssues; draw(); } });
    head.setAttribute('aria-expanded', String(showIssues));
    head.disabled = !issues.length;
    let tip: HTMLElement | null = null;
    if (coach) {
      const x = el('button', { className: 'dc-x', text: '✕', onClick: () => { coach = false; remember(C.coachKey); draw(); } });
      x.setAttribute('aria-label', 'Got it: hide this tip');
      tip = el('p', { className: 'dc-coach' }, [el('span', { text: C.coach }), x]);
    }
    const live = el('p', { className: 'dc-live', text: said });
    live.setAttribute('aria-live', 'polite');
    return el('section', { className: 'dc-list' }, kids([
      ...(coachLines(state, teamId, C.coachChanges) ?? []).map((text) => el('p', { className: 'dc-coachline', text })),
      head, ...(showIssues ? issues.map((i) => el('p', { className: `dc-issue ${i.level}`, text: i.message })) : []), tip, live,
      ...PACKAGES[pkg].slots.map((slot) => slotList(slot, pc[slot] ?? [], isLocked(chart, pkg, slot))),
    ]));
  }

  /** One spot: its header (Lock, + Add), what the small ratings mean, and its rows in depth order. */
  function slotList(slot: ChartSlot, ids: readonly PlayerId[], locked: boolean): HTMLElement {
    const spec = CHART_SLOTS[slot], keys = keyRatingsFor(slot, C.keyRatings);
    const lock = el('button', { className: `dc-sm wide${locked ? ' on' : ''}`, text: locked ? 'Locked' : 'Lock', onClick: () => commit(toggleLock(state, teamId, pkg, slot)) });
    lock.title = 'Auto-fill leaves a locked spot alone';
    lock.setAttribute('aria-pressed', String(locked));
    const add = el('button', { className: 'dc-sm wide', text: '+ Add', onClick: () => select(slot) });
    add.setAttribute('aria-label', `Add a player at ${spec.label}`);
    shownIn[slot] = [...ids];
    const rows = el('ol', { className: 'dc-rows' }, ids.length ? ids.map((id, i) => depthRow(slot, id, i, keys)) : [el('li', { className: 'dc-none', text: 'Nobody here yet: drag a player here, or + Add' })]);
    rows.dataset['list'] = slot;
    rows.setAttribute('aria-label', `${spec.label} depth`);
    const grp = el('section', { className: `dc-grp${selected === slot ? ' on' : ''}` }, [
      el('header', { className: 'dc-gh' }, [el('b', { text: spec.short }), el('span', { text: spec.label }), lock, add]),
      el('p', { className: 'dc-key', text: `Fit at ${spec.short} · ${keys.map((k) => `${shortOf(k)}: ${fitLabel(k).toLowerCase()}`).join(' · ')}` }),
      rows,
    ]);
    grp.dataset['grp'] = slot;
    return grp;
  }

  function depthRow(slot: ChartSlot, id: PlayerId, i: number, keys: readonly FitKey[]): HTMLElement {
    const p = state.players[id]!, fv = slotFit(state, id, slot), pinned = pinOf(state, teamId, id)?.slot === slot, hurt = out.get(id);
    const part = (k: FitKey): string => { const v = fv.components.find((c) => c.key === k)?.value; return v === undefined ? '–' : String(Math.round(v)); };
    const place = depthPlace(i);
    const open = el('button', { className: 'dc-open', onClick: () => openMenu(slot, id) }, [
      el('span', { className: 'dc-l1' }, kids([
        el('span', { className: 'dc-ln', text: `${p.firstName.slice(0, 1)}. ${p.lastName}` }),
        !fv.natural && !isRoleSlot(slot) ? el('span', { className: 'dc-pos', text: p.position }) : null,
      ])),
      hurt ? el('span', { className: 'dc-l2 dc-hurt', text: outWords(hurt) }) : el('span', { className: 'dc-l2', text: keys.map((k) => `${shortOf(k)} ${part(k)}`).join(' · ') }),
    ]);
    open.setAttribute('aria-label', `${p.firstName} ${p.lastName}, ${place} at ${CHART_SLOTS[slot].label}, fit ${fv.overall}${hurt ? `, ${outWords(hurt)}` : ''}. Options`);
    const fit = el('span', { className: 'dc-fitv' }, [el('b', { text: String(fv.overall) }), el('span', { text: 'fit' })]);
    fit.setAttribute('aria-hidden', 'true');
    const grab = el('button', { className: 'dc-grab', text: '≡', onClick: () => openMenu(slot, id) });
    grab.dataset['id'] = id;
    grab.dataset['slot'] = slot;
    grab.setAttribute('aria-label', `Move ${p.lastName} (${place} at ${CHART_SLOTS[slot].short}): hold and drag, or arrow keys; Enter for Move to…`);
    const li = el('li', { className: `dc-row${i === 0 ? ' first' : ''}${hurt ? ' hurt' : ''}${pinned ? ' pinned' : ''}` }, kids([
      el('span', { className: 'dc-place', text: place }),
      o.face ? o.face(id) : null,
      open, fit, pinButton(id, slot, i), grab,
    ]));
    li.dataset['id'] = id;
    li.dataset['slot'] = slot;
    li.dataset['i'] = String(i);
    li.addEventListener('click', (e) => { if (!(e.target as Element).closest('button')) openMenu(slot, id); });
    return li;
  }

  // ---------- moving rows: hold and drag, keys, the row's sheet ----------

  /** "→ Z 2nd · fit 71 · Base +1 · Pass +2": where he'd land and what it does to the ratings. */
  function previewNodes(id: PlayerId, from: ChartSlot, to: ChartSlot, next: FranchiseState): Node[] {
    if (next === state) return [el('span', { className: 'dc-du', text: 'no change' })];
    const d = ratingDeltas(state, next, teamId);
    let unit: { id: UnitId; v: number } | null = null;
    for (const [k, v] of Object.entries(d) as [string, number][]) if (k in DEFAULT_CHART_CONFIG.units && (!unit || Math.abs(v) > Math.abs(unit.v))) unit = { id: k as UnitId, v };
    const fit = to !== from ? slotFit(state, id, to).overall : null;
    const lost = to !== from && pinOf(state, teamId, id)?.slot === from;
    return kids([
      el('span', { className: 'dc-gw', text: `→ ${placeOf(next, id, to)}` }),
      fit !== null ? el('span', { className: 'dc-du', text: `fit ${fit}` }) : null,
      el('span', { className: 'dc-du', text: PACKAGES[pkg].short }), badge(d[pkg]) ?? el('span', { className: 'dc-du', text: '±0' }),
      unit ? el('span', { className: 'dc-du', text: C.short[unit.id] }) : null, unit ? badge(unit.v) : null,
      lost ? el('span', { className: 'dc-du', text: '· unpins him' }) : null,
    ]);
  }

  /**
   * Hold a row (or its ≡) ~¼ s and it lifts: a copy follows the finger, his row leaves a gap that slides to where he'd
   * land (in his list or another), and a tag says what the drop does. Moving before the hold is a scroll. A mouse on
   * the ≡ lifts as soon as it moves. Release drops; Esc or a cancelled touch puts him back.
   */
  function wireRows(root: HTMLElement): void {
    interface Drag {
      id: PlayerId; from: ChartSlot; fi: number; pid: number; sx: number; sy: number; x: number; y: number;
      phase: 'wait' | 'lifted'; mouse: boolean; timer: number; row: HTMLElement;
      float: HTMLElement | null; tag: HTMLElement | null; gap: HTMLElement | null;
      to: ChartSlot | null; at: number; disc: boolean; key: string; next: FranchiseState; raf: number;
    }
    let d: Drag | null = null, eatClick = false;
    const scroller = (): HTMLElement | null => root.querySelector<HTMLElement>('.dc-body');
    const clearDisc = (): void => { for (const e of root.querySelectorAll('.dc-svg .tgt')) e.classList.remove('tgt'); for (const e of root.querySelectorAll('.dc-grp.over')) e.classList.remove('over'); };
    const end = (): void => {
      if (!d) return;
      clearTimeout(d.timer);
      cancelAnimationFrame(d.raf);
      d.float?.remove();
      d.gap?.remove();
      d.row.classList.remove('press', 'gone', 'away');
      root.classList.remove('dragging');
      clearDisc();
      d = null;
    };
    /** Label each shown row of a list by where the drop would leave him (pins included). */
    const relabel = (list: Element | null): void => {
      const slot = (list as HTMLElement | null)?.dataset['list'] as ChartSlot | undefined;
      if (!slot || !d) return;
      const order = listOf(slot, d.next);
      for (const c of list!.querySelectorAll<HTMLElement>('.dc-row:not(.gone)')) {
        const k = order.indexOf(c.dataset['id']!), pl = c.querySelector('.dc-place');
        if (k < 0 || !pl) continue;
        pl.textContent = depthPlace(k);
        c.classList.toggle('first', k === 0);
      }
    };
    /** Slide the rows of the lists a change touches from where they were (FLIP). */
    const slide = (lists: (Element | null)[], change: () => void): void => {
      const rows = lists.flatMap((l) => (l ? [...l.querySelectorAll<HTMLElement>('.dc-row:not(.gone)')] : []));
      const was = new Map(rows.map((r) => [r, r.getBoundingClientRect().top]));
      change();
      // Away from his own list his old row keeps its space (dimmed), so the lists under the finger never jump.
      if (d) d.row.classList.toggle('away', !!d.gap && d.gap.parentElement !== d.row.parentElement);
      if (reduced()) return;
      for (const [r, top] of was) {
        const dy = top - r.getBoundingClientRect().top;
        if (Math.abs(dy) > 1) r.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: C.slideMs, easing: 'cubic-bezier(.2,.8,.2,1)' });
      }
    };
    const lift = (): void => {
      if (!d || d.phase !== 'wait') return;
      d.phase = 'lifted';
      eatClick = true;
      buzz(C.buzzMs);
      const r = d.row.getBoundingClientRect();
      const float = d.row.cloneNode(true) as HTMLElement;
      float.classList.remove('press');
      float.classList.add('dc-float');
      float.setAttribute('aria-hidden', 'true');
      for (const b of float.querySelectorAll('button')) b.tabIndex = -1;
      // A cloned canvas is blank: copy the face across.
      const faces = d.row.querySelectorAll('canvas'), copies = float.querySelectorAll('canvas');
      faces.forEach((c, k) => { try { copies[k]?.getContext('2d')?.drawImage(c, 0, 0); } catch { /* not drawable yet */ } });
      const tag = el('div', { className: 'dc-tag' });
      float.appendChild(tag);
      float.style.setProperty('left', `${Math.round(r.left)}px`);
      float.style.setProperty('top', `${Math.round(r.top)}px`);
      float.style.setProperty('width', `${Math.round(r.width)}px`);
      root.appendChild(float);
      const gap = el('li', { className: 'dc-gap' });
      gap.setAttribute('aria-hidden', 'true');
      gap.style.setProperty('height', `${Math.round(r.height)}px`);
      d.row.parentElement?.insertBefore(gap, d.row);
      d.row.classList.remove('press');
      d.row.classList.add('gone');
      d.float = float; d.tag = tag; d.gap = gap;
      root.classList.add('dragging');
      track();
    };
    /** Where the finger is: a spot's list and the gap he's over (as drawn, his own row counted), or a disc. */
    const targetAt = (x: number, y: number): { to: ChartSlot; at: number; disc: boolean } | null => {
      const hit = document.elementFromPoint(x, y);
      if (!hit || !d) return null;
      const disc = hit.closest('.dc-svg [data-slot]');
      if (disc) return { to: disc.getAttribute('data-slot') as ChartSlot, at: 0, disc: true };
      const grp = hit.closest<HTMLElement>('[data-grp]');
      if (!grp) return null;
      const to = grp.dataset['grp'] as ChartSlot, n = listOf(to).length;
      for (const r of grp.querySelectorAll<HTMLElement>('.dc-row:not(.gone)')) {
        const b = r.getBoundingClientRect();
        if (y < b.top + b.height / 2) return { to, at: Number(r.dataset['i']), disc: false };
      }
      return { to, at: n, disc: false };
    };
    const track = (): void => {
      if (!d || d.phase !== 'lifted') return;
      d.float!.style.setProperty('transform', `translate(${Math.round((d.x - d.sx) * 0.15)}px, ${Math.round(d.y - d.sy)}px) scale(1.03)`);
      const t = targetAt(d.x, d.y), key = t ? `${t.disc ? 'disc' : 'list'}:${t.to}:${t.at}` : '';
      if (key === d.key) return;
      d.key = key;
      clearDisc();
      const gap = d.gap!, oldList = gap.parentElement;
      const place = d.float!.querySelector('.dc-place');
      if (!t) {
        d.to = null; d.next = state;
        if (place) place.textContent = depthPlace(d.fi);
        if (gap.nextElementSibling !== d.row) slide([oldList, d.row.parentElement], () => { d!.row.parentElement?.insertBefore(gap, d!.row); });
        relabel(d.row.parentElement);
        if (oldList !== d.row.parentElement) relabel(oldList);
        d.tag!.replaceChildren(el('span', { className: 'dc-du', text: 'Drop on a position to move him' }));
        return;
      }
      d.to = t.to; d.at = t.at; d.disc = t.disc;
      d.next = t.disc ? (t.to === d.from ? reorderSlot(state, teamId, pkg, d.from, d.id, 0) : moveBetween(state, teamId, pkg, d.from, t.to, d.id, 0)) : dropMove(state, teamId, pkg, d.from, d.fi, t.to, t.at, d.id);
      if (t.disc) {
        root.querySelector(`.dc-svg [data-slot="${t.to}"]`)?.classList.add('tgt');
        if (gap.nextElementSibling !== d.row) slide([oldList, d.row.parentElement], () => { d!.row.parentElement?.insertBefore(gap, d!.row); });
      } else {
        const grp = root.querySelector<HTMLElement>(`[data-grp="${t.to}"]`), list = grp?.querySelector('.dc-rows') ?? null;
        if (t.to !== d.from) grp?.classList.add('over');
        if (list) {
          // The gap goes where he'd really land: a pinned player keeps his place, so that can be a row off the finger.
          let host: Element | null = list, before: Element | null = null;
          if (d.next === state) { host = d.row.parentElement; before = d.row; }
          else { const order = listOf(t.to, d.next), after = order[order.indexOf(d.id) + 1]; before = after ? list.querySelector(`.dc-row:not(.gone)[data-id="${after}"]`) : null; }
          if (host && (gap.parentElement !== host || gap.nextElementSibling !== before)) slide([oldList, host], () => { host!.insertBefore(gap, before); });
        }
      }
      relabel(d.row.parentElement);
      if (!t.disc) relabel(root.querySelector(`.dc-rows[data-list="${t.to}"]`));
      if (oldList && oldList !== d.row.parentElement) relabel(oldList);
      if (place) place.textContent = depthPlace(d.next === state ? d.fi : listOf(t.to, d.next).indexOf(d.id));
      d.tag!.replaceChildren(...previewNodes(d.id, d.from, t.to, d.next));
    };
    const tick = (): void => {
      if (!d) return;
      const sc = scroller();
      if (sc && d.phase === 'lifted') {
        const b = sc.getBoundingClientRect(), E = C.autoScroll.edge, S = C.autoScroll.speed;
        const v = d.y < b.top + E ? -S * Math.min(1, (b.top + E - d.y) / E) : d.y > b.bottom - E ? S * Math.min(1, (d.y - b.bottom + E) / E) : 0;
        if (v) { const was = sc.scrollTop; sc.scrollTop += v; if (sc.scrollTop !== was) { d.key = '#'; track(); } }
      }
      d.raf = requestAnimationFrame(tick);
    };
    root.addEventListener('pointerdown', (e) => {
      const t = e.target as Element, row = t.closest<HTMLElement>('.dc-row');
      if (!row || d || e.button > 0 || t.closest('.dc-pinb') || row.closest('.dc-float')) return;
      const onGrab = !!t.closest('.dc-grab'), mouse = e.pointerType === 'mouse';
      if (mouse && !onGrab) return; // a mouse drags by the ≡; a click on the row opens its sheet
      eatClick = false;
      d = { id: row.dataset['id']!, from: row.dataset['slot'] as ChartSlot, fi: Number(row.dataset['i']), pid: e.pointerId, sx: e.clientX, sy: e.clientY, x: e.clientX, y: e.clientY,
        phase: 'wait', mouse, timer: 0, row, float: null, tag: null, gap: null, to: null, at: 0, disc: false, key: '', next: state, raf: 0 };
      if (onGrab) e.preventDefault();
      if (!mouse) { row.classList.add('press'); d.timer = window.setTimeout(lift, C.holdMs); }
      try { root.setPointerCapture(e.pointerId); } catch { /* not capturable (synthetic): moves still bubble */ }
      d.raf = requestAnimationFrame(tick);
    });
    root.addEventListener('pointermove', (e) => {
      if (!d || e.pointerId !== d.pid) return;
      d.x = e.clientX; d.y = e.clientY;
      if (d.phase === 'wait' && Math.hypot(d.x - d.sx, d.y - d.sy) > C.dragSlop) { if (d.mouse) lift(); else { end(); return; } }
      track();
    });
    root.addEventListener('pointerup', (e) => {
      if (!d || e.pointerId !== d.pid) return;
      const was = d;
      if (was.phase !== 'lifted') { end(); return; } // a tap: the click opens the sheet
      was.x = e.clientX; was.y = e.clientY; was.key = '#'; track();
      const next = was.next, to = was.to;
      end();
      if (to && next !== state) { buzz(C.buzzMs); said = `${nameOf(was.id)} moved to ${placeOf(next, was.id, to)}`; landed = { slot: to, id: was.id }; commit(next); }
    });
    root.addEventListener('pointercancel', end);
    root.addEventListener('lostpointercapture', (e) => { if (d && e.pointerId === d.pid && d.phase === 'wait') end(); });
    // Once lifted the page must not scroll under the finger (the row allows vertical panning until then).
    root.addEventListener('touchmove', (e) => { if (d?.phase === 'lifted') e.preventDefault(); }, { passive: false });
    root.addEventListener('contextmenu', (e) => { if (d || (e.target as Element).closest('.dc-row')) e.preventDefault(); });
    root.addEventListener('click', (e) => { if (eatClick) { eatClick = false; e.preventDefault(); e.stopPropagation(); } }, true);
    root.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && d) { e.preventDefault(); end(); return; }
      const g = (e.target as Element).closest<HTMLElement>('.dc-grab');
      if (!g) return;
      const id = g.dataset['id']!, slot = g.dataset['slot'] as ChartSlot, i = listOf(slot).indexOf(id);
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); keyMove(slot, id, i + (e.key === 'ArrowUp' ? -1 : 1)); }
    });
  }

  const nameOf = (id: PlayerId): string => { const p = state.players[id]!; return `${p.firstName.slice(0, 1)}. ${p.lastName}`; };
  const placeOf = (s: FranchiseState, id: PlayerId, slot: ChartSlot): string => `${CHART_SLOTS[slot].short} ${depthPlace(listOf(slot, s).indexOf(id)).toLowerCase()}`;

  /** Arrow keys on a handle (and the sheet's ▲ / ▼): one place; focus stays on his handle. */
  function keyMove(slot: ChartSlot, id: PlayerId, to: number): void {
    const n = listOf(slot).length;
    if (to < 0 || to >= n) return;
    const next = reorderSlot(state, teamId, pkg, slot, id, to);
    focusAfter = { slot, id };
    said = next === state ? `${nameOf(id)} stays: a pinned player holds that place` : `${nameOf(id)} moved to ${placeOf(next, id, slot)}`;
    if (next !== state) landed = { slot, id };
    commit(next);
  }

  function openMenu(slot: ChartSlot, id: PlayerId): void { menu = { slot, id, moveTo: false }; draw(); }

  /** A row's sheet: ▲ / ▼, Move to… (another position, as its starter, with the rating change), 📌, card, follow, remove. */
  function menuSheet(m: { slot: ChartSlot; id: PlayerId; moveTo: boolean }): HTMLElement | null {
    const list = listOf(m.slot), i = list.indexOf(m.id), p = state.players[m.id];
    if (i < 0 || !p) return null;
    const close = (): void => { menu = null; focusAfter = { slot: m.slot, id: m.id }; draw(); };
    const item = (text: string, on: () => void, disabled = false, cls = ''): HTMLButtonElement => { const b = el('button', { className: `dc-mi${cls ? ` ${cls}` : ''}`, text, onClick: on }); b.disabled = disabled; return b; };
    const pinned = pinOf(state, teamId, m.id)?.slot === m.slot;
    const targets = m.moveTo ? PACKAGES[pkg].slots.filter((s) => s !== m.slot).map((s) => {
      const next = moveBetween(state, teamId, pkg, m.slot, s, m.id, 0);
      const b = el('button', { className: 'dc-mi dc-mt', onClick: () => { said = `${nameOf(m.id)} moved to ${placeOf(next, m.id, s)}`; landed = { slot: s, id: m.id }; jumpTo = s; commit(next); } }, [
        el('b', { text: CHART_SLOTS[s].short }), el('span', { className: 'dc-mtl', text: CHART_SLOTS[s].label }), el('span', { className: 'dc-mtp' }, previewNodes(m.id, m.slot, s, next).slice(1)),
      ]);
      b.setAttribute('aria-label', `Start him at ${CHART_SLOTS[s].label}`);
      return b;
    }) : [];
    const mv = item(m.moveTo ? 'Move to… ▴  (he starts at the position you pick)' : 'Move to another position…', () => { menu = { ...m, moveTo: !m.moveTo }; draw(); });
    mv.setAttribute('aria-expanded', String(m.moveTo));
    const up = item(`▲ Up to ${depthPlace(i - 1)}`, () => keyMove(m.slot, m.id, i - 1), i === 0, 'half');
    const down = item(`▼ Down to ${depthPlace(i + 1)}`, () => keyMove(m.slot, m.id, i + 1), i >= list.length - 1, 'half');
    if (i === 0) up.textContent = '▲ Up';
    if (i >= list.length - 1) down.textContent = '▼ Down';
    const sheet = el('div', { className: 'dc-menu' }, kids([
      el('div', { className: 'dc-mh' }, kids([o.face ? o.face(m.id) : null, el('div', {}, [el('b', { text: `${p.firstName} ${p.lastName}` }), el('span', { text: `${depthPlace(i)} at ${CHART_SLOTS[m.slot].label}` })])])),
      ...learnNow(m.id, m.slot),
      el('div', { className: 'dc-updown' }, [up, down]),
      mv,
      ...targets,
      item(pinned ? '📌 Unpin' : `📌 Pin him here (${depthPlace(i).toLowerCase()})`, () => commit(pinned ? unpinPlayer(state, teamId, m.id) : pinPlayer(state, teamId, m.id, m.slot, i))),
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

  /** + Add: the ranked candidates for a spot (tap to start him there, + to add him at the bottom, ⇄ to compare). */
  function sheet(slot: ChartSlot): HTMLElement {
    const list = listOf(slot), spec = CHART_SLOTS[slot];
    const rows = candidatesFor(state, teamId, pkg, slot, filter);
    const starter = list[0] ?? null, at = picked ? rows.findIndex((r) => r.id === picked) : -1;
    if (at >= shown) shown = at + 1;
    if (picked && picked !== starter && compare === null && at >= 0) compare = picked;
    candidatesShown = rows.slice(0, shown).map((r) => r.id);
    const cands = rows.slice(0, shown).map((r) => {
      const pv = r.depth === 0 ? null : previewMove(state, teamId, pkg, slot, r.id);
      const tag = r.natural ? null : el('span', { className: 'dc-pos', text: `${r.position} · ${Math.round(r.familiarity * 100)}%` });
      const gone = out.get(r.id), spot = r.depth === 0 ? 'starting here' : r.startsAt ? `starts at ${CHART_SLOTS[r.startsAt].short}` : r.depth > 0 ? `${depthPlace(r.depth)} here` : '';
      const where = [spot, gone ? outWords(gone) : ''].filter(Boolean).join(' · ');
      const main = el('button', { className: 'dc-cmain', onClick: () => { if (pv) commit(pv.after); } }, kids([
        el('b', { className: 'dc-cf', text: String(r.fit) }),
        el('span', { className: 'dc-cn' }, kids([el('span', { text: `#${r.jersey} ${r.name}` }), tag, where ? el('em', { text: where }) : null])),
        el('span', { className: 'dc-cd' }, kids([badge(pv?.pkg), pv?.unit ? el('span', { className: 'dc-du', text: UNIT_LABEL(pv.unit.id) }) : null, pv?.unit ? badge(pv.unit.delta) : null])),
        el('span', { className: 'dc-why', text: r.why }),
        learnLine(r.id, slot),
      ]));
      if (pv) main.setAttribute('aria-label', `Start ${r.name} at ${spec.label}`);
      return el('div', { className: `dc-cand${r.depth === 0 ? ' cur' : ''}${gone ? ' hurt' : ''}${r.id === picked ? ' pick' : ''}` }, [
        main,
        el('div', { className: 'dc-cact' }, kids([
          r.depth < 0 ? addButton(r.id, slot, list.length) : null,
          starter && r.id !== starter ? el('button', { className: `dc-sm${compare === r.id ? ' on' : ''}`, text: '⇄', onClick: () => { compare = compare === r.id ? null : r.id; draw(); } }) : null,
          cardLink(r.id),
        ])),
      ]);
    });
    const cmp = compare && starter && compare !== starter ? compareView(slot, starter, compare) : null;
    const chip = (fl: CandidateFilter, label: string): HTMLElement => el('button', { className: `dc-chip${filter === fl ? ' on' : ''}`, text: label, onClick: () => { filter = fl; shown = C.pageSize; draw(); } });
    const x = el('button', { className: 'dc-sm', text: '✕', onClick: () => select(null) });
    x.setAttribute('aria-label', 'Close');
    return el('aside', { className: `dc-sheet${fresh ? ' enter' : ''}` }, kids([
      el('div', { className: 'dc-sh' }, [el('b', { text: `Add at ${spec.label}` }), x]),
      el('p', { className: 'dc-why', text: 'Tap a player to start him here; + adds him at the bottom.' }),
      cmp,
      el('div', { className: 'dc-chips two' }, [chip('best', 'Best fit (anyone)'), chip('position', `${spec.position}s only`)]),
      ...cands,
      rows.length > shown ? el('button', { className: 'dc-more', text: `More (${rows.length - shown})`, onClick: () => { shown += C.pageSize; draw(); } }) : null,
    ]));
  }

  function addButton(id: PlayerId, slot: ChartSlot, at: number): HTMLElement {
    const b = el('button', { className: 'dc-sm', text: '+', onClick: () => { landed = { slot, id }; commit(placePlayer(state, teamId, pkg, slot, id, at)); } });
    b.setAttribute('aria-label', `Add at the bottom (${depthPlace(at).toLowerCase()})`);
    return b;
  }

  /** The bet of playing him here: now → learned, about how many games, and the technique still to learn. */
  function learnLine(id: string, slot: ChartSlot): HTMLElement | null {
    const p = state.players[id];
    const ol = p && !isRoleSlot(slot) ? moveOutlook(p, CHART_SLOTS[slot].position, repsOf(state, id)) : null;
    if (!ol || ol.repsLeft <= 0) return null;
    return el('span', { className: 'dc-learn' }, [el('b', { text: outlookLine(ol) }), el('span', { text: gapsLine(ol) })]);
  }

  /** How far he is at a spot away from his own position, in his row's sheet: the bet, and the snaps so far. */
  function learnNow(id: PlayerId, slot: ChartSlot): HTMLElement[] {
    const m = isRoleSlot(slot) ? null : moveProgress(state, id, CHART_SLOTS[slot].position), l = m && learnLine(id, slot);
    return m && l ? [el('div', { className: 'dc-learnbox' }, [l, el('p', { className: 'dc-why', text: `${progressWords(m)}.` })])] : [];
  }

  /** 📌 Pin him to this spot: rebuilds, auto-fill and the coach keep him here (pins.ts). */
  function pinButton(id: string, slot: ChartSlot, index: number): HTMLElement {
    const on = pinOf(state, teamId, id)?.slot === slot;
    const b = el('button', { className: `dc-sm dc-pinb${on ? ' on' : ''}`, text: '📌', onClick: () => commit(on ? unpinPlayer(state, teamId, id) : pinPlayer(state, teamId, id, slot, index)) });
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
    // While a card is open over the chart, its Move to… lists him here, on this screen's copy of the franchise (the
    // hub's hook would edit the hub's copy under the chart): the chart redraws and his card opens again on it.
    const before = exploreHooks().moveTo;
    let cards = 0;
    // The card closes itself right after the move: his card opens again once it has.
    const moveHere = (p: { id: PlayerId }, pos: Position): void => { commit(changePosition(state, p.id, pos)); queueMicrotask(() => card(p.id, list)); };
    const closed = (): void => { if (--cards === 0 && exploreHooks().moveTo === moveHere) registerExploreHooks({ moveTo: before }); };
    const open = (r: number): void => { cards++; openCard({ table: t, host: document.body, open, inCompare: () => false, toggleCompare: () => undefined, list: rows, onClose: closed }, r); };
    registerExploreHooks({ moveTo: moveHere });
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
    // Redraws keep the list's and the sheet's scroll, so a tweak never throws you back.
    const bodyY = document.querySelector('.dc-body')?.scrollTop ?? 0, sheetY = fresh ? 0 : document.querySelector('.dc-sheet')?.scrollTop ?? 0;
    const body = keepScroll(el('div', { className: 'dc-body' }, [strip(), field(), lineup()]), 'dc-body'), sh = selected ? sheet(selected) : null;
    const mn = menu ? menuSheet(menu) : null;
    if (menu && !mn) menu = null;
    const root = keepView(el('main', { className: `dc${mn ? ' menu-open' : ''}` }, kids([topBar(), tabs(), body, sh, mn])));
    wireRows(root);
    render(root);
    body.scrollTop = bodyY;
    if (sh) sh.scrollTop = sheetY;
    if (fresh && picked) sh?.querySelector('.dc-cand.pick')?.scrollIntoView({ block: 'center' });
    if (landed) {
      const r = root.querySelector<HTMLElement>(`.dc-row[data-slot="${landed.slot}"][data-id="${landed.id}"]`);
      r?.classList.add('landed');
      if (!jumpTo) r?.scrollIntoView({ block: 'nearest' });
      landed = null;
    }
    if (jumpTo) { const s = jumpTo; jumpTo = null; root.querySelector<HTMLElement>(`[data-grp="${s}"]`)?.scrollIntoView({ block: 'start' }); }
    if (mn) mn.querySelector<HTMLElement>('.dc-mi:not(:disabled)')?.focus();
    else if (focusAfter) {
      const g = root.querySelector<HTMLElement>(`.dc-grab[data-slot="${focusAfter.slot}"][data-id="${focusAfter.id}"]`);
      g?.focus({ preventScroll: true });
      g?.scrollIntoView({ block: 'nearest' });
    }
    focusAfter = null;
    fresh = false;
  }

  /** The package comes back with Back (src/client/nav/keep.ts); the list's scroll is kept by keepScroll. */
  function keepView(root: HTMLElement): HTMLElement {
    return keepState(root, 'dc-view', {
      get: () => ({ pkg }),
      set: (v) => {
        const t = v as { pkg?: PackageId } | null;
        if (!t || typeof t !== 'object') return true;
        const next = { pkg: t.pkg && (PACKAGE_IDS as readonly string[]).includes(t.pkg) ? t.pkg : pkg };
        if (sameState(next, { pkg })) return true;
        selected = null;
        pkg = next.pkg;
        draw();
        return true;
      },
    });
  }

  draw();
}

const reduced = (): boolean => { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
const buzz = (ms: number): void => { try { if (ms > 0) navigator.vibrate?.(ms); } catch { /* no vibration here */ } };
const storage = (): Storage | null => { try { return window.localStorage; } catch { return null; } };
const stored = (key: string): boolean => { try { return storage()?.getItem(key) === '1'; } catch { return false; } };
const remember = (key: string): void => { try { storage()?.setItem(key, '1'); } catch { /* blocked: the tip shows again next time */ } };
