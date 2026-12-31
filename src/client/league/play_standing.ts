/**
 * "Where it stands" on a play's page: a meter from Surprise to Solved (how well the other teams' defenses know it) and
 * how well your own team does. The numbers are the staffs' own (src/league/adapt/know.ts), this season's games so far
 * included. DOM only.
 */
import type { FranchiseState } from '../../franchise';
import { filmNow } from '../../league/myseason/played';
import { executionWords, knownWord, reactionWords, standingOf, type Execution, type PlayStanding } from '../../league/adapt/know';
import { h, mount } from '../teams/svg';
import { el } from '../ui';

/** Where a play stands today in this franchise; null in a league without staffs. */
export const playStanding = (state: FranchiseState, pid: string): PlayStanding | null => standingOf(state, pid, filmNow(state));

const pct = (v: number): string => `${Math.round(v * 100)}%`;
/** A bar filled to `v` (0 to 1), or marked there; the CSP allows no inline styles, so it is drawn. */
const bar = (v: number, label: string, mark: boolean): SVGElement => mount(h('svg', { viewBox: '0 0 100 6', preserveAspectRatio: 'none', class: 'ps-bar', role: 'img', 'aria-label': label }, [
  h('rect', { x: 0, y: 0, width: 100, height: 6, rx: 1, class: 'ps-track' }),
  ...(mark ? [h('rect', { x: 49.75, y: 0, width: 0.5, height: 6, class: 'ps-mid' }), h('rect', { x: (Math.min(98, Math.max(0, v * 100 - 1))).toFixed(1), y: 0, width: 2, height: 6, class: 'ps-mark' })] : [h('rect', { x: 0, y: 0, width: (v * 100).toFixed(1), height: 6, rx: 1, class: 'ps-fill' })]),
]));

/** "Your team knows this play: 50%", and what that does. */
export const knowsLine = (x: Execution): HTMLElement => el('div', { className: 'ps-row' }, [
  el('p', { className: 'ps-head' }, [el('span', { text: 'Your team knows this play' }), el('b', { className: 'num', text: pct(x.known) })]),
  bar(x.known, `Your team knows it ${pct(x.known)}`, false),
  el('p', { className: 'ui-note', text: executionWords(x) }),
]);

export function playStandingEl(s: PlayStanding, abbr: (team: string) => string): HTMLElement {
  const word = knownWord(s.known), best = s.defenses[0]!;
  return el('div', { className: 'ps' }, [
    el('div', { className: 'ps-row' }, [
      el('p', { className: 'ps-head' }, [el('span', { text: 'To their defenses' }), el('b', { text: word })]),
      bar(s.known, `${word}, on a scale from Surprise to Solved`, true),
      el('p', { className: 'ps-ends' }, [el('span', { text: 'Surprise' }), el('span', { text: 'Solved' })]),
      el('p', { className: 'ui-note', text: `${reactionWords(s.known)} to it.${knownWord(best.known) !== word || best.known - s.known >= 0.1 ? ` ${abbr(best.team)} knows it best.` : ''} ${s.learning ? 'They learn it from the league’s games. A defense you run it at yourself learns it as that game goes on, and your next opponent has watched the season games you played or watched.' : 'Defenses in this league learn no new plays: their adaptation speed is Off.'}` }),
    ]),
    ...(s.mine ? [knowsLine(s.mine)] : []),
  ]);
}
