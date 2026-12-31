/**
 * Fine-tuning one house rule: its plain sentence, its conditions as a column of chips joined by "and" or "that caused"
 * (a tap switches a joint the engine can judge; any other says why it stays "and"), what happens then, and practice.
 * The last step of "start from an idea" (`start.ts`) and what an opened rule in the list shows. DOM only; the joining is
 * `parts.ts`.
 */
import type { CustomRule, RuleCondition } from '../../../../../engine/src';
import { conditionSpec, conditionWords, outcomeSpec } from '../../../../../engine/src';
import { flipLink, JOINED_IDS, partsOf, plainRule, settled, whenOf, type RulePart } from './parts';
import { startTryRun } from '../../../../league/sandbox/tryrun';
import { tryRule, type TryItResult } from '../../../../league/sandbox/tryit';
import type { SandboxSettings } from '../../../../league/sandbox';
import { button } from '../../../ds/components';
import { filmPlayer } from '../../../league/playview';
import { tipBox } from '../../../tips/wait';
import { el } from '../../../ui';
import { CONDITION_ITEMS, openPicker } from '../../picker';
import { SCOPE, conditionChip, outcomeChip } from './chips';
import { practicePick, rangeWords } from './practice_pick';
import { playTryRun, tryRunView } from '../../tryrun';

/** The conditions offered one at a time: a joined pair is made by joining, not picked whole. */
export const PART_ITEMS = CONDITION_ITEMS.filter((c) => !JOINED_IDS.includes(c.id));

export interface EditorEnv {
  league: boolean;
  seed: () => number;
  /** The lines about players followed in this league, for a wait (../../../tips/wait.ts). None outside one. */
  follow?: (() => readonly string[]) | undefined;
  settings: () => SandboxSettings;
  /** Why the rule can never fire, and what else to know, in words. */
  checks: (r: CustomRule) => { problems: string[]; notes: string[] };
  practice: () => number;
  setPractice: (n: number) => void;
  /** The rule was edited. */
  changed: () => void;
}

/** What the engine can judge today, said wherever a joint can't be switched. */
export const CAUSE_WORDS = 'Today the game can only tell when a running move caused a broken tackle.';

const typed = (b: HTMLButtonElement): HTMLButtonElement => { b.type = 'button'; return b; };

/** Pick a condition from the whole list (nothing chosen yet). */
export function pickCondition(title: string, done: (c: RuleCondition) => void): void {
  openPicker({
    scope: SCOPE, title, items: PART_ITEMS, current: '', param: (id) => conditionSpec(id)?.param, value: {},
    pick: (id, v) => done({ id, ...(v.n !== undefined ? { n: v.n } : {}), ...(v.role ? { role: v.role } : {}) }),
  });
}

