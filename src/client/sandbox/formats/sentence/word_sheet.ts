/**
 * The house-rule sentence's sheets (`sentence.ts` opens them). Tapping a word opens a bottom sheet with that word's own
 * choices on top (its move, position or number), then everything else it could be: the shared list (`../../picker.ts`).
 * A new choice that takes a number, a position or a move asks for it on a second step of the same sheet. DOM only.
 */
import { DISK_ROLES, RULE_MOVES, RULE_MOVE_WORDS, type RuleParam } from '../../../../../engine/src';
import { sheet } from '../../../kit';
import { el } from '../../../ui';
import { focusesField, pickList, showStep, type ParamValue, type PickItem } from '../../picker';

/** This format's class: its part of the tab and every sheet it opens (sentence.css). */
export const SCOPE = 'hr-sentence';

/** A sheet in this format's look. */
export function ruleSheet(title: string, onClose?: () => void): ReturnType<typeof sheet> {
  const sh = sheet(title, onClose);
  sh.root.classList.add('sb-pick', SCOPE);
  return sh;
}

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
  const sh = ruleSheet(o.title, o.onClose);
  const finish = (id: string): void => {
    const p = o.param(id);
    if (!p || p.kind === 'none') { sh.close(); o.pick(id, {}); return; }
    const item = o.items.find((x) => x.id === id)!;
    paramStep(sh.body, item.label, p, id === 'move' || id === 'moveBeat', id === o.current ? o.value : {}, (v) => { sh.close(); o.pick(id, v); });
  };
  const { search, list } = pickList({ title: o.title, items: o.items, current: o.current, pick: finish, remark: o.remark });
  // The current choice's own parameter first (the word that opened this already holds the choice), then what else it could be.
  const cp = o.param(o.current), own = cp && cp.kind !== 'none' ? paramChoices(cp, o.current === 'move', o.value, (v) => { sh.close(); o.pick(o.current, v); }).nodes : [];
  const top = [...(o.head?.(sh.close) ?? []), ...own, ...(o.foot?.(sh.close) ?? [])];
  sh.body.replaceChildren(...top, ...(own.length ? [el('p', { className: 'sb-pick-or', text: 'Or something else' })] : []), ...(o.items.length > SHORT_LIST ? [search] : []), ...(o.items.length ? [list] : []));
  if (focusesField() && search.isConnected) search.focus();
  if (!top.length) list.querySelector<HTMLElement>('.sb-pick-item.on')?.scrollIntoView?.({ block: 'nearest' });
  return sh.close;
}
