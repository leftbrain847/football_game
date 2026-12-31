/** House rules, format "Sentence": each rule one large sentence, every word tapped to change (`sentence.ts`). */
import type { CustomRule } from '../../../../../engine/src';
import { PRACTICE } from '../../../../league/sandbox/practice';
import { startTryRun, type TryRunResult } from '../../../../league/sandbox/tryrun';
import { tryRule, type TryItResult } from '../../../../league/sandbox/tryit';
import { button } from '../../../ds/components';
import { el } from '../../../ui';
import { playTryRun, tryItView } from '../../tryrun';
import type { FormatHost, FormatSpec, RuleFormat } from '../types';
import { ruleSentence } from './sentence';
import { SCOPE, ruleSheet } from './word_sheet';
import { PRACTICE_LEAD, practiceWords, whatCounts } from './wording';
import { tipBox } from '../../../tips/wait';
import './sentence.css';

const snapsText = (n: number): string => `${n.toLocaleString('en-US')} snaps`;

function make(host: FormatHost): RuleFormat {
  const tries = new Map<CustomRule, TryItResult | TryRunResult>();
  /** Repaints every word that says how many snaps. */
  let snapsWords: (() => void)[] = [];

  /** Every rule is open here: the one last changed is what another format opens. */
  const touched = (r: CustomRule): void => { host.opened.clear(); host.opened.add(r); };

  function body(): HTMLElement {
    const list = host.rules();
    snapsWords = [];
    const add = button('Add a house rule', () => {
      const r: CustomRule = { when: [{ id: 'move', n: 0 }, { id: 'brokenTackle' }], then: { id: 'offensePoints', n: 1 } };
      list.push(r); touched(r); host.edited(); host.redraw();
    }, list.length ? 'secondary' : 'primary', 'sb-add');
    return el('div', { className: 'sb-rules' }, [
      el('p', { className: 'sb-lede', text: list.length ? 'Tap any word to change it.' : 'A house rule is one sentence: when something happens on a snap, this is what it’s worth. You write it by tapping its words.' }),
      ...list.map(ruleCard),
      ...(list.length > 1 ? [el('p', { className: 'sb-note', text: 'If two rules fit the same snap, the one higher up counts.' })] : []),
      add,
      ...(list.length && host.league ? [practice()] : []),
    ]);
  }

  /** The words that say how many snaps, tapped to choose: every rule's Try it and, in a league, the teams' practice. */
  function snapsWord(): HTMLElement {
    const n = el('button', { className: 'sb-tap part', onClick: () => {
      const sh = ruleSheet('How many practice snaps', () => n.focus({ preventScroll: true }));
      sh.body.replaceChildren(el('p', { className: 'sb-pick-why', text: PRACTICE_LEAD }), el('div', { className: 'sb-pick-list' }, PRACTICE.sizes.map((size) => {
        const on = size === host.snaps();
        const b = el('button', { className: `sb-pick-item${on ? ' on' : ''}`, onClick: () => { host.setSnaps(size); snapsWords.forEach((f) => f()); sh.close(); } },
          [el('span', { className: 'sb-pick-label', text: snapsText(size) }), el('span', { className: 'sb-pick-help', text: practiceWords(size, host.league) })]);
        b.type = 'button';
        b.setAttribute('aria-pressed', String(on));
        return b;
      })));
    } });
    n.type = 'button';
    const paint = (): void => { n.textContent = snapsText(host.snaps()); n.setAttribute('aria-label', `${snapsText(host.snaps())}. Change how many`); };
    paint();
    snapsWords.push(paint);
    return n;
  }

  /** A league's own practice under the house rules, said once for all of them. */
  const practice = (): HTMLElement => el('section', { className: 'sb-practice' }, [
    el('p', { className: 'sb-say small' }, [el('span', { text: 'Teams practice these for ' }), snapsWord(), el('span', { text: '.' })]),
    el('p', { className: 'sb-note', text: 'That many twice over before the first season under these rules, half as many before each season after, and what they learn adds up. Rules that seldom pay get up to double. It’s the same number Try it uses.' }),
  ]);

  function ruleCard(r: CustomRule): HTMLElement {
    const problems = el('ul', { className: 'sb-problems' });
    const counts = el('div', { className: 'sb-counts' });
    counts.setAttribute('aria-live', 'polite');
    const on = el('input');
    on.type = 'checkbox';
    const paintProblems = (): void => {
      const c = host.checks(r);
      problems.replaceChildren(...c.problems.map((p) => el('li', { text: p })), ...c.notes.map((p) => el('li', { className: 'sb-note', text: p })));
      counts.replaceChildren(...(c.problems.length ? [] : whatCounts(r)).map((t) => el('p', { text: t })));
      on.checked = !r.off;
    };
    /** Bumped when a running tryout of this rule should stop (the rule changed). A redraw drops the card, and its run with it. */
    let tryTurn = 0;
    const changed = (): void => { tries.delete(r); tryTurn++; paintTry(); paintProblems(); touched(r); host.edited(); };
    const sentence = ruleSentence(r, { config: host.config, changed });
    const name = el('input', { className: 'sb-name' });
    name.type = 'text'; name.maxLength = 60; name.placeholder = 'Name it (optional)'; name.value = r.name ?? '';
    name.setAttribute('aria-label', 'Name');
    name.addEventListener('change', () => { if (name.value.trim()) r.name = name.value.trim(); else delete r.name; host.edited(); });
    on.addEventListener('change', () => { if (on.checked) delete r.off; else r.off = true; sentence.paint(); changed(); });
    paintProblems();
    const result = el('div', { className: 'sb-try' });
    const paintTry = (): void => { const res = tries.get(r); result.replaceChildren(...(res ? tryItView(res) : [])); };
    paintTry();
    const busyTry = (busy: boolean): void => { oneBtn.disabled = busy; tryBtn.textContent = busy ? 'Stop' : 'Try it'; };
    const note = el('p', { className: 'sb-note' });
    note.setAttribute('role', 'status');
    let running = 0;
    // A sized run: played a slice at a time, the page free in between; dropped if stopped, the rule changes or the card goes.
    const tryBtn = button('', () => {
      if (running && running === tryTurn) { tryTurn++; return; }
      const size = host.snaps(), turn = running = ++tryTurn;
      const alive = (): boolean => turn === tryTurn && result.isConnected;
      note.textContent = 'Playing snaps…';
      result.replaceChildren(note, tipBox(host.follow));
      busyTry(true);
      const over = (): void => { if (running === turn) { running = 0; busyTry(false); } };
      void playTryRun(startTryRun(r, host.settings(), host.seed(), { size }), (n) => { note.textContent = `Playing snaps… ${n.toLocaleString('en-US')} of ${size.toLocaleString('en-US')}`; }, alive).then((res) => {
        if (res && alive()) tries.set(r, res);
        if (running === turn && result.isConnected) paintTry();
        over();
      }, (e: unknown) => {
        if (result.isConnected) result.replaceChildren(el('p', { className: 'sb-note', text: `The tryout stopped: ${e instanceof Error ? e.message : String(e)}` }));
        over();
      });
    }, 'secondary');
    const oneBtn = button('Show me one', () => {
      const turn = ++tryTurn;
      oneBtn.disabled = true;
      note.textContent = 'Looking for a snap it fires on…';
      result.replaceChildren(note);
      requestAnimationFrame(() => setTimeout(() => {
        if (turn === tryTurn && result.isConnected) { tries.set(r, tryRule(r, host.settings(), host.seed())); paintTry(); }
        oneBtn.disabled = false;
      }, 0));
    }, 'quiet');
    busyTry(false);
    host.onRepaint(paintProblems);
    return el('article', { className: 'sb-rule' }, [
      name,
      sentence.node,
      counts,
      problems,
      el('div', { className: 'sb-rule-actions' }, [tryBtn, el('span', { className: 'sb-try-on' }, [el('span', { text: 'on ' }), snapsWord()]), oneBtn]),
      result,
      el('div', { className: 'sb-rule-foot' }, [el('label', { className: 'sb-toggle' }, [on, el('span', { text: 'On' })]), button('Delete', () => host.remove(r), 'quiet')]),
    ]);
  }

  return { body };
}

export const sentenceFormat: FormatSpec = { id: 'sentence', label: 'Sentence', scope: SCOPE, make };
