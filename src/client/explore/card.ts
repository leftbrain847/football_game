/**
 * The player card: face slot, the facts, his star style (star.ts), every rating (ranges where only estimated, blank where unknown), who he is
 * and what that changes (who.ts), a ratings radar, fit at every position (tap one for the reasons), players like him, and the Move to… (list him at another
 * position) / Trade for him seams.
 * Everything shown is what the user knows (estimates as ranges).
 *
 * Opened from a list (`CardContext.list`), the card steps through that list in its order as shown: swipe left or
 * right, the arrow keys, or the ‹ › buttons, with "12 of 240" between them.
 */
import { CHART_SLOTS, fitAt, gapsLine, moveOutlook, outlookLine, POSITION_SPECS, POSITIONS, repsOf, startDrops, type Player, type Position } from '../../franchise';
import { draftedLine } from '../../franchise/draft';
import {
  bucketOf, display, fitColumnId, indexIn, keyStep, knownRatings, percentiles, positionText, RATING_LABELS, RATING_ORDER, similarTo, stepIn, swipeStep,
  type Table,
} from '../../franchise/explore';
import { h, mount, t as svgText } from '../teams/svg';
import { el } from '../ui';
import { chip, openSheet, type Sheet } from './dom';
import { exploreHooks, type FollowHook } from './hooks';
import { EXPLORE_UI } from './layout';
import { radarSvg } from './radar';
import { starButton } from './star';
import type { Standing } from './standing';
import { teachingSection } from './teaching';
import { paintTradeButton } from './trade_button';
import { schoolLine, whoSection } from './who';

export interface CardContext {
  table: Table;
  host: HTMLElement;
  /** Open another player's card (lookalikes). */
  open: (row: number) => void;
  inCompare: (row: number) => boolean;
  toggleCompare: (row: number) => void;
  /** The rows of the list the card was opened from, in its order now (sort and filters as shown): the card steps through them. */
  list?: () => ArrayLike<number>;
  /** The card shows this row now (opened, or stepped to). */
  onShow?: (row: number) => void;
  /** Extra buttons for the card's action row (the draft room's Draft and ☆); `redraw` draws the card again. */
  actions?: (row: number, redraw: () => void) => Node[];
  /** The card was closed. */
  onClose?: () => void;
}

/** The player as the user knows him: ratings from the table (the middle of any range; unknown ones as his position's typical player). */
export function knownPlayer(t: Table, row: number): Player {
  return { ...t.players[row]!, ratings: knownRatings(t, row) };
}

const FIT_BAR = { w: 200, h: 14, max: 99 };

function fitBar(value: number, natural: boolean): SVGElement {
  const w = Math.max(2, Math.round((Math.min(FIT_BAR.max, value) / FIT_BAR.max) * FIT_BAR.w));
  return mount(h('svg', { viewBox: `0 0 ${FIT_BAR.w} ${FIT_BAR.h}`, class: 'xc-bar', preserveAspectRatio: 'none', 'aria-hidden': 'true' }, [
    h('rect', { x: 0, y: 0, width: FIT_BAR.w, height: FIT_BAR.h, rx: 3, class: 'xc-bar-bg' }),
    h('rect', { x: 0, y: 0, width: w, height: FIT_BAR.h, rx: 3, class: natural ? 'xc-bar-nat' : 'xc-bar-fg' }),
  ]));
}

function fits(c: CardContext, row: number): HTMLElement {
  const t = c.table, p = knownPlayer(t, row);
  const ranked = POSITIONS.map((pos) => ({ pos, v: t.num.get(fitColumnId(pos))![row]! })).sort((a, b) => b.v - a.v || POSITIONS.indexOf(a.pos) - POSITIONS.indexOf(b.pos));
  const why = el('p', { className: 'xc-why muted', text: fitAt(p, ranked[0]!.pos).why });
  const list = el('div', { className: 'xc-fits' }, ranked.map(({ pos, v }) => {
    const b = el('button', { className: `xc-fit${pos === p.position ? ' nat' : ''}`, onClick: () => {
      const f = fitAt(p, pos, { reps: repsKnown(p) }), o = moveOutlook(p, pos, repsKnown(p));
      why.textContent = [f.why, ...(o && o.repsLeft > 0 ? [`${pos}: ${outlookLine(o)}; ${gapsLine(o)}.`] : f.notes)].join(' ');
    } }, [el('b', { text: pos }), fitBar(v, pos === p.position), el('span', { text: String(v) })]);
    b.setAttribute('aria-label', `${POSITION_SPECS[pos].label}: fit ${v}${pos === p.position ? ' (his position)' : ''}`);
    return b;
  }));
  return el('section', {}, [el('h3', { text: 'Fit at every position' }), list, why]);
}

