/** A man's star style on his card, and the page of all seven with how to beat them (src/game/next/star_card.ts). */
import type { FranchiseState, Player } from '../../franchise';
import { draftKnowledge } from '../../franchise/draft';
import { STAR_STYLES, starConfig, starOnCard, starsOf, starTexts, type StarStyle } from '../../game/next/star_card';
import { el } from '../ui';
import { add, openSheet } from './dom';

/** What the card says: his style and its one line. Null for most men, and for a prospect (it would give his true ratings away). */
export function starLine(state: FranchiseState, p: Player): { style: StarStyle; name: string; text: string; plays: boolean } | null {
  if (!state.players[p.id] || draftKnowledge(state)?.(p)) return null;
  const s = starOnCard(state, p.id);
  if (!s) return null;
  const t = starTexts(starConfig(state))[s.style];
  return { ...s, name: t.name, text: s.plays ? t.rule : 'good enough, but not lined up as one' };
}

export function starButton(state: FranchiseState, p: Player, host: HTMLElement): HTMLElement | null {
  const s = starLine(state, p);
  if (!s) return null;
  const open = (): void => openStars(state, host, s.style);
  return s.plays
    ? el('button', { className: 'xc-star', onClick: open }, [el('b', { text: `★ ${s.name}` }), el('span', { text: s.text }), el('i', { text: 'All seven, and how to beat them ›' })])
    : el('button', { className: 'xc-star off', onClick: open }, [el('b', { text: `★ ${s.name}: ` }), el('span', { text: `${s.text} ›` })]);
}

export function openStars(state: FranchiseState, host: HTMLElement, first?: StarStyle): void {
  const s = openSheet(host, 'Star styles'), texts = starTexts(starConfig(state));
  const mine = state.userTeamId ? starsOf(state, state.userTeamId) : {};
  const order = first ? [first, ...STAR_STYLES.filter((x) => x !== first)] : STAR_STYLES;
  add(s.body,
    el('p', { className: 'muted', text: 'The best few men play by a rule of their own. On any snap at most two a side do, each a different style.' }),
    ...order.map((id) => {
      const t = texts[id], yours = Object.keys(mine).filter((x) => mine[x] === id).map((x) => `${state.players[x]!.firstName} ${state.players[x]!.lastName}`);
      return el('section', { className: 'xc-style' }, [
        el('h3', {}, [el('b', { text: `★ ${t.name}` }), el('span', { className: 'muted', text: t.who })]),
        el('p', { text: t.rule }),
        el('p', {}, [el('b', { text: 'Beat him: ' }), el('span', { text: t.beat })]),
        ...(yours.length ? [el('p', { className: 'muted', text: `On your team: ${yours.join(', ')}` })] : []),
      ]);
    }));
}
