/**
 * The depth chart screen: the tweaking hub. A package on a field diagram (tap a slot for ranked candidates, drag
 * one slot onto another to swap), the rating change of every move shown before it's made, undo/redo, auto-fill,
 * locks, package tabs and a side-by-side compare. Logic is in src/franchise/chart (pure); this file only draws.
 */
import {
  autoFill, candidatesFor, gapsLine, isRoleSlot, moveOutlook, outlookLine, repsOf, chartIssues, compareAt, CHART_SLOTS, isLocked, PACKAGE_IDS, PACKAGES, packageRating, placePlayer, previewMove,
  removeFromSlot, slotFit, swapStarters, teamChart, toggleLock, unitRatings, DEFAULT_CHART_CONFIG, pinOf, pinPlayer, unpinPlayer,
  type CandidateFilter, type ChartSlot, type FranchiseState, type PackageId, type TeamId, type UnitId,
} from '../../franchise';
import type { Side } from '../../franchise';
import { teamName } from '../../teams';
import { mount } from '../teams/svg';
import { el, render } from '../ui';
import { keepScroll } from '../nav/keep';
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
}

export const DEPTH_SCREEN: DepthScreenConfig = {
  pageSize: 12,
  undoLimit: 60,
  units: { offense: ['passing', 'rushing', 'protection'], defense: ['passRush', 'runDefense', 'coverage'], special: ['special'] },
  short: { team: 'Team', offense: 'Off', defense: 'Def', passing: 'Pass', rushing: 'Run', protection: 'Block', passRush: 'Rush', runDefense: 'Run D', coverage: 'Cover', special: 'Special' },
  pin: 'Pin him here: the coach keeps him at this spot through every rebuild',
  pinned: 'Pinned here: the coach keeps him at this spot (tap to unpin)',
  pinNote: 'pinned to this spot. Rebuilds and the coach keep him here; hurt, he sits until healed, then returns here.',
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
  /** Open on this slot's sheet (in its first package, or `pkg`), with this player's row picked out. */
  focus?: { slot: ChartSlot; pkg?: PackageId; playerId?: string };
  /** A link from a candidate row to the player's card (the league explorer). */
  openPlayer?: (id: string, at: { pkg: PackageId; slot: ChartSlot }) => void;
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
  let state = o.state, teamId = o.teamId, pkg: PackageId = f ? f.pkg ?? packageOf(f.slot) : 'off_base', selected: ChartSlot | null = f?.slot ?? null, filter: CandidateFilter = 'best';
  let shown = C.pageSize, compare: string | null = null, last: Record<string, number> = {}, showIssues = false, armed: ChartSlot | null = null, fresh = !!f;
  let picked = f?.playerId ?? null;

  const commit = (next: FranchiseState): void => {
    if (next === state) return;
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
    const hint = armed ? `Tap a slot to swap with ${CHART_SLOTS[armed].short}` : 'Tap a spot for candidates · drag one onto another to swap';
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

  function lineup(): HTMLElement {
    const pc = teamChart(state, teamId).packages[pkg];
    const rows = PACKAGES[pkg].slots.map((slot) => {
      const id = pc[slot]?.[0], p = id ? state.players[id] : undefined, f = id ? slotFit(state, id, slot) : null;
      return el('button', { className: `dc-line${slot === selected ? ' on' : ''}`, onClick: () => select(slot) }, kids([
        el('span', { className: 'dc-ls', text: CHART_SLOTS[slot].short }),
        el('span', { className: 'dc-who' }, kids([p && o.face ? o.face(p.id) : null, el('span', { className: 'dc-ln', text: p ? `#${p.jersey} ${p.firstName.slice(0, 1)}. ${p.lastName}` : 'Empty' }), id && pinOf(state, teamId, id)?.slot === slot ? el('span', { className: 'dc-pin', text: '📌' }) : null])),
        p && f && !f.natural && !isRoleSlot(slot) ? el('span', { className: 'dc-pos', text: p.position }) : null,
        el('b', { className: 'dc-lf', text: f ? String(f.overall) : '–' }),
      ]));
    });
    const issues = chartIssues(state, teamId).filter((i) => i.path.includes(`.${pkg}`));
    const errs = issues.filter((i) => i.level === 'error').length, warns = issues.length - errs;
    const head = el('button', { className: `dc-issues${errs ? ' bad' : warns ? ' warn' : ''}`, text: issues.length ? `${errs ? `${errs} to fix` : ''}${errs && warns ? ' · ' : ''}${warns ? `${warns} to check` : ''}` : 'Legal and filled', onClick: () => { showIssues = !showIssues; draw(); } });
    return el('section', { className: 'dc-list' }, [head, ...(showIssues ? issues.map((i) => el('p', { className: `dc-issue ${i.level}`, text: i.message })) : []), ...rows]);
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
          o.openPlayer ? cardLink(r.id, slot) : null,
        ])),
      ]);
    });
    const cmp = compare && starter && compare !== starter ? compareView(slot, starter, compare) : null;
    const chip = (f: CandidateFilter, label: string): HTMLElement => el('button', { className: `dc-chip${filter === f ? ' on' : ''}`, text: label, onClick: () => { filter = f; shown = C.pageSize; draw(); } });
    return el('aside', { className: `dc-sheet${fresh ? ' enter' : ''}` }, kids([
      el('div', { className: 'dc-sh' }, [
        el('b', { text: spec.label }),
        el('button', { className: `dc-sm wide${locked ? ' on' : ''}`, text: locked ? 'Locked' : 'Lock', onClick: () => commit(toggleLock(state, teamId, pkg, slot)) }),
        el('button', { className: 'dc-sm wide', text: 'Swap…', onClick: () => { armed = slot; selected = null; draw(); } }),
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

  function cardLink(id: string, slot: ChartSlot): HTMLElement {
    const b = el('button', { className: 'dc-sm', text: 'ⓘ', onClick: () => o.openPlayer?.(id, { pkg, slot }) });
    b.setAttribute('aria-label', 'Player card');
    return b;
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
    // Redraws keep both scroll positions, so a tweak never throws you back to the top.
    const bodyY = document.querySelector('.dc-body')?.scrollTop ?? 0, sheetY = fresh ? 0 : document.querySelector('.dc-sheet')?.scrollTop ?? 0;
    const body = keepScroll(el('div', { className: 'dc-body' }, [strip(), field(), lineup()]), 'dc-body'), sh = selected ? sheet(selected) : null;
    render(el('main', { className: 'dc' }, kids([topBar(), tabs(), body, sh])));
    body.scrollTop = bodyY;
    if (sh) sh.scrollTop = sheetY;
    if (fresh && picked) sh?.querySelector('.dc-cand.pick')?.scrollIntoView({ block: 'center' });
    fresh = false;
  }

  draw();
}