function lookalikes(c: CardContext, row: number): HTMLElement {
  const t = c.table, names = t.text.get('name')!, pos = t.text.get('pos')!, team = t.text.get('team')!;
  return el('section', {}, [
    el('h3', { text: 'Players like him' }),
    el('div', { className: 'xc-like' }, similarTo(t, row, { k: EXPLORE_UI.lookalikes }).map((m) =>
      el('button', { className: 'xc-like-row', onClick: () => c.open(m.row) }, [
        el('span', { text: names[m.row]! }), el('span', { className: 'muted', text: `${pos[m.row]} · ${team[m.row]}` }), el('b', { text: `${m.score}%` }),
      ]))),
  ]);
}

/** Snaps he has played per position, from the loaded franchise (none in the stand-in league). */
const repsKnown = (p: Player): ReturnType<typeof repsOf> => repsOf(exploreHooks().franchise(), p.id);

const andList = (xs: string[]): string => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

/**
 * What a move does to the depth chart, said before the pick; null when he starts nowhere it would change:
 * "He starts at LT now. Moving him drops him to 3rd at LT; Okafor takes over." Slots of the position you pick keep him.
 */
export function moveNote(p: Pick<Player, 'id' | 'position'>): string | null {
  const s = exploreHooks().franchise();
  if (!s.players[p.id]) return null;
  const bySlot = new Map<string, { short: string; pos: Position; up: string }>();
  for (const d of startDrops(s, p.id, null)) {
    const spec = CHART_SLOTS[d.slot];
    if (!bySlot.has(spec.short)) bySlot.set(spec.short, { short: spec.short, pos: spec.position, up: s.players[d.up]?.lastName ?? d.up });
  }
  const at = [...bySlot.values()];
  if (!at.length) return null;
  const head = `He starts at ${andList(at.map((x) => x.short))} now.`;
  const what = at.length === 1
    ? `Moving him drops him to 3rd at ${at[0]!.short}; ${at[0]!.up} takes over.`
    : `Moving him drops him to 3rd at each; ${at.map((x, i) => `${x.up}${i === 0 ? ' takes over' : ''} at ${x.short}`).join(', ')}.`;
  const keeps = [...new Set(at.filter((x) => x.pos !== p.position).map((x) => x.pos))].map((pos) => `Listing him at ${pos} keeps him starting there.`);
  return [head, what, ...keeps, 'An auto-fill or the offseason depth rebuild may put him back by fit unless he’s pinned.'].join(' ');
}

/**
 * A "Move to…" panel (docs/decisions/move_to_position.md): every position as a chip, the one he's listed at marked;
 * a tap lists him there through the hook (no depth chart screen). Each other chip carries the bet (now → learned),
 * best once learned first, and the line under them says what the move does to the depth chart.
 */
export function moveTo(p: Player, done: () => void): HTMLElement {
  const move = exploreHooks().moveTo;
  if (!move) return el('p', { className: 'muted', text: 'Open a franchise to move players.' });
  const reps = repsKnown(p);
  const outs = POSITIONS.filter((x) => x !== p.position).map((pos) => ({ pos, o: moveOutlook(p, pos, reps), now: fitAt(p, pos, { reps }).overall }))
    .sort((a, b) => (b.o?.learned ?? b.now) - (a.o?.learned ?? a.now) || POSITIONS.indexOf(a.pos) - POSITIONS.indexOf(b.pos));
  const here = chip(`${p.position} ✓ listed`, true, () => undefined);
  here.disabled = true;
  here.setAttribute('aria-current', 'true');
  here.setAttribute('aria-label', `${POSITION_SPECS[p.position].label}: listed there now`);
  const best = outs.find((x) => x.o && x.o.repsLeft > 0)?.o;
  return el('div', {}, [
    el('div', { className: 'xc-move' }, [here, ...outs.map(({ pos, o, now }) => {
      const b = chip(o && o.repsLeft > 0 && o.learned > o.now ? `${pos} ${o.now}→${o.learned}` : `${pos} ${now}`, false, () => { move(p, pos); done(); });
      b.setAttribute('aria-label', `List him at ${POSITION_SPECS[pos].label}`);
      return b;
    })]),
    ...((n) => [
      el('p', { className: 'xc-why muted', text: `Changes the position he’s listed at.${n ? '' : ' The depth chart stays as it is.'}` }),
      ...(n ? [el('p', { className: 'xc-why xc-movenote', text: n })] : []),
    ])(moveNote(p)),
    ...(best ? [el('p', { className: 'xc-why muted', text: `${best.position}: ${outlookLine(best)}${best.gaps.length ? `; ${gapsLine(best)}` : ''}.` })] : []),
  ]);
}