export function ruleEditor(r: CustomRule, env: EditorEnv): { root: HTMLElement; repaint: () => void } {
  let parts: RulePart[] = partsOf(r.when);
  /** The joint whose "why not" is open. */
  let asked = -1;
  let turn = 0;
  const sentence = el('p', { className: 'sb-big' });
  const checks = el('ul', { className: 'sb-problems' });
  const col = el('div', { className: 'sb-parts' });
  const out = el('div', { className: 'sb-out' });
  const result = el('div', { className: 'sb-try' });

  const repaint = (): void => {
    const { problems, notes } = env.checks(r);
    sentence.textContent = plainRule(r);
    checks.replaceChildren(...problems.map((p) => el('li', { text: p })), ...notes.map((p) => el('li', { className: 'sb-note', text: p })));
  };
  const changed = (): void => { turn++; result.replaceChildren(); repaint(); env.changed(); };
  const setParts = (next: readonly RulePart[]): void => { parts = settled(next); asked = -1; r.when = whenOf(parts); paintParts(); changed(); };

  function joint(i: number): HTMLElement {
    const p = parts[i]!, can = p.link === 'caused' || flipLink(parts, i) !== null, isCaused = p.link === 'caused';
    const first = conditionWords(parts[i - 1]!.cond), second = conditionWords(p.cond);
    const b = typed(el('button', { className: `sb-joint${isCaused ? ' caused' : ''}${can ? '' : ' fixed'}`, onClick: () => {
      const next = flipLink(parts, i);
      if (next) setParts(next); else { asked = asked === i ? -1 : i; paintParts(); }
      col.querySelectorAll<HTMLElement>('.sb-joint')[i - 1]?.focus({ preventScroll: true });
    } }, [el('span', { text: isCaused ? 'that caused' : 'and' }), ...(can ? [el('span', { className: 'sb-joint-swap', text: '⇄' })] : [])]));
    b.setAttribute('aria-label', can ? `${first} ${isCaused ? 'that caused' : 'and'} ${second}. Switch to “${isCaused ? 'and' : 'that caused'}”` : `${first} and ${second}. Why only “and”?`);
    const words = can ? (isCaused ? 'Tap for “and”: both happened, linked or not.' : 'Tap for “that caused”: one made the other happen.') : asked === i ? `This one stays “and”: both happened on the play. ${CAUSE_WORDS}` : 'Only “and” for this pair. Tap to see why.';
    const note = el('span', { className: 'sb-joint-note', text: words });
    if (asked === i) note.setAttribute('role', 'status');
    return el('div', { className: 'sb-joint-row' }, [b, note]);
  }

  function paintParts(): void {
    const kids: Node[] = [];
    parts.forEach((p, i) => {
      if (i) kids.push(joint(i));
      const chip = conditionChip(p.cond, () => { setParts(parts); col.querySelectorAll<HTMLElement>('.sb-chip')[i]?.focus({ preventScroll: true }); }, PART_ITEMS);
      const row = el('div', { className: 'sb-part' }, [chip]);
      if (parts.length > 1) {
        const x = typed(el('button', { className: 'sb-x', text: '×', onClick: () => setParts(parts.filter((_, k) => k !== i)) }));
        x.setAttribute('aria-label', `Take out ${conditionWords(p.cond)}`);
        row.appendChild(x);
      }
      kids.push(row);
    });
    kids.push(typed(el('button', { className: 'sb-and', text: parts.length ? '+ Add something else that must happen' : 'Pick what has to happen', onClick: () => pickCondition(parts.length ? 'And…' : 'When…', (cond) => setParts([...parts, { cond, link: 'and' }])) })));
    col.replaceChildren(...kids);
  }

  function paintOut(): void {
    const spec = outcomeSpec(r.then.id), row = el('div', { className: 'sb-part' }, [outcomeChip(r, () => { paintOut(); changed(); })]);
    if (spec?.param.kind === 'number') {
      const p = spec.param, cur = (): number => r.then.n ?? p.default;
      const bump = (d: number, label: string, text: string): HTMLButtonElement => {
        const b = typed(el('button', { className: 'sb-step-btn', text, onClick: () => {
          r.then = { ...r.then, n: Math.max(p.min, Math.min(p.max, cur() + d)) };
          paintOut(); changed();
          out.querySelectorAll<HTMLElement>('.sb-step-btn')[d < 0 ? 0 : 1]?.focus({ preventScroll: true });
        } }));
        b.setAttribute('aria-label', `${label} ${p.label.toLowerCase()}`);
        b.disabled = d < 0 ? cur() <= p.min : cur() >= p.max;
        return b;
      };
      row.appendChild(bump(-1, 'Fewer', '−'));
      row.appendChild(bump(1, 'More', '+'));
    }
    out.replaceChildren(row);
  }

  // ---------- Practice ----------
  const status = (text: string): HTMLElement => { const p = el('p', { className: 'sb-note', text }); p.setAttribute('role', 'status'); return p; };
  function once(res: TryItResult): Node[] {
    const kids: Node[] = res.raised.map((w) => el('p', { className: 'sb-try-raised', text: w }));
    if (res.film) {
      const film = filmPlayer(res.film), cap = film.querySelector('.lg-film-cap');
      if (cap) cap.textContent = `The first snap it counted on: ${res.filmWords ?? ''}`;
      kids.push(el('div', { className: 'sb-try-film' }, [film]));
    } else kids.push(el('p', { text: `It didn’t come up in ${res.snaps} snaps. It may be rare, or need a situation this quick look doesn’t reach. You can still keep it.` }));
    return kids;
  }
  const buttons = (): HTMLButtonElement[] => [go, watch];
  const busy = (on: boolean): void => { for (const b of buttons()) b.disabled = on; };
  const goWords = (): string => `Practice it: ${env.practice().toLocaleString('en-US')} snaps`;
  const go = button(goWords(), () => {
    const size = env.practice(), mine = ++turn, note = status('Playing snaps…');
    busy(true);
    result.replaceChildren(note, tipBox(env.follow));
    const alive = (): boolean => mine === turn && result.isConnected;
    void playTryRun(startTryRun(r, env.settings(), env.seed(), { size }), (n) => { note.textContent = `Playing snaps… ${n.toLocaleString('en-US')} of ${size.toLocaleString('en-US')}`; }, alive).then((res) => {
      if (res && alive()) result.replaceChildren(el('p', { className: 'sb-sure', text: `It counted on ${res.fired.toLocaleString('en-US')} of ${res.snaps.toLocaleString('en-US')} snaps. Over many more, expect ${rangeWords(res.fired, res.snaps)}.` }), ...tryRunView(res).slice(1));
      busy(false);
    }, (e: unknown) => {
      if (alive()) result.replaceChildren(el('p', { className: 'sb-note', text: `Practice stopped: ${e instanceof Error ? e.message : String(e)}` }));
      busy(false);
    });
  }, 'secondary');
  const watch = button('Watch one', () => {
    const mine = ++turn;
    busy(true);
    result.replaceChildren(status('Looking for one…'));
    requestAnimationFrame(() => setTimeout(() => {
      try { if (mine === turn && result.isConnected) result.replaceChildren(...once(tryRule(r, env.settings(), env.seed()))); } finally { busy(false); }
    }, 0));
  }, 'quiet');

  const name = el('input', { className: 'sb-name' });
  name.type = 'text'; name.maxLength = 60; name.placeholder = 'Name it (optional)'; name.value = r.name ?? '';
  name.setAttribute('aria-label', 'Name');
  name.addEventListener('change', () => { if (name.value.trim()) r.name = name.value.trim(); else delete r.name; env.changed(); });

  paintParts();
  paintOut();
  repaint();
  const root = el('div', { className: 'sb-editor2' }, [
    sentence, checks,
    el('h3', { className: 'sb-step-h', text: 'When' }), col,
    el('h3', { className: 'sb-step-h', text: 'Then' }), out,
    el('h3', { className: 'sb-step-h', text: 'Practice' }),
    practicePick({ size: env.practice(), league: env.league, pick: (n) => { env.setPractice(n); go.textContent = goWords(); } }),
    el('div', { className: 'sb-rule-actions' }, [go, watch]), result,
    name,
  ]);
  return { root, repaint };
}
