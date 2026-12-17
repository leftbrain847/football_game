/**
 * "Trade for him" on an explorer card (A5): while the league sims, the button is disabled and greyed with the reason
 * as its label, and it comes back when the sim stops. The card paints the button through `paintTradeButton`; the
 * stand-in button here is a plain object (no DOM library in the tests).
 */
import { describe, expect, it } from 'vitest';
import { paintTradeButton, SIMMING_TRADE_LABEL, tradeButtonState } from '../../src/client/explore/trade_button';

const button = (): { disabled: boolean; textContent: string; title: string } => ({ disabled: false, textContent: 'Trade for him', title: '' });

describe('Trade for him while the sim runs', () => {
  it('is disabled and labelled with the reason while busy', () => {
    const b = button();
    paintTradeButton(b, { hasTrade: true, mine: false, busy: true });
    expect(b.disabled).toBe(true);
    expect(b.textContent).toBe('Simming: stop it to trade');
    expect(b.textContent).toBe(SIMMING_TRADE_LABEL);
    expect(b.title).toContain('stop');
  });

  it('is enabled again once the sim stops (the same button, repainted)', () => {
    const b = button();
    paintTradeButton(b, { hasTrade: true, mine: false, busy: true });
    paintTradeButton(b, { hasTrade: true, mine: false, busy: false });
    expect(b.disabled).toBe(false);
    expect(b.textContent).toBe('Trade for him');
    expect(b.title).toBe('');
  });

  it('keeps the older reasons when not simming: his own player, no trade screen', () => {
    expect(tradeButtonState({ hasTrade: true, mine: true, busy: false })).toEqual({ disabled: true, label: 'Trade for him', title: 'He is already yours.' });
    expect(tradeButtonState({ hasTrade: false, mine: false, busy: false })).toEqual({ disabled: true, label: 'Trade for him', title: 'Trades arrive with the trade screen.' });
  });

  it('busy wins over the other reasons: the label names the sim', () => {
    expect(tradeButtonState({ hasTrade: false, mine: true, busy: true }).label).toBe(SIMMING_TRADE_LABEL);
  });
});
