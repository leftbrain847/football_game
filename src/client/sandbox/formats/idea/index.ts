/**
 * House rules, format "Idea": start from a kind of play, answer two or three questions on a page of their own
 * (`start.ts`), then fine-tune (`editor.ts`). One rule is open at a time.
 */
import type { CustomRule } from '../../../../../engine/src';
import { button } from '../../../ds/components';
import { el } from '../../../ui';
import type { FormatHost, FormatSpec, RuleFormat } from '../types';
import { SCOPE } from './chips';
import { ruleEditor, type EditorEnv } from './editor';
import type { Aim } from './ideas';
import { plainRule } from './parts';
import { flowPage, ideaGrid, newFlow, startElse, type Flow } from './start';
import './idea.css';

function make(host: FormatHost): RuleFormat {
  const { opened } = host;
  // One rule at a time here: of several left open by another format, the last.
  const open = (r: CustomRule | undefined): void => { opened.clear(); if (r) opened.add(r); };
  open([...opened].pop());
  /** Reward or punish, and the questions being answered (their own page). */
  let aim: Aim = 'reward';
  let flow: Flow | null = null;
  const env = (changed: () => void): EditorEnv => ({ league: host.league, seed: host.seed, follow: host.follow, settings: host.settings, checks: host.checks, practice: host.snaps, setPractice: host.setSnaps, changed });

  /** Start from an idea: its questions, then the finished rule. */
  const ownPage = (): HTMLElement | null => flow && flowPage(flow, {
    env: env(() => {}), kicker: aim === 'reward' ? 'Reward' : 'Punish', go: () => host.redraw(true),
    leave: () => { flow = null; host.redraw(true); },
    keep: (r) => { flow = null; host.rules().push(r); host.edited(); host.redraw(true); },
  });

  function body(): HTMLElement {
    const list = host.rules();
    const add = button('Add a house rule', () => {
      const r: CustomRule = { when: [{ id: 'lateral' }, { id: 'groundBall' }], then: { id: 'incomplete' } };
      list.push(r); open(r); host.edited(); host.redraw();
    }, 'secondary', 'sb-add');
    const go = (f: Flow): void => { flow = f; host.redraw(true); };
    return el('div', { className: 'sb-rules' }, [
      ...(list.length ? [
        el('h2', { className: 'sb-ideas-h', text: list.length === 1 ? 'Your house rule' : `Your ${list.length} house rules` }),
        ...(list.length > 1 ? [el('p', { className: 'sb-lede', text: 'If two fit the same play, only the higher one counts.' })] : []),
        ...list.map(ruleCard),
      ] : []),
      ideaGrid({ aim, setAim: (a) => { aim = a; }, pick: (idea) => { if (idea) go(newFlow(idea, aim)); else startElse(aim, go); } }),
      el('div', { className: 'sb-scratch' }, [el('p', { className: 'sb-lede', text: 'Or skip the questions and fill one in yourself.' }), add]),
    ]);
  }

  function ruleCard(r: CustomRule): HTMLElement {
    const isOpen = opened.has(r);
    const on = el('input');
    on.type = 'checkbox'; on.checked = !r.off;
    on.addEventListener('change', () => { if (on.checked) delete r.off; else r.off = true; card.classList.toggle('off', !on.checked); host.edited(); });
    const change = button(isOpen ? 'Done' : 'Change', () => { open(isOpen ? undefined : r); host.redraw(); }, 'secondary');
    change.setAttribute('aria-expanded', String(isOpen));
    const kids: HTMLElement[] = [];
    if (r.name) kids.push(el('h3', { className: 'sb-ed-title', text: r.name }));
    if (isOpen) {
      const e = ruleEditor(r, env(host.edited));
      host.onRepaint(e.repaint);
      kids.push(e.root);
    } else {
      const { problems, notes } = host.checks(r);
      kids.push(el('p', { className: 'sb-big', text: plainRule(r) }), el('ul', { className: 'sb-problems' }, [...problems.map((p) => el('li', { text: p })), ...notes.map((p) => el('li', { className: 'sb-note', text: p }))]));
    }
    const card = el('article', { className: `sb-rule ds-card${r.off ? ' off' : ''}` }, [...kids, el('div', { className: 'sb-rule-actions sb-rule-foot' }, [change, button('Delete', () => host.remove(r), 'quiet'), el('label', { className: 'sb-toggle' }, [on, el('span', { text: 'On' })])])]);
    return card;
  }

  return { body, ownPage };
}

export const ideaFormat: FormatSpec = { id: 'idea', label: 'Idea', scope: SCOPE, make, quietBar: true };
