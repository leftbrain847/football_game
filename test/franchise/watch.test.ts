import { describe, expect, it } from 'vitest';
import { DEFAULT_DRAFT_CONFIG, isWatched, startFranchise, toggleWatch, watchlistOf, type FranchiseState } from '../../src/franchise';

const base = (): FranchiseState => startFranchise(7, 'pre_draft');

describe('watchlist', () => {
  it('toggles, keeps order, and reads an absent or broken list as empty', () => {
    const s0 = base(), [a, b] = Object.keys(s0.players);
    expect(watchlistOf(s0)).toEqual([]);
    const s1 = toggleWatch(toggleWatch(s0, a!), b!);
    expect(watchlistOf(s1)).toEqual([a, b]);
    expect(isWatched(s1, a!)).toBe(true);
    expect(watchlistOf(toggleWatch(s1, a!))).toEqual([b]);
    expect(watchlistOf({ ...s0, extra: { ...s0.extra, watch: 'junk' } })).toEqual([]);
    expect(watchlistOf({ ...s0, extra: { ...s0.extra, watch: [a, a, 'nobody', 3] } })).toEqual([a]);
  });

  it('refuses unknown players and a full list (same state back)', () => {
    const s0 = base(), ids = Object.keys(s0.players);
    expect(toggleWatch(s0, 'nobody')).toBe(s0);
    let s = s0;
    for (const id of ids.slice(0, DEFAULT_DRAFT_CONFIG.watchMax)) s = toggleWatch(s, id);
    expect(watchlistOf(s)).toHaveLength(DEFAULT_DRAFT_CONFIG.watchMax);
    expect(toggleWatch(s, ids[DEFAULT_DRAFT_CONFIG.watchMax]!)).toBe(s);
  });
});
