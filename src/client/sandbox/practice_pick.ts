/**
 * How many practice snaps: 100, 300, 500 or 1,000 (J, 2026-12-28), each with what it buys in certainty drawn as a bar:
 * where a play that really happens on 10 of every 100 snaps could show up. The same number is what a league's teams
 * take to learn its house rules (`league/sandbox/practice.ts`). DOM only.
 */
import { PRACTICE_SIZES, shareRange, type PracticeSize } from '../../league/sandbox/practice';
import { h, mount } from '../teams/svg';
import { el } from '../ui';

export const PRACTICE_VIEW = {
  /** The play the bars are about: this many in 100 snaps. */
  true: 10,
  /** The bars' scale, in 100 snaps, and their drawing size. */
  top: 20, w: 100, h: 14,
  /**
   * What each size found in practices of a rule paying 3 points for a hurdle, a truck or a juke that caused a broken
   * tackle (six 8-team leagues a move, 2026-12-28, docs/away/lanes/HC.md): how many showed the teams the running
   * back's trait it rewards (jumping; strength or weight; elusiveness or agility).
   */
  found: { practices: 18, by: { 100: 0, 300: 5, 500: 10, 1000: 14 } as Record<PracticeSize, number> },
};

const NAMES: Record<PracticeSize, string> = { 100: 'A quick guess', 300: 'A fair idea', 500: 'A good idea', 1000: 'The surest' };
const n = (v: number): string => v.toLocaleString('en-US');

/** "6 to 17 in 100": the range `fired` of `size` snaps leaves. */
export function rangeWords(fired: number, size: number): string {
  const [lo, hi] = shareRange(fired, size).map((v) => Math.round(v * 100)) as [number, number];
  return lo === hi ? `about ${lo} in 100` : `${lo} to ${hi} in 100`;
}

export function practicePick(o: { size: PracticeSize; pick: (size: PracticeSize) => void; league: boolean }): HTMLElement {
  const V = PRACTICE_VIEW, list = el('div', { className: 'sb-prac-list' });
  list.setAttribute('role', 'radiogroup');
  list.setAttribute('aria-label', 'Practice snaps');
  const rows = PRACTICE_SIZES.map((size) => {
    const [lo, hi] = shareRange((V.true / 100) * size, size), x = (v: number): number => (v * 100 * V.w) / V.top;
    const bar = mount(h('svg', { viewBox: `0 0 ${V.w} ${V.h}`, class: 'sb-prac-bar', 'aria-hidden': 'true', preserveAspectRatio: 'none' }, [
      h('rect', { x: 0, y: V.h / 2 - 0.5, width: V.w, height: 1, class: 'sb-prac-rail' }),
      h('rect', { x: x(lo), y: 3, width: x(hi) - x(lo), height: V.h - 6, rx: 2, class: 'sb-prac-range' }),
      h('rect', { x: x(V.true / 100) - 0.75, y: 0, width: 1.5, height: V.h, class: 'sb-prac-true' }),
    ]));
    const b = el('button', { className: 'sb-prac', onClick: () => { o.pick(size); paint(size); } }, [
      el('span', { className: 'sb-prac-n num', text: n(size) }),
      el('span', { className: 'sb-prac-mid' }, [
        el('span', { className: 'sb-prac-top' }, [el('span', { text: o.league ? `Teams got it ${V.found.by[size]} of ${V.found.practices} times` : NAMES[size] }), el('span', { className: 'num', text: rangeWords((V.true / 100) * size, size) })]),
        bar as unknown as HTMLElement,
      ]),
    ]);
    b.type = 'button';
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-label', `${n(size)} snaps: ${o.league ? `teams found what the rule rewards ${V.found.by[size]} of ${V.found.practices} times` : NAMES[size].toLowerCase()}. A play on ${V.true} of every 100 snaps shows up as ${rangeWords((V.true / 100) * size, size)}.`);
    list.appendChild(b);
    return b;
  });
  const paint = (size: PracticeSize): void => rows.forEach((b, k) => { const on = PRACTICE_SIZES[k] === size; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); });
  paint(o.size);
  return el('div', { className: 'sb-prac-box' }, [
    el('p', { className: 'sb-ed-help', text: `Fewer snaps are quicker but less certain. The bars show it: a play that really happens on ${V.true} of every 100 snaps could show up as anything in the gold.` }),
    list,
    ...(o.league ? [el('p', { className: 'sb-note', text: `Before each season your league’s teams take this many too, twice over, to work out which players your house rules make better. We tried ${V.found.practices} practices at each size, paying for hurdles, trucks and jukes: “got it” means they found what helps a running back. With few snaps they mostly find nothing, and play as if the rule changed nothing about who is good. One number covers all your house rules.` })] : []),
  ]);
}
