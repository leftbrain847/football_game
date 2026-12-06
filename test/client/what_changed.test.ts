import { describe, expect, it } from 'vitest';
import { dismissSpan, noteSimmed, spanOf, WHAT_CHANGED_UI } from '../../src/client/league/what_changed';

const mem = (): Pick<Storage, 'getItem' | 'setItem'> => { const m = new Map<string, string>(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, v); } }; };

describe('what changed: the span on show and the card', () => {
  it('each simmed season joins the span until it is dismissed; leagues are kept apart', () => {
    const s = mem();
    expect(spanOf('a', s)).toBeNull();
    noteSimmed('a', 2031, s); noteSimmed('a', 2032, s); noteSimmed('b', 2040, s);
    expect(spanOf('a', s)).toEqual({ from: 2031, to: 2032 });
    expect(spanOf('b', s)).toEqual({ from: 2040, to: 2040 });
    dismissSpan('a', s);
    expect(spanOf('a', s)).toBeNull();
    noteSimmed('a', 2033, s);
    expect(spanOf('a', s)).toEqual({ from: 2033, to: 2033 });
    for (let i = 0; i < WHAT_CHANGED_UI.maxLeagues + 3; i++) noteSimmed(`x${i}`, 2030, s);
    expect(spanOf('b', s)).toBeNull();
  });

  it('a bad stored value reads as none', () => {
    const s = mem();
    s.setItem(WHAT_CHANGED_UI.key, '{nope');
    expect(spanOf('a', s)).toBeNull();
  });
});
