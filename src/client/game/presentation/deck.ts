/** The place between-plays cards go up, one at a time, each for its time (src/game/presentation/between_plays.ts). Takes no taps. */
import { el } from '../../ui';
import { facePortrait } from '../../faces';
import type { BetweenCard } from '../../../game/presentation/between_plays';
import { downCardEl, driveCardEl } from './drive_story';
import { matchupEl } from './matchup';
import './deck.css';

/** A card's element; a matchup with both men's portraits when both have one (franchise players). */
export function cardEl(c: BetweenCard, colors: readonly [string, string]): HTMLElement {
  if (c.kind === 'drive') return driveCardEl(c.card, colors);
  if (c.kind === 'down') return downCardEl(c.card, colors);
  const faces = [c.card.offense, c.card.defense].map((m) => facePortrait(m.id, 'thumb', { helmet: true }));
  const [o, d] = faces;
  return matchupEl(c.card, colors, o?.dataset['player'] && d?.dataset['player'] ? [o, d] : undefined);
}

export class CardDeck {
  readonly root = el('div', { className: 'bp-deck' });
  private timer: ReturnType<typeof setTimeout> | null = null;
  private queue: { ms: number; make: () => HTMLElement }[] = [];

  /** Put these up in turn, in place of whatever is up. */
  play(cards: readonly { ms: number; make: () => HTMLElement }[]): void {
    this.clear();
    this.queue = [...cards];
    this.step();
  }

  private step(): void {
    const c = this.queue.shift();
    this.timer = null;
    if (!c) return this.root.replaceChildren();
    this.root.replaceChildren(c.make());
    this.timer = setTimeout(() => this.step(), c.ms);
  }

  /** Down at once: the next play is called. */
  clear(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    this.queue = [];
    this.root.replaceChildren();
  }
}
