/**
 * The house-rule sentence's sheets (`sentence.ts` opens them). Tapping a word opens a bottom sheet with that word's own
 * choices on top (its move, position or number), then everything else it could be: a search box and the catalogue in
 * groups (Passing, Running, Ball, Field, Down & distance, Who). Keyboard: at a desk the search box takes focus (on a
 * phone it waits for a tap), ↓/↑ walk the list, Enter picks, Escape closes. A new choice that takes a number, a position
 * or a move asks for it on a second step of the same sheet. DOM only; the catalogue and its words are the engine's
 * (`config/customRules.ts`).
 */
import {
  DISK_ROLES, RULE_CONDITIONS, RULE_GROUPS, RULE_MOVES, RULE_MOVE_WORDS, RULE_OUTCOMES,
  type DiskRole, type RuleParam,
} from '../../../engine/src';
import { sheet } from '../kit';
import { el } from '../ui';

export interface PickItem { id: string; label: string; help: string; group: string }

/** The words a list shows for a catalogue label: its placeholder read as a word ("a gain of N+ yards"). */
export const listLabel = (label: string): string => label.replace('{n}', 'N').replace('{role}', 'position').replace('{move}', 'move');

export const CONDITION_ITEMS: readonly PickItem[] = RULE_GROUPS.flatMap((g) => RULE_CONDITIONS.filter((c) => c.group === g).map((c) => ({ id: c.id, label: listLabel(c.label), help: c.help, group: g })));
export const OUTCOME_ITEMS: readonly PickItem[] = RULE_OUTCOMES.map((o) => ({ id: o.id, label: listLabel(o.label), help: o.help, group: 'Outcome' }));

/** Items whose words (label, help or group) hold every word typed, in any order; case and accents ignored. */
export function filterItems(items: readonly PickItem[], q: string): PickItem[] {
  const fold = (s: string): string => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const words = fold(q).split(/\s+/).filter(Boolean);
  if (!words.length) return [...items];
  return items.filter((it) => { const hay = fold(`${it.label} ${it.help} ${it.group}`); return words.every((w) => hay.includes(w)); });
}

/**
 * Does opening a sheet put the caret in its text field? Only for someone at a keyboard (a mouse or trackpad that
 * hovers). On a phone a focused field raises the on-screen keyboard over the list the sheet just opened to show
 * (J, 2026-12-25: "the typing menu popping up makes no sense"); there the field is typed in when tapped.
 */
export const focusesField = (env: { matchMedia?: (q: string) => { matches: boolean } } = globalThis as never): boolean =>
  typeof env.matchMedia === 'function' && env.matchMedia('(hover: hover) and (pointer: fine)').matches;

/** The sheet's new step starts at its top, with the control that finishes it on screen. */
function showStep(body: HTMLElement, last: HTMLElement | undefined): void {
  body.scrollTop = 0;
  last?.scrollIntoView?.({ block: 'nearest' });
}

export interface ParamValue { n?: number; role?: DiskRole }

/** Numbers offered as one tap each when the range is long; a short range offers all of its own. */
const QUICK_NUMBERS: readonly number[] = [5, 10, 15, 20, 30, 40, 50];
const SHORT_RANGE = 12;
/** Lists this short need no search box. */
const SHORT_LIST = 6;