/** Follow / Following ✓ (any player in the league). */
function followChip(id: string, f: FollowHook): HTMLButtonElement {
  const label = (): string => (f.is(id) ? 'Following ✓' : 'Follow');
  const b: HTMLButtonElement = chip(label(), f.is(id), () => { f.toggle(id); b.textContent = label(); b.classList.toggle('on', f.is(id)); });
  return b;
}

/** Every rating, in a scout's order: estimated ones as ranges, unknown ones blank, coloured by league percentile. */
function allRatings(t: Table, row: number): HTMLElement {
  return el('section', {}, [
    el('h3', { text: 'Ratings' }),
    el('div', { className: 'xc-all' }, RATING_ORDER.map((k) => {
      const v = t.num.get(k)![row]!, b = Number.isNaN(v) ? -1 : bucketOf(percentiles(t, k)[row]!, t.cfg.colourBuckets);
      const cell = el('div', { className: `xc-rt${b >= 0 ? ` b${b}` : ''}` }, [el('span', { text: RATING_LABELS[k][1] }), el('b', { text: display(t, k, row) })]);
      cell.title = RATING_LABELS[k][0];
      return cell;
    })),
  ]);
}

/** The card's content for one row. */
function cardBody(c: CardContext, row: number, s: Sheet, redraw: () => void): Node[] {
  const t = c.table, p = t.players[row]!, hooks = exploreHooks();
  const face = el('div', { className: 'xc-face' });
  const custom = hooks.face?.(p, 'thumb');
  face.appendChild(custom ?? mount(h('svg', { viewBox: '0 0 64 64', 'aria-hidden': 'true' }, [
    h('circle', { cx: 32, cy: 32, r: 30, class: 'xc-face-bg' }), svgText('text', { x: 32, y: 34, 'text-anchor': 'middle', 'dominant-baseline': 'middle', class: 'xc-face-txt' }, `${p.firstName[0] ?? ''}${p.lastName[0] ?? ''}`),
  ])));
  const fact = (k: string, label: string): HTMLElement => el('div', { className: 'xc-fact' }, [el('span', { className: 'muted', text: label }), el('b', { text: display(t, k, row) })]);
  const mine = t.text.get('team')![row] === t.userTeamId;
  const trade = hooks.tradeFor, shop = hooks.shopHim;
  const compare = chip(c.inCompare(row) ? 'In compare ✓' : 'Compare', c.inCompare(row), () => { c.toggleCompare(row); compare.textContent = c.inCompare(row) ? 'In compare ✓' : 'Compare'; compare.classList.toggle('on', c.inCompare(row)); });
  const tradeBtn = el('button', { className: 'x-chip', text: 'Trade for him', onClick: () => { s.close(); (mine ? shop : trade)?.(p, c.host); } });
  // Greyed with the reason while the sim runs; repainted when it stops (the listener drops itself once the card is gone).
  // A free agent is signed, not traded for: that button stands in its place. Your own man can be shopped or cut.
  const own = hooks.signOrCut?.(p) ?? null;
  const ownBtn = own && el('button', { className: 'x-chip', text: own.label, onClick: () => { s.close(); own.open(); } });
  const paintTrade = (): void => { paintTradeButton(tradeBtn, { hasTrade: !!trade, mine, busy: !!hooks.tradeBusy?.(), canShop: !!shop }); if (ownBtn) { ownBtn.disabled = !!hooks.tradeBusy?.(); ownBtn.title = ownBtn.disabled ? 'The league is simming: stop it on Team first.' : ''; } };
  paintTrade();
  const stopWatching: (() => void) | undefined = hooks.onTradeBusy?.(() => { if ((ownBtn ?? tradeBtn).isConnected) paintTrade(); else stopWatching?.(); });
  const movePanel = el('div', { className: 'xc-movebox' });
  movePanel.hidden = true;
  const moveBtn = el('button', { className: 'x-chip', text: 'Move to…', onClick: () => { movePanel.hidden = !movePanel.hidden; } });
  moveBtn.disabled = !mine;
  if (!mine) moveBtn.title = 'Only your own players.';
  movePanel.appendChild(moveTo(knownPlayer(t, row), () => s.close()));
  const known = knownRatings(t, row), who = whoSection(hooks.franchise(), p, c.host), one = (n: Node | null): Node[] => (n ? [n] : []);
  return [
    el('p', { className: 'xc-drafted', text: draftedLine(hooks.franchise(), p) }),
    el('div', { className: 'xc-head' }, [face, el('div', { className: 'xc-id' }, [
      el('div', { className: 'xc-sub', text: `${POSITION_SPECS[p.position].label} · ${display(t, 'team', row)} · #${p.jersey}` }),
      ...((l) => (l ? [el('div', { className: 'xc-learning', text: `${l}.` })] : []))(hooks.learning?.(p.id)),
      ...((out) => (out ? [el('div', { className: 'xc-hurt', text: out })] : []))(hooks.hurt?.(p.id)),
      el('div', { className: 'xc-facts' }, [fact('ovr', 'OVR'), ...(Number.isFinite(t.num.get('adj')?.[row]) ? [fact('adj', 'ADJ')] : []), fact('pot', 'POT'), fact('age', 'Age'), fact('height', 'Ht'), fact('weight', 'Wt'), ...(p.startup === undefined && Number.isFinite(t.num.get('draftRound')?.[row]) ? [fact('draftRound', 'Rd')] : [])]),
    ])]),
    ...((): Node[] => { const n = schoolLine(hooks.franchise(), p); return n ? [el('p', { className: 'muted xc-school', text: n })] : []; })(),
    ...(hooks.face ? [el('div', { className: 'xc-stand' })] : []),
    el('div', { className: 'xc-actions' }, [...(c.actions?.(row, redraw) ?? []), compare, moveBtn, ...(ownBtn && !(mine && shop) ? [] : [tradeBtn]), ...(ownBtn ? [ownBtn] : []), ...(hooks.follow ? [followChip(p.id, hooks.follow)] : [])]),
    movePanel,
    ...one(starButton(hooks.franchise(), p, c.host)),
    allRatings(t, row),
    ...one(who),
    ...((): Node[] => { const n = hooks.production?.(p); return n ? [n] : []; })(),
    ...((): Node[] => { const n = teachingSection(hooks.franchise(), p.id, 'xc-teach'); return n ? [n] : []; })(),
    el('div', { className: 'xc-radar' }, [mount(radarSvg(p.position, (k) => known[k]))]),
    fits(c, row),
    lookalikes(c, row),
    // "Who he is" has his school and growth; without it (a man not in the franchise) they are here.
    ...(who ? [] : [el('p', { className: 'muted', text: [p.origin, t.text.get('dev')![row]].filter(Boolean).join(' · ') })]),
  ];
}

