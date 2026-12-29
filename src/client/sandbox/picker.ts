/**
 * The house-rule builder's sentence chips: "WHEN [a lateral ▾] AND [the ball touches the ground ▾] THEN [incomplete
 * pass ▾]". A chip is a button; tapping it opens a bottom sheet with a search box and the catalogue grouped (Passing,
 * Running, Ball, Field, Down & distance, Who). Keyboard: at a desk the search box takes focus (on a phone it waits for a tap), ↓/↑ walk the list, Enter picks,
 * Escape closes, and focus goes back to the chip. A choice that takes a number, a position or a move asks for it on
 * a second step of the same sheet. DOM only; the catalogue and its words are the engine's (`config/customRules.ts`).
 */
import {
  DISK_ROLES, RULE_CONDITIONS, RULE_GROUPS, RULE_MOVES, RULE_MOVE_WORDS, RULE_OUTCOMES, conditionSpec, conditionWords,
  outcomeSpec, outcomeWords, type CustomRule, type DiskRole, type RuleCondition, type RuleParam,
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

interface ParamValue { n?: number; role?: DiskRole }

/** The second step: a number (− / field / +), a position or a move, then Done. */
function paramStep(body: HTMLElement, title: string, p: RuleParam, isMove: boolean, cur: ParamValue, done: (v: ParamValue) => void): void {
  const head = el('p', { className: 'sb-pick-step', text: title });
  if (p.kind === 'number' && !isMove) {
    const f = el('input', { className: 'sb-num sb-pick-num' });
    f.type = 'number'; f.min = String(p.min); f.max = String(p.max); f.step = '1'; f.inputMode = 'numeric';
    f.value = String(cur.n ?? p.default);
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
    body.replaceChildren(head, el('div', { className: 'sb-stepper' }, [minus, f, plus, el('span', { className: 'sb-pick-unit', text: p.kind === 'number' && p.unit ? p.unit : p.label.toLowerCase() })]), ok);
    if (focusesField()) { f.focus(); f.select(); } else { (document.activeElement as HTMLElement | null)?.blur?.(); showStep(body, ok); }
    return;
  }
  const opts: { v: ParamValue; text: string; on: boolean }[] = isMove
    ? RULE_MOVES.map((m, k) => ({ v: { n: k }, text: RULE_MOVE_WORDS[m] ?? m, on: (cur.n ?? 0) === k }))
    : DISK_ROLES.map((r) => ({ v: { role: r }, text: r, on: (cur.role ?? (p.kind === 'role' ? p.default : '')) === r }));
  const btns = opts.map((o) => {
    const b = el('button', { className: `sb-pick-pill${o.on ? ' on' : ''}`, text: o.text, onClick: () => done(o.v) });
    b.type = 'button';
    b.setAttribute('aria-pressed', String(o.on));
    return b;
  });
  body.replaceChildren(head, el('div', { className: 'sb-pick-pills' }, btns));
  // preventScroll: the browser's own scroll to the focused pill would move the sheet's list, not show the whole step
  (btns.find((b) => b.classList.contains('on')) ?? btns[0])?.focus({ preventScroll: true });
  showStep(body, btns[btns.length - 1]);
}

/**
 * Open the picker sheet. `pick(id)` is called with the chosen catalogue id; when that id takes a parameter the sheet
 * asks for it first and `pick(id, value)` gets both. Returns the sheet's close.
 */
export function openPicker(o: {
  title: string; items: readonly PickItem[]; current: string; param: (id: string) => RuleParam | undefined; value: ParamValue;
  pick: (id: string, v: ParamValue) => void; onClose?: () => void;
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
      const b = el('button', { className: `sb-pick-item${it.id === o.current ? ' on' : ''}`, onClick: () => finish(it.id) }, [
        el('span', { className: 'sb-pick-label', text: it.label }), el('span', { className: 'sb-pick-help', text: it.help }),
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
  sh.body.replaceChildren(search, list);
  // Tweak the current choice's parameter straight away (the chip that opened this already holds the choice).
  const cp = o.param(o.current);
  if (cp && cp.kind !== 'none') {
    const tweak = el('button', { className: 'ds-btn secondary sb-pick-tweak', text: `Change ${cp.label.toLowerCase()}`, onClick: () => finish(o.current) });
    tweak.type = 'button';
    sh.body.insertBefore(tweak, sh.body.firstChild);
  }
  if (focusesField()) search.focus();
  list.querySelector<HTMLElement>('.sb-pick-item.on')?.scrollIntoView?.({ block: 'nearest' });
  return sh.close;
}

/** A chip that shows a condition in words and opens the picker. `changed` runs after every pick. */
export function conditionChip(c: RuleCondition, changed: () => void, items: readonly PickItem[] = CONDITION_ITEMS): HTMLButtonElement {
  const b = el('button', { className: 'sb-chip' });
  b.type = 'button';
  b.setAttribute('aria-haspopup', 'dialog');
  const paint = (): void => { b.replaceChildren(el('span', { text: conditionWords(c) }), el('span', { className: 'sb-chip-caret', text: '▾' })); b.setAttribute('aria-label', `Condition: ${conditionWords(c)}. Change`); };
  paint();
  b.addEventListener('click', () => openPicker({
    title: 'When…', items, current: c.id, param: (id) => conditionSpec(id)?.param, value: { n: c.n, role: c.role },
    pick: (id, v) => { c.id = id; delete c.n; delete c.role; if (v.n !== undefined) c.n = v.n; if (v.role) c.role = v.role; paint(); changed(); },
    onClose: () => b.focus(),
  }));
  return b;
}

/** The outcome's chip. */
export function outcomeChip(r: CustomRule, changed: () => void): HTMLButtonElement {
  const b = el('button', { className: 'sb-chip out' });
  b.type = 'button';
  b.setAttribute('aria-haspopup', 'dialog');
  const paint = (): void => { b.replaceChildren(el('span', { text: outcomeWords(r.then) }), el('span', { className: 'sb-chip-caret', text: '▾' })); b.setAttribute('aria-label', `Outcome: ${outcomeWords(r.then)}. Change`); };
  paint();
  b.addEventListener('click', () => openPicker({
    title: 'Then…', items: OUTCOME_ITEMS, current: r.then.id, param: (id) => outcomeSpec(id)?.param, value: { n: r.then.n },
    pick: (id, v) => { r.then = v.n !== undefined ? { id, n: v.n } : { id }; paint(); changed(); },
    onClose: () => b.focus(),
  }));
  return b;
}