/** A parameter's choices, one tap each: every move, position or small number; a long range also has − / field / + and Done. */
export function paramChoices(p: RuleParam, isMove: boolean, cur: ParamValue, done: (v: ParamValue) => void): { nodes: HTMLElement[]; on: HTMLButtonElement | undefined; field?: HTMLInputElement; last: HTMLElement } {
  let field: HTMLInputElement | undefined;
  const isNum = p.kind === 'number' && !isMove, short = p.kind === 'number' && p.max - p.min < SHORT_RANGE;
  const numbers = p.kind !== 'number' ? [] : short ? Array.from({ length: p.max - p.min + 1 }, (_, k) => p.min + k) : QUICK_NUMBERS.filter((n) => n >= p.min && n <= p.max);
  const at = p.kind === 'number' ? (cur.n ?? p.default) : 0;
  const opts: { v: ParamValue; text: string; on: boolean }[] = isMove
    ? RULE_MOVES.map((m, k) => ({ v: { n: k }, text: RULE_MOVE_WORDS[m] ?? m, on: (cur.n ?? 0) === k }))
    : isNum ? numbers.map((n) => ({ v: { n }, text: String(n), on: at === n }))
      : DISK_ROLES.map((r) => ({ v: { role: r }, text: r, on: (cur.role ?? (p.kind === 'role' ? p.default : '')) === r }));
  const btns = opts.map((o) => {
    const b = el('button', { className: `sb-pick-pill${o.on ? ' on' : ''}`, text: o.text, onClick: () => done(o.v) });
    b.type = 'button';
    b.setAttribute('aria-pressed', String(o.on));
    return b;
  });
  const pills = el('div', { className: 'sb-pick-pills' }, btns), nodes: HTMLElement[] = [pills];
  if (isNum && !short && p.kind === 'number') {
    const f = field = el('input', { className: 'sb-num sb-pick-num' });
    f.type = 'number'; f.min = String(p.min); f.max = String(p.max); f.step = '1'; f.inputMode = 'numeric';
    f.value = String(at);
    f.setAttribute('aria-label', p.label);
    const clamp = (v: number): number => Math.max(p.min, Math.min(p.max, Math.round(v)));
    const bump = (d: number): void => { f.value = String(clamp(Number(f.value) + d)); };
    const minus = el('button', { className: 'sb-step-btn', text: '−', onClick: () => bump(-1) });
    const plus = el('button', { className: 'sb-step-btn', text: '+', onClick: () => bump(1) });
    minus.type = 'button'; plus.type = 'button';
    minus.setAttribute('aria-label', `Less ${p.label.toLowerCase()}`); plus.setAttribute('aria-label', `More ${p.label.toLowerCase()}`);
    const ok = el('button', { className: 'ds-btn primary', text: 'Done', onClick: () => { const v = Number(f.value); done({ n: clamp(Number.isFinite(v) ? v : p.default) }); } });
    ok.type = 'button';
    f.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); ok.click(); } });
    nodes.push(el('div', { className: 'sb-stepper' }, [minus, f, plus, el('span', { className: 'sb-pick-unit', text: p.unit ?? p.label.toLowerCase() }), ok]));
  }
  return { nodes, on: btns.find((b) => b.classList.contains('on')) ?? btns[0], ...(field ? { field } : {}), last: nodes[nodes.length - 1]! };
}

/** The second step: a number, a position or a move for the choice just made. */
function paramStep(body: HTMLElement, title: string, p: RuleParam, isMove: boolean, cur: ParamValue, done: (v: ParamValue) => void): void {
  const c = paramChoices(p, isMove, cur, done);
  body.replaceChildren(el('p', { className: 'sb-pick-step', text: title }), ...c.nodes);
  // preventScroll: the browser's own scroll to the focused pill would move the sheet's list, not show the whole step
  if (c.field && focusesField()) { c.field.focus(); c.field.select(); } else c.on?.focus({ preventScroll: true });
  showStep(body, c.last);
}

/**
 * Open the picker sheet. `pick(id)` is called with the chosen catalogue id; when that id takes a parameter the sheet
 * asks for it first and `pick(id, value)` gets both. The current choice's own parameter is on top, one tap to change.
 * `head`, `foot`: anything the caller puts before and after those (each gets the sheet's close); `remark`: a word of warning for a choice, shown
 * with it and never a refusal. Returns the sheet's close.
 */
