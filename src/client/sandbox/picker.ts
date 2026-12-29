/**
 * What every house-rule format picks from (`formats/`): the engine's catalogue as lists (`config/customRules.ts` holds
 * the words), the searchable list itself (`pickList`), and a bottom sheet around it (`openPicker`). Keyboard: at a desk
 * the search box takes focus (on a phone it waits for a tap), ↓/↑ walk the list, Enter picks, Escape closes. A choice
 * that takes a number, a position or a move asks for it on a second step of the same sheet. DOM only.
 */
import {
  DISK_ROLES, RULE_CONDITIONS, RULE_GROUPS, RULE_MOVES, RULE_MOVE_WORDS, RULE_OUTCOMES, type DiskRole, type RuleParam,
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
export function showStep(body: HTMLElement, last: HTMLElement | undefined): void {
  body.scrollTop = 0;
  last?.scrollIntoView?.({ block: 'nearest' });
}

export interface ParamValue { n?: number; role?: DiskRole }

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
 * The list in groups with its search box, and the keys that walk it. `remark`: a word of warning for a choice, shown
 * with it and never a refusal.
 */
export function pickList(o: { title: string; items: readonly PickItem[]; current: string; pick: (id: string) => void; remark?: ((id: string) => string | null) | undefined }): { search: HTMLInputElement; list: HTMLElement } {
  const search = el('input', { className: 'sb-pick-search' });
  search.type = 'search'; search.placeholder = 'Search'; search.autocomplete = 'off';
  search.setAttribute('aria-label', `Search ${o.title.toLowerCase()}`);
  const list = el('div', { className: 'sb-pick-list' });
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', o.title);
  const paint = (): void => {
    const shown = filterItems(o.items, search.value);
    const kids: Node[] = [];
    let group = '';
    for (const it of shown) {
      if (it.group !== group && o.items.some((x) => x.group !== it.group)) { group = it.group; kids.push(el('p', { className: 'sb-pick-group', text: group })); }
      const warn = it.id === o.current ? null : (o.remark?.(it.id) ?? null);
      const b = el('button', { className: `sb-pick-item${it.id === o.current ? ' on' : ''}${warn ? ' warned' : ''}`, onClick: () => o.pick(it.id) }, [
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
    else if (e.key === 'Enter') { e.preventDefault(); const first = options()[0]; if (first) o.pick(first.dataset.id!); }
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
  return { search, list };
}

/**
 * Open the picker sheet. `pick(id)` is called with the chosen catalogue id; when that id takes a parameter the sheet
 * asks for it first and `pick(id, value)` gets both. Returns the sheet's close. (Formats Chain and Idea; Sentence has
 * a sheet of its own around the same list.)
 */
export function openPicker(o: {
  /** The format's class: the sheet hangs outside the tab, so it carries its own. */
  scope: string;
  title: string; items: readonly PickItem[]; current: string; param: (id: string) => RuleParam | undefined; value: ParamValue;
  pick: (id: string, v: ParamValue) => void; onClose?: () => void;
  /** A line above the list. */
  note?: string | undefined;
  /** Offer "Change <parameter>" for the current choice (default); false where the number is set outside the sheet. */
  tweak?: boolean;
}): () => void {
  const sh = sheet(o.title, o.onClose);
  sh.root.classList.add('sb-pick', o.scope);
  const finish = (id: string): void => {
    const p = o.param(id);
    if (!p || p.kind === 'none') { sh.close(); o.pick(id, {}); return; }
    const item = o.items.find((x) => x.id === id)!;
    paramStep(sh.body, item.label, p, id === 'move' || id === 'moveBeat', id === o.current ? o.value : {}, (v) => { sh.close(); o.pick(id, v); });
  };
  const { search, list } = pickList({ title: o.title, items: o.items, current: o.current, pick: finish });
  sh.body.replaceChildren(search, ...(o.note ? [el('p', { className: 'sb-note sb-pick-note', text: o.note })] : []), list);
  // Tweak the current choice's parameter straight away (the control that opened this already holds the choice).
  const cp = o.param(o.current);
  if (cp && cp.kind !== 'none' && o.tweak !== false) {
    const tweak = el('button', { className: 'ds-btn secondary sb-pick-tweak', text: `Change ${cp.label.toLowerCase()}`, onClick: () => finish(o.current) });
    tweak.type = 'button';
    sh.body.insertBefore(tweak, sh.body.firstChild);
  }
  if (focusesField()) search.focus();
  list.querySelector<HTMLElement>('.sb-pick-item.on')?.scrollIntoView?.({ block: 'nearest' });
  return sh.close;
}
