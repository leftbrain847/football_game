/**
 * The player card: face slot, the facts, a ratings radar, fit at every position (tap one for the reasons), players
 * like him, and the Move to… / Trade for him seams. Everything shown is what the user knows (estimates as ranges).
 */
import { RATING_KEYS, type Ratings } from '../../../engine/src';
import { fitAt, gapsLine, moveOutlook, outlookLine, POSITION_SPECS, POSITIONS, repsOf, type Player, type Position } from '../../franchise';
import { display, fitColumnId, similarTo, type Table } from '../../franchise/explore';
import { h, mount, t as svgText } from '../teams/svg';
import { el } from '../ui';
import { add, chip, openSheet } from './dom';
import { exploreHooks, type FollowHook } from './hooks';
import { EXPLORE_UI } from './layout';
import { radarSvg } from './radar';

export interface CardContext {
  table: Table;
  host: HTMLElement;
  /** Open another player's card (lookalikes). */
  open: (row: number) => void;
  inCompare: (row: number) => boolean;
  toggleCompare: (row: number) => void;
}

/** The player as the user knows him: ratings from the table (the middle of any range). */
export function knownPlayer(t: Table, row: number): Player {
  const p = t.players[row]!, ratings = {} as Ratings;
  for (const k of RATING_KEYS) ratings[k] = t.num.get(k)![row]!;
  return { ...p, ratings };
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

/**
 * A "Move to…" panel: position chips (now → learned) that call the depth chart seam, best once learned first, and
 * the bet spelled out for the best one: about how many games, and the technique he'd have to learn.
 */
function moveTo(p: Player, done: () => void): HTMLElement {
  const move = exploreHooks().moveTo;
  if (!move) return el('p', { className: 'muted', text: 'Moving players arrives with the depth chart.' });
  const outs = POSITIONS.filter((x) => x !== p.position).map((pos) => moveOutlook(p, pos, repsKnown(p))!)
    .sort((a, b) => b.learned - a.learned || POSITIONS.indexOf(a.position) - POSITIONS.indexOf(b.position));
  const best = outs[0];
  return el('div', {}, [
    el('div', { className: 'xc-move' }, outs.map((o) => chip(`${o.position} ${o.now}→${o.learned}`, false, () => { move(p, o.position as Position); done(); }))),
    ...(best ? [el('p', { className: 'xc-why muted', text: `${best.position}: ${outlookLine(best)}${best.gaps.length ? `; ${gapsLine(best)}` : ''}.` })] : []),
  ]);
}

/** Follow / Following ✓ (any player in the league). */
function followChip(id: string, f: FollowHook): HTMLButtonElement {
  const label = (): string => (f.is(id) ? 'Following ✓' : 'Follow');
  const b: HTMLButtonElement = chip(label(), f.is(id), () => { f.toggle(id); b.textContent = label(); b.classList.toggle('on', f.is(id)); });
  return b;
}

export function openCard(c: CardContext, row: number): void {
  const t = c.table, p = t.players[row]!, hooks = exploreHooks();
  const s = openSheet(c.host, `${p.firstName} ${p.lastName}`);
  const face = el('div', { className: 'xc-face' });
  const custom = hooks.face?.(p, 'thumb');
  face.appendChild(custom ?? mount(h('svg', { viewBox: '0 0 64 64', 'aria-hidden': 'true' }, [
    h('circle', { cx: 32, cy: 32, r: 30, class: 'xc-face-bg' }), svgText('text', { x: 32, y: 34, 'text-anchor': 'middle', 'dominant-baseline': 'middle', class: 'xc-face-txt' }, `${p.firstName[0] ?? ''}${p.lastName[0] ?? ''}`),
  ])));
  const fact = (k: string, label: string): HTMLElement => el('div', { className: 'xc-fact' }, [el('span', { className: 'muted', text: label }), el('b', { text: display(t, k, row) })]);
  const mine = t.text.get('team')![row] === t.userTeamId;
  const trade = hooks.tradeFor;
  const compare = chip(c.inCompare(row) ? 'In compare ✓' : 'Compare', c.inCompare(row), () => { c.toggleCompare(row); compare.textContent = c.inCompare(row) ? 'In compare ✓' : 'Compare'; compare.classList.toggle('on', c.inCompare(row)); });
  const tradeBtn = el('button', { className: 'x-chip', text: 'Trade for him', onClick: () => { s.close(); trade?.(p, c.host); } });
  tradeBtn.disabled = !trade || mine;
  tradeBtn.title = mine ? 'He is already yours.' : trade ? '' : 'Trades arrive with the trade screen.';
  const movePanel = el('div', { className: 'xc-movebox' });
  movePanel.hidden = true;
  const moveBtn = el('button', { className: 'x-chip', text: 'Move to…', onClick: () => { movePanel.hidden = !movePanel.hidden; } });
  moveBtn.disabled = !mine;
  if (!mine) moveBtn.title = 'Only your own players.';
  movePanel.appendChild(moveTo(knownPlayer(t, row), () => s.close()));
  add(s.body, 
    el('div', { className: 'xc-head' }, [face, el('div', { className: 'xc-id' }, [
      el('div', { className: 'xc-sub', text: `${POSITION_SPECS[p.position].label} · ${display(t, 'team', row)} · #${p.jersey}` }),
      el('div', { className: 'xc-facts' }, [fact('ovr', 'OVR'), fact('pot', 'POT'), fact('age', 'Age'), fact('height', 'Ht'), fact('weight', 'Wt'), fact('draftRound', 'Rd')]),
    ])]),
    el('div', { className: 'xc-actions' }, [compare, moveBtn, tradeBtn, ...(hooks.follow ? [followChip(p.id, hooks.follow)] : [])]),
    movePanel,
    el('div', { className: 'xc-radar' }, [mount(radarSvg(p.position, (k) => t.num.get(k)![row]!))]),
    fits(c, row),
    lookalikes(c, row),
    el('p', { className: 'muted', text: [p.origin, t.text.get('dev')![row], t.text.get('traits')![row]].filter(Boolean).join(' · ') }),
  );
}
