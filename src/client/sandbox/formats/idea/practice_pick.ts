/**
 * How many practice snaps: 100, 300, 500 or 1,000 (J, 2026-12-28), each with what it buys in certainty drawn as a bar:
 * where a play that really happens on 10 of every 100 snaps could show up. The same number is what a league's teams
 * take to learn its house rules (`league/sandbox/practice.ts`). DOM only.
 */
import { PRACTICE, PRACTICE_FOUND } from '../../../../league/sandbox/practice';
import { h, mount } from '../../../teams/svg';
import { el } from '../../../ui';

/**
 * Where the true share most likely lies (about 19 times in 20) when `n` of `size` snaps did something: the Wilson
 * interval, so none in 100 reads as "0 to 4 in 100", not as never. For the words beside each size and each result.
 */
export function shareRange(n: number, size: number): [low: number, high: number] {
  const z = 1.96, m = Math.max(1, size), p = n / m, d = 1 + (z * z) / m;
  const mid = (p + (z * z) / (2 * m)) / d, half = (z * Math.sqrt((p * (1 - p)) / m + (z * z) / (4 * m * m))) / d;
  return [n <= 0 ? 0 : Math.max(0, mid - half), n >= m ? 1 : Math.min(1, mid + half)];
}

export const PRACTICE_VIEW = {
  /** The play the bars are about: this many in 100 snaps. */
  true: 10,
  /** The bars' scale, in 100 snaps, and their drawing size. */
  top: 20, w: 100, h: 14,
};

const NAMES: Record<number, string> = { 100: 'A quick guess', 300: 'A fair idea', 500: 'A good idea', 1000: 'The surest' };
const n = (v: number): string => v.toLocaleString('en-US');

/** "6 to 17 in 100": the range `fired` of `size` snaps leaves. */
export function rangeWords(fired: number, size: number): string {
  const [lo, hi] = shareRange(fired, size).map((v) => Math.round(v * 100)) as [number, number];
  return lo === hi ? `about ${lo} in 100` : `${lo} to ${hi} in 100`;
}

export function practicePick(o: { size: number; pick: (size: number) => void; league: boolean }): HTMLElement {
  const V = PRACTICE_VIEW, list = el('div', { className: 'sb-prac-list' });
  list.setAttribute('role', 'radiogroup');
  list.setAttribute('aria-label', 'Practice snaps');
  const rows = PRACTICE.sizes.map((size) => {
    const [lo, hi] = shareRange((V.true / 100) * size, size), x = (v: number): number => (v * 100 * V.w) / V.top;
    const bar = mount(h('svg', { viewBox: `0 0 ${V.w} ${V.h}`, class: 'sb-prac-bar', 'aria-hidden': 'true', preserveAspectRatio: 'none' }, [
      h('rect', { x: 0, y: V.h / 2 - 0.5, width: V.w, height: 1, class: 'sb-prac-rail' }),
      h('rect', { x: x(lo), y: 3, width: x(hi) - x(lo), height: V.h - 6, rx: 2, class: 'sb-prac-range' }),
      h('rect', { x: x(V.true / 100) - 0.75, y: 0, width: 1.5, height: V.h, class: 'sb-prac-true' }),
    ]));
    const b = el('button', { className: 'sb-prac', onClick: () => { o.pick(size); paint(size); } }, [
      el('span', { className: 'sb-prac-n num', text: n(size) }),
      el('span', { className: 'sb-prac-mid' }, [
        el('span', { className: 'sb-prac-top' }, [el('span', { text: o.league ? `Got it ${PRACTICE_FOUND.by[size]} of ${PRACTICE_FOUND.practices} times` : NAMES[size]! }), el('span', { className: 'num', text: rangeWords((V.true / 100) * size, size) })]),
        bar as unknown as HTMLElement,
      ]),
    ]);
    b.type = 'button';
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-label', `${n(size)} snaps: ${o.league ? `teams found what the rule rewards ${PRACTICE_FOUND.by[size]} of ${PRACTICE_FOUND.practices} times` : NAMES[size]!.toLowerCase()}. A play on ${V.true} of every 100 snaps shows up as ${rangeWords((V.true / 100) * size, size)}.`);
    list.appendChild(b);
    return b;
  });
  const paint = (size: number): void => rows.forEach((b, k) => { const on = PRACTICE.sizes[k] === size; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); });
  paint(o.size);
  return el('div', { className: 'sb-prac-box' }, [
    el('p', { className: 'sb-ed-help', text: `Fewer snaps are quicker but less certain. The bars show it: a play that really happens on ${V.true} of every 100 snaps could show up as anything in the gold.` }),
    list,
    ...(o.league ? [el('p', { className: 'sb-note', text: `Your league’s teams practice your house rules too, to work out which players they make better: this many snaps, twice over, before the first season under these rules, and half as many before each season after. Rules that seldom pay get up to double. We tried ${PRACTICE_FOUND.practices} first seasons at each size, paying for hurdles, trucks and jukes: “got it” means they found what helps a running back. With few snaps they mostly find nothing, and play as if the rule changed nothing about who is good. One number covers all your house rules.` })] : []),
  ]);
}
