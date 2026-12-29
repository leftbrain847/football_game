/**
 * "Start from an idea" (docs/away/lanes/HC.md): pick a kind of play to reward or punish, answer two or three questions
 * with one tap each, and land on a finished rule to fine-tune and keep. The rule is written out as a sentence from the
 * first tap, with the part still to come left open. DOM only; the ideas are `ideas.ts`.
 */
import type { CustomRule } from '../../../../../engine/src';
import { clauseOf, listed, whenOf, type RulePart } from './parts';
import { button, segmented } from '../../../ds/components';
import { appBar, page } from '../../../kit';
import { h, mount } from '../../../teams/svg';
import { el } from '../../../ui';
import { SCOPE } from './chips';
import { pickCondition, ruleEditor, type EditorEnv } from './editor';
import { IDEAS, OTHER_RESULTS, POINT_CHOICES, ideaParts, paidSide, pointsThen, type Aim, type Idea } from './ideas';

/** The chalkboard drawing on an idea's tile. */
function art(a: Idea['art']): SVGElement {
  return mount(h('svg', { viewBox: '0 0 72 44', class: 'sb-idea-art', 'aria-hidden': 'true' }, [
    h('path', { d: a.path, class: 'sb-art-path', ...(a.dash ? { 'stroke-dasharray': a.dash } : {}) }),
    ...a.marks.map(([k, x, y]) => (k === 'x' ? h('path', { d: `M${x - 4} ${y - 4} L${x + 4} ${y + 4} M${x + 4} ${y - 4} L${x - 4} ${y + 4}`, class: 'sb-art-x' })
      : k === 'o' ? h('circle', { cx: x, cy: y, r: 4.5, class: 'sb-art-o' }) : h('ellipse', { cx: x, cy: y, rx: 5, ry: 3.4, class: 'sb-art-b' }))),
  ]));
}

const OTHER_ART: Idea['art'] = { path: 'M36 12 V32 M26 22 H46', marks: [] };

/** The grid of ideas, with the reward / punish switch over it. */
export function ideaGrid(o: { aim: Aim; setAim: (a: Aim) => void; pick: (idea: Idea | null) => void }): HTMLElement {
  const tile = (label: string, blurb: string, a: Idea['art'], go: () => void, extra = ''): HTMLButtonElement => {
    const b = el('button', { className: `sb-idea${extra}`, onClick: go }, [art(a) as unknown as HTMLElement, el('span', { className: 'sb-idea-words' }, [el('span', { className: 'sb-idea-label', text: label }), el('span', { className: 'sb-idea-blurb', text: blurb })])]);
    b.type = 'button';
    return b;
  };
  return el('section', { className: 'sb-ideas' }, [
    el('h2', { className: 'sb-ideas-h', text: 'Start from an idea' }),
    el('p', { className: 'sb-lede', text: 'Pick a kind of play. A few taps make it a rule.' }),
    segmented<Aim>([{ id: 'reward', label: 'Reward it' }, { id: 'punish', label: 'Punish it' }], o.aim, o.setAim, 'Reward or punish'),
    el('div', { className: 'sb-idea-grid' }, [
      ...IDEAS.map((i) => tile(i.label, i.blurb, i.art, () => o.pick(i))),
      tile('Something else', 'Any of the plays the game can spot', OTHER_ART, () => o.pick(null), ' wide'),
    ]),
  ]);
}

/** Where a person is in the questions. `idea` null: "something else", its first condition in `free`. */
export interface Flow { idea: Idea | null; aim: Aim; free: RulePart[]; answers: number[]; rule: CustomRule | null }
export const newFlow = (idea: Idea | null, aim: Aim, free: RulePart[] = []): Flow => ({ idea, aim, free, answers: [], rule: null });

const partsNow = (f: Flow): RulePart[] => (f.idea ? ideaParts(f.idea, f.answers) : f.free);
const asksOf = (f: Flow): number => (f.idea?.questions.length ?? 0) + 1;

/** One step back; false when that leaves the questions. */
export function stepBack(f: Flow): boolean {
  if (f.rule) { f.rule = null; return true; }
  return f.answers.pop() !== undefined;
}

/** The page for the step `f` is on. `go` redraws it (after a tap that moved on). */
export function flowPage(f: Flow, o: { env: EditorEnv; go: () => void; leave: () => void; keep: (r: CustomRule) => void; kicker: string }): HTMLElement {
  const back = (): void => { if (stepBack(f)) o.go(); else o.leave(); };
  const title = f.rule ? 'Your rule' : f.idea?.label ?? 'Something else';
  const bar = appBar({ kicker: o.kicker, title, back: { label: 'Back', onClick: back } });
  const own = (kids: HTMLElement[]): HTMLElement => page(bar, [el('div', { className: 'sb-flow' }, kids)], `sb ${SCOPE}`);
  if (f.rule) {
    const rule = f.rule;
    return own([
      ruleEditor(rule, o.env).root,
      el('div', { className: 'sb-applybar' }, [button('Start over', o.leave, 'quiet'), button('Keep this rule', () => o.keep(rule), 'primary')]),
    ]);
  }
  const k = f.answers.length, total = asksOf(f), q = f.idea?.questions[k];
  const parts = partsNow(f), side = paidSide(f.idea?.by ?? 'offense', f.aim);
  const said = parts.length ? listed(whenOf(parts).map(clauseOf)) : '';
  const sentence = el('p', { className: 'sb-big' }, [el('span', { text: said ? `When ${said}` : 'When' }), el('span', { className: 'sb-blank', text: ' … ' })]);
  const answer = (label: string, note: string | undefined, onClick: () => void): HTMLElement => {
    const b = el('button', { className: 'sb-answer', onClick }, [el('span', { className: 'sb-answer-label', text: label }), ...(note ? [el('span', { className: 'sb-answer-note', text: note })] : [])]);
    b.type = 'button';
    return b;
  };
  const finish = (then: CustomRule['then']): void => { f.rule = { when: whenOf(parts), then: { ...then } }; o.go(); };
  const body = q
    ? [el('h2', { className: 'sb-ask', text: q.ask }), el('div', { className: 'sb-answers' }, q.answers.map((a, i) => answer(a.label, a.note, () => { f.answers.push(i); o.go(); })))]
    : [
      el('h2', { className: 'sb-ask', text: f.aim === 'reward' ? 'What is it worth?' : 'What does it cost?' }),
      el('p', { className: 'sb-ed-help', text: side === 'offense' ? 'Extra points for the offense' : 'Extra points for the defense' }),
      el('div', { className: 'sb-points' }, POINT_CHOICES.map((n) => {
        const b = el('button', { className: 'sb-point', onClick: () => finish(pointsThen(side, n)) }, [el('b', { text: `+${n}` })]);
        b.type = 'button';
        b.setAttribute('aria-label', `${n} extra point${n === 1 ? '' : 's'} for the ${side}`);
        return b;
      })),
      el('p', { className: 'sb-ed-help', text: 'Or something other than points' }),
      el('div', { className: 'sb-answers' }, OTHER_RESULTS[side].filter((r) => !f.idea?.moot?.includes(r.then.id)).map((r) => answer(r.label, undefined, () => finish(r.then)))),
    ];
  return own([
    el('p', { className: 'sb-stepn', text: `Question ${k + 1} of ${total}` }),
    sentence,
    ...body,
  ]);
}

/** "Something else": pick the play from the whole list first. */
export const startElse = (aim: Aim, go: (f: Flow) => void): void => pickCondition(aim === 'reward' ? 'Reward…' : 'Punish…', (cond) => go(newFlow(null, aim, [{ cond, link: 'and' }])));
