/** House rules, format "Chain": each rule a chain of cards, what happens, what it caused, what it's worth (`chain_card.ts`). */
import type { CustomRule } from '../../../../../engine/src';
import { PRACTICE } from '../../../../league/sandbox/practice';
import { startTryRun, type TryRunResult } from '../../../../league/sandbox/tryrun';
import { tryRule, type TryItResult } from '../../../../league/sandbox/tryit';
import { button, segmented } from '../../../ds/components';
import { el } from '../../../ui';
import { playTryRun, tryItView } from '../../tryrun';
import type { FormatHost, FormatSpec, RuleFormat } from '../types';
import { ruleSentence } from './chain';
import { SCOPE, chainCard } from './chain_card';
import { certaintyWords } from './practice';
import { tipBox } from '../../../tips/wait';
import './chain.css';

function make(host: FormatHost): RuleFormat {
  const tries = new Map<CustomRule, TryItResult | TryRunResult>(), { opened } = host;
  // A lone rule starts open; the rest show their sentence.
  if (!opened.size && host.rules().length === 1) opened.add(host.rules()[0]!);

  function body(): HTMLElement {
    const list = host.rules();
    const add = button('Add a house rule', () => {
      const r: CustomRule = { when: [], then: { id: 'offensePoints', n: 1 } };
      list.push(r); opened.clear(); opened.add(r); host.edited(); host.redraw();
      host.find('.sb-rule:last-of-type')?.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
    }, 'secondary', 'sb-add');
    return el('div', { className: 'sb-rules' }, [
      el('p', { className: 'sb-lede', text: 'Build a rule from the top down: what happens, what it caused, what it’s worth. If two rules fit the same play, the higher one counts.' }),
      ...list.map(ruleCard),
      add,
      practiceCard(),
    ]);
  }

  /** How many snaps teams practice the rules, and what fewer cost. The same number is what "Play … snaps" plays. */
  function practiceCard(): HTMLElement {
    const words = el('div', { className: 'ch-certain' });
    const paint = (): void => words.replaceChildren(...certaintyWords(host.snaps(), host.league).map((t, i) => el('p', { className: i ? 'sb-note' : 'ch-certain-lead', text: t })));
    const pick = segmented<string>(PRACTICE.sizes.map((n) => ({ id: String(n), label: n.toLocaleString('en-US') })), String(host.snaps()), (id) => {
      host.setSnaps(Number(id));
      paint();
      playButtons.forEach((b) => { b.textContent = playWords(); });
    }, 'Practice snaps');
    paint();
    return el('section', { className: 'sb-dial ds-card ch-practice' }, [
      el('h3', { className: 'sb-ed-title', text: 'Practice snaps' }),
      el('p', { className: 'sb-ed-help', text: host.league ? 'Before a season, every team practices your rules to find out which players they suit. This is how many snaps they get, twice over, before the first season under these rules; half as many before each season after. Rules that seldom pay get up to double. Only what shows up both times is trusted.' : 'How many snaps a rule is tried on.' }),
      pick, words,
    ]);
  }
  const playWords = (): string => `Play ${host.snaps().toLocaleString('en-US')} snaps`;
  const playButtons = new Set<HTMLButtonElement>();

  function ruleCard(r: CustomRule, i: number): HTMLElement {
    const problems = el('ul', { className: 'sb-problems' });
    const sentence = el('p', { className: 'ch-sentence', text: ruleSentence(r) });
    sentence.setAttribute('aria-live', 'polite');
    const paintProblems = (): void => {
      // Nothing picked yet: the empty first card asks for it, no warning needed.
      const c = r.when.length ? host.checks(r) : { problems: [], notes: [] };
      problems.replaceChildren(...c.problems.map((p) => el('li', { text: p })), ...c.notes.map((p) => el('li', { className: 'sb-note', text: p })));
      sentence.textContent = ruleSentence(r);
      for (const b of [showBtn, playBtn]) b.disabled = !r.when.length || running;
    };
    /** Bumped when a running tryout of this rule should stop (the rule changed). A redraw drops the card, and its run with it. */
    let tryTurn = 0;
    const changed = (): void => { tries.delete(r); tryTurn++; result.replaceChildren(); paintProblems(); host.edited(); };
    const name = el('input', { className: 'sb-name' });
    name.type = 'text'; name.maxLength = 60; name.placeholder = 'Name it (optional)'; name.setAttribute('aria-label', 'Rule name'); name.value = r.name ?? '';
    name.addEventListener('change', () => { if (name.value.trim()) r.name = name.value.trim(); else delete r.name; changed(); });
    const on = el('input');
    on.type = 'checkbox'; on.checked = !r.off;
    on.addEventListener('change', () => { if (on.checked) delete r.off; else r.off = true; changed(); });
    const result = el('div', { className: 'sb-try' });
    const paintTry = (): void => { const res = tries.get(r); result.replaceChildren(...(res ? tryItView(res) : [])); };
    let running = false;
    const busy = (yes: boolean): void => { running = yes; for (const b of [showBtn, playBtn]) b.disabled = yes || !r.when.length; };
    const started = (): { turn: number; note: HTMLElement } => {
      const note = el('p', { className: 'sb-note', text: 'Playing snaps…' });
      note.setAttribute('role', 'status');
      busy(true);
      result.replaceChildren(note);
      return { turn: ++tryTurn, note };
    };
    // Every play in the book once or more, and the first snap the rule fired on as a film.
    const showBtn = button('Show me one', () => {
      const { turn } = started();
      requestAnimationFrame(() => setTimeout(() => {
        if (turn === tryTurn && result.isConnected) tries.set(r, tryRule(r, host.settings(), host.seed()));
        paintTry();
        busy(false);
      }, 0));
    }, 'secondary');
    // A sized run: played a slice at a time, the page free in between; dropped if the rule changes or the card goes.
    const playBtn = button(playWords(), () => {
      const size = host.snaps(), { turn, note } = started();
      result.appendChild(tipBox(host.follow));
      const alive = (): boolean => turn === tryTurn && result.isConnected;
      void playTryRun(startTryRun(r, host.settings(), host.seed(), { size }), (n) => { note.textContent = `Playing snaps… ${n.toLocaleString('en-US')} of ${size.toLocaleString('en-US')}`; }, alive).then((res) => {
        if (res && alive()) tries.set(r, res);
        if (result.isConnected) paintTry();
        busy(false);
      }, (e: unknown) => {
        if (result.isConnected) result.replaceChildren(el('p', { className: 'sb-note', text: `The tryout stopped: ${e instanceof Error ? e.message : String(e)}` }));
        busy(false);
      });
    }, 'secondary', 'ch-play');
    playButtons.add(playBtn);
    paintTry();
    paintProblems();
    host.onRepaint(paintProblems);
    const del = button('Delete', () => host.remove(r), 'quiet');
    const isOpen = opened.has(r);
    const fold = button(isOpen ? 'Done' : 'Change', () => { if (isOpen) opened.delete(r); else opened.add(r); host.redraw(); }, 'quiet', 'ch-fold');
    fold.setAttribute('aria-expanded', String(isOpen));
    fold.setAttribute('aria-label', `${isOpen ? 'Close' : 'Change'} rule ${i + 1}`);
    return el('article', { className: `sb-rule ds-card${r.off ? ' off' : ''}` }, [
      el('div', { className: 'sb-rule-head' }, [isOpen ? name : el('h3', { className: 'ch-name', text: r.name ?? `Rule ${i + 1}` }), el('label', { className: 'sb-toggle' }, [on, el('span', { text: 'On' })]), fold]),
      ...(isOpen ? [chainCard(r, () => changed())] : []),
      sentence,
      problems,
      el('div', { className: 'sb-rule-actions' }, isOpen ? [showBtn, playBtn, del] : [del]),
      ...(isOpen ? [result] : []),
    ]);
  }

  return { body: () => { playButtons.clear(); return body(); } };
}

export const chainFormat: FormatSpec = { id: 'chain', label: 'Chain', scope: SCOPE, make };
