/** Make again, on a league on the new learning, after an update moved which of its parts are on: the same games, not today's. */
import { describe, expect, it } from 'vitest';
import { worldKey } from '../../src/league/store/chunks';
import { DEFAULT_LEARNING } from '../../src/league/learning/config';
import { withSandbox } from '../../src/league/sandbox';
import type { FranchiseState } from '../../src/franchise';
import { memoryChunks, openPlaysStore } from '../../src/client/plays/store';
import { playsSink } from '../../src/client/plays/seasons';
import { remakeSeason, snapshotAt } from '../../src/client/plays/rewind';
import { simSeasons } from '../../src/client/league/sim';
import { mine, TINY } from './sim_fixtures';

const kv = (): Pick<Storage, 'getItem' | 'setItem'> => { const m = new Map<string, string>(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) }; };

describe('Make again on the new learning', () => {
  it('a season from before the update is made again exactly, and one reached through it too', async () => {
    const f = withSandbox(mine(), { learning: { system: 'new' } }), world = worldKey(f), st = await openPlaysStore({ backend: memoryChunks(), storage: kv(), manager: null });
    const was = { film: DEFAULT_LEARNING.film, weigh: DEFAULT_LEARNING.weigh }, y1 = f.clock.year, y2 = y1 + 1;
    let end: FranchiseState = f;
    try {
      DEFAULT_LEARNING.film = { enabled: !was.film.enabled }; DEFAULT_LEARNING.weigh = { enabled: !was.weigh.enabled };
      await simSeasons(f, 2, () => {}, async (x) => { end = x; }, { config: TINY, workers: 0, sink: playsSink(st, world) }).done;
    } finally { Object.assign(DEFAULT_LEARNING, was); }
    // The second season's start thinned away: it is reached by playing on from the first's.
    await st.delete({ world, kind: 'snapshot', season: y2 });
    const rows = async (season: number): Promise<string> => JSON.stringify(await st.get({ world, kind: 'rows', season })), before = [await rows(y1), await rows(y2)];
    for (const season of [y1, y2]) await st.delete({ world, kind: 'rows', season });
    await remakeSeason(st, end, y2, { sim: { workers: 0 } });
    expect([await rows(y1), await rows(y2)]).toEqual(before);
    const reached = await snapshotAt(st, end, y2, { sim: { workers: 0 } });
    expect(reached.learning).toMatchObject({ system: 'new', film: { enabled: !was.film.enabled }, weigh: { enabled: !was.weigh.enabled } });
    expect((reached.world.franchise.extra!['sandbox'] as { learning: unknown }).learning).toEqual({ system: 'new' });
  }, 900_000);
});
