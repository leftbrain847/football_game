/**
 * The house rule as one large sentence whose every word is tapped to change (DOM only; the words are `wording.ts`,
 * how conditions join is `league/sandbox/joins.ts`). "and" between a move and a broken tackle turns into "that caused"
 * and back at a tap; between anything else the tap says plainly why it can't. The words are spans with a button's role,
 * not buttons: a button can't wrap over two lines, and a sentence has to.
 */
import { conditionSpec, outcomeSpec, ruleProblems, type CustomRule, type GameConfig, type RuleCondition } from '../../../engine/src';
import { CAUSES, addPart, causeResult, closeRule, flipJoin, openRule, removePart, replacePart, resultsFor, withOpen, type Join, type OpenRule } from '../../league/sandbox';
import { button, segmented } from '../ds/components';
import { sheet } from '../kit';
import { el } from '../ui';
import { CONDITION_ITEMS, OUTCOME_ITEMS, openPicker, type ParamValue } from './picker';
import { CAUSED_LIMIT, partWords, plainSentence, sentenceOf, type Tap, type Word } from './wording';

export interface SentenceOptions {
  /** The rules it will play under: what can never happen together, or never at all, is said in the lists. */
  config: () => Pick<GameConfig, 'sport'>;
  changed: () => void;
}

const HINT: Record<Tap['on'], string> = {
  when: 'Turn the rule on or off', part: 'Change what has to happen', partN: 'Change it', join: 'Change how these go together',
  then: 'Change what happens', side: 'Give the points to the other side', thenN: 'Change the number',
};

const cond = (id: string, v: ParamValue): RuleCondition => ({ id, ...(v.n !== undefined ? { n: v.n } : {}), ...(v.role ? { role: v.role } : {}) });
const CAUSED_AS = CAUSES.map((p) => p.as);

