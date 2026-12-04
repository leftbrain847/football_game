import { describe, expect, it } from 'vitest';
import { originalSource } from '../../src/client/insight/original';
import { memoryBackend } from '../../src/client/franchise/store';
import { memoryChunks, openPlaysStore } from '../../src/client/plays/store';
import { branchOf } from '../../src/league/insight';
import { emptyDictionary, rollupOf } from '../../src/league/warehouse';
import { baseShape, synthSeason } from '../league/warehouse_fixtures';

const kv = (): Pick<Storage, 'getItem' | 'setItem'> => { const m = new Map<string, string>(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) }; };

describe('the original of a rewound file, from the plays store', () => {
  it('reads the parent\'s seasons along its lineage, not the new file\'s', async () => {
    const store = await openPlaysStore({ backend: memoryChunks(), storage: kv(), manager: null, gzip: false });
    const dict = emptyDictionary();
    const roll = (y: number, rows: number) => { const s = baseShape(rows); s.teams = 8; return rollupOf(synthSeason(y, dict, s), dict); };
    // The original played 2040–2046; the new file started from 2043 and has played 2043–2044 under its own key.
    for (let y = 2040; y <= 2046; y++) await store.put({ world: 'league-9', kind: 'rollup', season: y }, roll(y, 900));
    for (let y = 2043; y <= 2044; y++) await store.put({ world: 'league-9~2043', kind: 'rollup', season: y }, roll(y, 600));
    const b = branchOf({ world: 'league-9~2043', parent: { world: 'league-9', from: 2043 } })!;
    const src = (await originalSource(store, b.parent, b.from, { saves: memoryBackend() }))!;
    expect(src.seasons()).toEqual([2040, 2041, 2042, 2043, 2044, 2045, 2046]);
    expect(src.rollups().find((r) => r.season === 2044)!.total[0]).toBe(roll(2044, 900).total[0]);
    expect(src.label).toBe('The original');
    // No snapshots and no save: no standings, but the plays are there.
    expect(src.seasonLines()).toEqual([]);
    // A parent with nothing stored from the branch on: nothing to compare.
    expect(await originalSource(store, { world: 'league-404' }, 2043, { saves: memoryBackend() })).toBeNull();
  });
});
