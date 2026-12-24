/**
 * The key matchup (src/game/presentation/matchup.ts) as a broadcast lower third: the offense man on the left, the
 * defender on the right, facing each other over the rating. It takes no taps and places itself nowhere: the screen
 * puts it in a wrapper. Text goes in as text.
 */
import { el } from '../../ui';
import type { MatchupCard, MatchupMan } from '../../../game/presentation/matchup';
import './matchup.css';

function man(m: MatchupMan, side: 'offense' | 'defense', color: string, face?: HTMLElement): HTMLElement {
  // The jersey goes on the second line, so the name has the width of a phone's half to itself.
  const num = `#${m.jersey}`;
  const node = el('div', { className: `mu-man mu-${side}` }, [
    ...(face ? [el('div', { className: 'mu-face' }, [face])] : []),
    el('div', { className: 'mu-who' }, [
      el('div', { className: 'mu-name', text: m.name.replace(`${num} `, '') }),
      el('div', { className: 'mu-meta', text: m.today ? `${num} · ${m.today}` : `${num} ${m.position} · ${m.what}` }),
    ]),
  ]);
  node.style.setProperty('--mu-team', color);
  return node;
}

const value = (m: MatchupMan, edge: boolean): HTMLElement => el('div', { className: edge ? 'mu-value mu-edge' : 'mu-value', text: String(m.value) });

/** `colors` by team (0 is you); `faces` are ready elements for the offense man and the defender, in that order. */
export function matchupEl(card: MatchupCard, colors: readonly [string, string], faces?: readonly [HTMLElement, HTMLElement]): HTMLElement {
  const { offense: o, defense: d } = card;
  const root = el('div', { className: 'mu-card' }, [
    el('div', { className: 'mu-row' }, [
      man(o, 'offense', colors[o.team], faces?.[0]),
      el('div', { className: 'mu-mid' }, [
        value(o, card.edge === 'offense'),
        value(d, card.edge === 'defense'),
        el('div', { className: 'mu-label', text: card.label }),
      ]),
      man(d, 'defense', colors[d.team], faces?.[1]),
    ]),
    el('div', { className: 'mu-line', text: card.sentence }),
  ]);
  root.setAttribute('role', 'status');
  root.setAttribute('aria-label', `${card.label}: ${o.name} ${o.what} ${o.value}, ${d.name} ${d.what} ${d.value}. ${card.sentence}`);
  return root;
}
