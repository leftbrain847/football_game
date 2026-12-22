/** A deep link opens Film on the tab and page it names; outside a franchise there are only reels. */
import { describe, expect, it } from 'vitest';
import { openingOf } from '../../src/client/film/opening';

describe('where Film opens', () => {
  it('by default Best inside a franchise, Reels outside', () => {
    expect(openingOf({ franchise: true })).toEqual({ tab: 'best' });
    expect(openingOf({ franchise: true, tab: 'search' })).toEqual({ tab: 'search' });
    expect(openingOf({ franchise: false, tab: 'search' })).toEqual({ tab: 'reels' });
  });
  it('a deep link opens its page', () => {
    const at = { k: 'film' as const, filter: { from: 2031 } };
    expect(openingOf({ franchise: true, at })).toEqual({ tab: 'search', page: at });
    expect(openingOf({ franchise: true, at: { k: 'explore' } })).toEqual({ tab: 'search', page: { k: 'explore' } });
    expect(openingOf({ franchise: true, at: { k: 'reel', id: 2 }, world: 'w1' })).toEqual({ tab: 'reels', reel: { shelf: 'w1', id: 2 } });
    expect(openingOf({ franchise: false, at: { k: 'reel', id: 1, shelf: 'device' } })).toEqual({ tab: 'reels', reel: { shelf: 'device', id: 1 } });
    expect(openingOf({ franchise: false, at })).toEqual({ tab: 'reels' });
  });
});