export function openPicker(o: {
  title: string; items: readonly PickItem[]; current: string; param: (id: string) => RuleParam | undefined; value: ParamValue;
  pick: (id: string, v: ParamValue) => void; onClose?: () => void;
  head?: (close: () => void) => HTMLElement[]; foot?: (close: () => void) => HTMLElement[]; remark?: (id: string) => string | null;
}): () => void {
  const sh = sheet(o.title, o.onClose);
  sh.root.classList.add('sb-pick');
  const search = el('input', { className: 'sb-pick-search' });
  search.type = 'search'; search.placeholder = 'Search'; search.autocomplete = 'off';
  search.setAttribute('aria-label', `Search ${o.title.toLowerCase()}`);
  const list = el('div', { className: 'sb-pick-list' });
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', o.title);
  const finish = (id: string): void => {
    const p = o.param(id);
    if (!p || p.kind === 'none') { sh.close(); o.pick(id, {}); return; }
    const item = o.items.find((x) => x.id === id)!;
    paramStep(sh.body, item.label, p, id === 'move' || id === 'moveBeat', id === o.current ? o.value : {}, (v) => { sh.close(); o.pick(id, v); });
  };
  const paint = (): void => {
    const shown = filterItems(o.items, search.value);
    const kids: Node[] = [];
    let group = '';
    for (const it of shown) {
      if (it.group !== group && o.items.some((x) => x.group !== it.group)) { group = it.group; kids.push(el('p', { className: 'sb-pick-group', text: group })); }
      const warn = it.id === o.current ? null : (o.remark?.(it.id) ?? null);
      const b = el('button', { className: `sb-pick-item${it.id === o.current ? ' on' : ''}${warn ? ' warned' : ''}`, onClick: () => finish(it.id) }, [
        el('span', { className: 'sb-pick-label', text: it.label }), el('span', { className: 'sb-pick-help', text: warn ?? it.help }),
      ]);
      b.type = 'button';
      b.dataset.id = it.id;
      b.setAttribute('role', 'option');
      b.setAttribute('aria-selected', String(it.id === o.current));
      kids.push(b);
    }
    if (!shown.length) kids.push(el('p', { className: 'sb-note', text: 'Nothing matches. Try fewer words.' }));
    list.replaceChildren(...kids);
  };
  const options = (): HTMLButtonElement[] => [...list.querySelectorAll<HTMLButtonElement>('.sb-pick-item')];
  search.addEventListener('input', paint);
  search.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); options()[0]?.focus(); }
    else if (e.key === 'Enter') { e.preventDefault(); const first = options()[0]; if (first) finish(first.dataset.id!); }
  });
  list.addEventListener('keydown', (e) => {
    const all = options(), i = all.indexOf(document.activeElement as HTMLButtonElement);
    if (i < 0) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); all[Math.min(all.length - 1, i + 1)]!.focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); if (i === 0) search.focus(); else all[i - 1]!.focus(); }
    else if (e.key === 'Home') { e.preventDefault(); all[0]!.focus(); }
    else if (e.key === 'End') { e.preventDefault(); all[all.length - 1]!.focus(); }
  });
  paint();
  // The current choice's own parameter first (the word that opened this already holds the choice), then what else it could be.
  const cp = o.param(o.current), own = cp && cp.kind !== 'none' ? paramChoices(cp, o.current === 'move', o.value, (v) => { sh.close(); o.pick(o.current, v); }).nodes : [];
  const top = [...(o.head?.(sh.close) ?? []), ...own, ...(o.foot?.(sh.close) ?? [])];
  sh.body.replaceChildren(...top, ...(own.length ? [el('p', { className: 'sb-pick-or', text: 'Or something else' })] : []), ...(o.items.length > SHORT_LIST ? [search] : []), ...(o.items.length ? [list] : []));
  if (focusesField() && search.isConnected) search.focus();
  if (!top.length) list.querySelector<HTMLElement>('.sb-pick-item.on')?.scrollIntoView?.({ block: 'nearest' });
  return sh.close;
}