/** `rule`'s sentence. It changes `rule` in place and calls `changed` after every change. */
export function ruleSentence(rule: CustomRule, o: SentenceOptions): { node: HTMLElement; paint: () => void } {
  const say = el('p', { className: 'sb-say' }), more = el('div', { className: 'sb-more' }), node = el('div', {}, [say, more]);
  say.setAttribute('role', 'group');
  let open: OpenRule = openRule(rule.when);
  let before: string[] = [];

  const save = (next: OpenRule, focus?: () => void): void => { open = next; withOpen(rule, next); done(); focus?.(); };
  const done = (): void => { paint(); o.changed(); };
  const refocus = (at: number) => (): void => { (say.querySelectorAll('.sb-tap')[at] as HTMLElement | undefined)?.focus({ preventScroll: true }); };

  /** Why this condition, beside the others, never happens (null: it can). */
  const clash = (others: readonly RuleCondition[]) => (id: string): string | null => {
    const now = new Set(ruleProblems({ when: [...others], then: rule.then }, o.config()));
    return ruleProblems({ when: [...others, { id }], then: rule.then }, o.config()).find((p) => !now.has(p) && !p.endsWith('twice.')) ?? null;
  };

  function pickPart(k: number, focus: () => void): void {
    const c = open.parts[k]!, isResult = open.joins[k - 1] === 'caused', w = partWords(c);
    const others = open.parts.filter((_, i) => i !== k);
    openPicker({
      title: k ? (isResult ? 'That caused…' : 'And…') : 'When…', items: CONDITION_ITEMS, current: c.id, param: (id) => conditionSpec(id)?.param, value: { n: c.n, role: c.role },
      remark: clash(others),
      head: (close) => [
        ...(isResult ? [el('p', { className: 'sb-pick-why', text: `${CAUSED_LIMIT} Pick something else here and the two are joined by “and”.` })] : []),
      ],
      foot: (close) => [
        ...(open.parts.length > 1 ? [button(`Take out “${w.num ? `${w.text} ${w.num}` : w.text}”`, () => { close(); save(removePart(open, k), focus); }, 'secondary', 'sb-pick-out')] : []),
      ],
      pick: (id, v) => save(CAUSED_AS.includes(id) ? causeResult(open, k, cond(id, v)) : replacePart(open, k, cond(id, v)), focus),
      onClose: focus,
    });
  }

  function addMore(focus: () => void): void {
    const last = open.parts.length - 1, results = last < 0 ? [] : resultsFor(open, last);
    let join: Join = 'and', swap = false;
    const add = (): (() => void) => openPicker({
      title: join === 'caused' ? 'That caused…' : open.parts.length ? 'And…' : 'When…', current: '', value: {}, param: (id) => conditionSpec(id)?.param,
      items: join === 'caused' ? CONDITION_ITEMS.filter((i) => results.includes(i.id)) : CONDITION_ITEMS, remark: join === 'and' ? clash(open.parts) : () => null,
      head: (close) => (last < 0 ? [] : [
        segmented<Join>([{ id: 'and', label: 'and' }, { id: 'caused', label: 'that caused' }], join, (j) => { join = j; swap = true; close(); add(); }, 'How it goes with the rest'),
        ...(join === 'caused' ? [el('p', { className: 'sb-pick-why', text: results.length ? `After ${partWords(open.parts[last]!).text}, the game can trace a broken tackle. Nothing else yet.` : CAUSED_LIMIT })] : []),
      ]),
      pick: (id, v) => save(CAUSED_AS.includes(id) ? addCaused(open, cond(id, v)) : addPart(open, cond(id, v), join), focus),
      onClose: () => { if (swap) swap = false; else focus(); },
    });
    add();
  }

  /** The word between two that can't be "that caused": both words, the one that stands marked, and why. */
  function explainJoin(k: number, focus: () => void): void {
    const sh = sheet('How these go together', focus), a = partWords(open.parts[k]!), b = partWords(open.parts[k + 1]!);
    const say = (w: { text: string; num?: string }): string => (w.num ? `${w.text} ${w.num}` : w.text);
    const option = (label: string, help: string, on: boolean): HTMLElement => {
      const x = el('button', { className: `sb-pick-item${on ? ' on' : ''}`, onClick: sh.close }, [el('span', { className: 'sb-pick-label', text: label }), el('span', { className: 'sb-pick-help', text: help })]);
      x.type = 'button';
      x.disabled = !on;
      x.setAttribute('aria-pressed', String(on));
      return x;
    };
    sh.root.classList.add('sb-pick');
    sh.body.replaceChildren(
      option('and', `Both true of the same snap: ${say(a)}, ${say(b)}.`, true),
      option('that caused', 'Not for these two.', false),
      el('p', { className: 'sb-pick-why', text: CAUSED_LIMIT }),
    );
  }

  /** Under the sentence: one more condition, and, after a move, the one thing it can be said to have caused. */
  function paintMore(): void {
    const last = open.parts.length - 1, chip = (text: string, act: (focus: () => void) => void): HTMLElement => {
      const b = el('button', { className: 'sb-more-btn', text, onClick: () => act(() => (more.children[0] as HTMLElement | undefined)?.focus({ preventScroll: true })) });
      b.type = 'button';
      return b;
    };
    more.replaceChildren(chip(last < 0 ? 'Pick what has to happen' : '+ and…', addMore), ...(last < 0 ? [] : resultsFor(open, last)).map((id) =>
      chip(`+ that caused ${partWords({ id }).text}`, (focus) => save(addPart(open, { id }, 'caused'), focus))));
  }

  function tapped(t: Tap, at: number): void {
    const focus = refocus(at);
    switch (t.on) {
      case 'when': if (rule.off) delete rule.off; else rule.off = true; done(); focus(); return;
      case 'part': case 'partN': pickPart(t.k, focus); return;
      case 'join': { const f = flipJoin(open, t.k); if (f) { save(f); focus(); } else explainJoin(t.k, focus); return; }
      case 'side': rule.then = { ...rule.then, id: rule.then.id === 'offensePoints' ? 'defensePoints' : 'offensePoints', n: rule.then.n ?? pointsOf(rule) }; done(); focus(); return;
      case 'then': case 'thenN': openPicker({
        title: 'Then…', items: OUTCOME_ITEMS, current: rule.then.id, param: (id) => outcomeSpec(id)?.param, value: { n: rule.then.n },
        pick: (id, v) => { rule.then = v.n !== undefined ? { id, n: v.n } : { id }; done(); focus(); }, onClose: focus,
      });
    }
  }

  function word(w: Word, at: number, fresh: boolean): HTMLElement {
    const t = w.tap!, s = el('span', { className: `sb-tap ${w.look}${fresh ? ' fresh' : ''}`, text: w.text, onClick: () => tapped(t, at) });
    if (t.on === 'join' && flipJoin(open, t.k)) s.classList.add('turns');
    s.tabIndex = 0;
    s.setAttribute('role', 'button');
    s.setAttribute('aria-label', `${w.text}. ${HINT[t.on]}`);
    s.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tapped(t, at); } });
    return s;
  }

  function paint(): void {
    const words = sentenceOf(rule, open), kids: Node[] = [];
    let at = 0;
    words.forEach((w, i) => {
      if (!w.tap) { kids[kids.length - 1]!.appendChild(el('span', { className: 'sb-stop', text: w.text })); return; }
      if (kids.length) kids.push(document.createTextNode(' '));
      const s = word(w, at++, before.length > 0 && !before.includes(w.text));
      // A comma or full stop stays on the line of the word before it, outside that word.
      kids.push(words[i + 1] && !words[i + 1]!.tap ? el('span', {}, [s]) : s);
    });
    before = words.map((w) => w.text);
    say.classList.toggle('off', !!rule.off);
    say.setAttribute('aria-label', plainSentence(rule));
    say.replaceChildren(...kids);
    paintMore();
  }
  paint();
  return { node, paint };
}

const pointsOf = (rule: CustomRule): number => { const p = outcomeSpec(rule.then.id)?.param; return p?.kind === 'number' ? p.default : 1; };
/** A whole "a move that caused a broken tackle" picked as one more condition. */
const addCaused = (o: OpenRule, c: RuleCondition): OpenRule => openRule([...closeRule(o), c]);
