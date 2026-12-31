/**
 * The explorer card's "Trade for him" button (A5), "Shop him" on one of your own. While the league sims, the button is disabled and greyed, and its
 * label is the reason; when the sim stops it is enabled again. Pure: the card paints the button with it.
 */

export const SIMMING_TRADE_LABEL = 'Simming: stop it to trade';

export interface TradeButtonInput {
  /** A trade screen is registered (the hub's tradeFor hook). */
  hasTrade: boolean;
  /** He is already on the user's team. */
  mine: boolean;
  /** The league sim owns the franchise right now. */
  busy: boolean;
  /** He can be shopped (the hub's shopHim hook): on your own man the button calls the other teams about him. */
  canShop?: boolean;
}

export interface TradeButtonState {
  disabled: boolean;
  label: string;
  title: string;
}

export function tradeButtonState(i: TradeButtonInput): TradeButtonState {
  if (i.busy) return { disabled: true, label: SIMMING_TRADE_LABEL, title: 'The league is simming: stop it on Team to trade.' };
  if (i.mine && i.canShop) return { disabled: false, label: 'Shop him', title: 'Who wants him, and what they’d give.' };
  if (i.mine) return { disabled: true, label: 'Trade for him', title: 'He is already yours.' };
  if (!i.hasTrade) return { disabled: true, label: 'Trade for him', title: 'Trades arrive with the trade screen.' };
  return { disabled: false, label: 'Trade for him', title: '' };
}

/** Writes the state onto a button (disabled, its label, its title). */
export function paintTradeButton(b: { disabled: boolean; textContent: string; title: string }, i: TradeButtonInput): void {
  const s = tradeButtonState(i);
  b.disabled = s.disabled;
  b.textContent = s.label;
  b.title = s.title;
}