/** Is this sheet the top one (a lookalike's card can open over another card)? */
const onTop = (s: Sheet): boolean => { const all = document.querySelectorAll('.xs'); return all[all.length - 1] === s.root; };

/** Keys typed into a field, and gestures that start in one, are the field's. */
const inField = (e: Event): boolean => e.target instanceof Element && !!e.target.closest('input, textarea, select, [contenteditable="true"]');

export function openCard(c: CardContext, row: number): void {
  const t = c.table, nameOf = (r: number): string => `${t.players[r]!.firstName} ${t.players[r]!.lastName}`;
  let cur = row;
  // The standing figure of the man shown: built on a tap, one at a time, given back when he changes or the card closes.
  let stand: Standing | null = null, standToken = 0;
  const dropStand = (): void => { standToken++; stand?.dispose(); stand = null; };
  // Keys go to the card now, not to whatever under it had focus (a depth chart's drag handle moves its row on arrows).
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  const onKey = (e: KeyboardEvent): void => {
    if (e.defaultPrevented || inField(e) || !onTop(s)) return;
    const d = keyStep(e.key);
    if (d) { e.preventDefault(); step(d); }
  };
  const s = openSheet(c.host, nameOf(row), () => { document.removeEventListener('keydown', onKey); dropStand(); c.onClose?.(); });
  s.root.classList.add('xc-sheet');
  const prev = el('button', { className: 'xc-step', text: '‹', onClick: () => step(-1) });
  const next = el('button', { className: 'xc-step', text: '›', onClick: () => step(1) });
  prev.setAttribute('aria-label', 'Previous player');
  next.setAttribute('aria-label', 'Next player');
  const where = el('span', { className: 'xc-where' });
  where.setAttribute('aria-live', 'polite');
  const nav = c.list ? el('div', { className: 'xc-nav' }, [prev, where, next]) : null;

  function show(r: number, dir: -1 | 0 | 1 = 0): void {
    cur = r;
    s.setTitle(nameOf(r));
    const page = el('div', { className: `xc-page${dir > 0 ? ' from-right' : dir < 0 ? ' from-left' : ''}` }, cardBody(c, r, s, () => show(cur)));
    s.body.replaceChildren(...(nav ? [nav] : []), page);
    if (dir) s.body.scrollTop = 0;
    if (nav && c.list) {
      const l = c.list(), i = indexIn(l, r);
      where.textContent = positionText(i, l.length);
      prev.disabled = stepIn(l, r, -1) === null;
      next.disabled = stepIn(l, r, 1) === null;
    }
    c.onShow?.(r);
    showStanding(r);
  }
  /**
   * His standing figure is built on a tap, not when the card opens (measured: ~1.3 s of main-thread work per figure in
   * headless Chromium, so never automatic): the slot holds a "See him standing" chip; a step or close gives the figure back.
   */
  function showStanding(r: number): void {
    dropStand();
    const slot = s.body.querySelector('.xc-stand');
    if (!slot) return;
    const token = standToken;
    const go = chip('See him standing', false, () => {
      go.disabled = true;
      go.textContent = 'Building…';
      void import('./standing').then((m) => m.buildStanding(knownPlayer(t, r), () => token !== standToken)).then((st) => {
        if (token !== standToken || !slot.isConnected) { st?.dispose(); return; }
        if (!st) { slot.remove(); return; }
        st.canvas.className = 'xc-stand-cv';
        st.canvas.setAttribute('role', 'img');
        st.canvas.setAttribute('aria-label', `${nameOf(r)} standing`);
        slot.replaceChildren(st.canvas);
        stand = st;
      }).catch((e: unknown) => { console.warn('standing figure failed', e); if (token === standToken) slot.remove(); });
    });
    slot.replaceChildren(go);
  }
  function step(dir: -1 | 1): void {
    const l = c.list?.();
    if (!l) return;
    const n = stepIn(l, cur, dir);
    if (n !== null) show(n, dir);
  }

  if (c.list) {
    // Swipe: a quick sideways pointer gesture over the card (touch, pen or mouse); taps and vertical scrolls pass.
    s.body.classList.add('xc-swipe');
    let x0 = 0, y0 = 0, t0 = 0, id = -1, swiped = false;
    s.body.addEventListener('pointerdown', (e) => {
      swiped = false;
      if (!e.isPrimary || inField(e) || (e.target instanceof Element && e.target.closest('.xc-noswipe'))) { id = -1; return; }
      id = e.pointerId; x0 = e.clientX; y0 = e.clientY; t0 = e.timeStamp;
    });
    s.body.addEventListener('pointerup', (e) => {
      if (e.pointerId !== id) return;
      id = -1;
      const d = swipeStep(e.clientX - x0, e.clientY - y0, e.timeStamp - t0);
      if (d) { swiped = true; step(d); }
    });
    // A swipe that began on a button is not a press of it.
    s.body.addEventListener('click', (e) => { if (swiped) { swiped = false; e.stopPropagation(); e.preventDefault(); } }, true);
    s.body.addEventListener('pointercancel', () => { id = -1; });
    document.addEventListener('keydown', onKey);
  }
  show(cur);
}
