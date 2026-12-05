import { describe, expect, it } from 'vitest';
import type { FranchiseState } from '../../src/franchise';
import type { SimRequest } from '../../src/league';
import { openPool, poolSize } from '../../src/client/league/pool';
import { simSeasons, type SimOptions } from '../../src/client/league/sim';
import { mine, standIn, TINY } from './sim_fixtures';

const run = async (o: SimOptions, seasons = 1): Promise<{ saved: FranchiseState[]; result: Awaited<ReturnType<typeof simSeasons>['done']> }> => {
  const saved: FranchiseState[] = [];
  const r = simSeasons(mine(), seasons, () => {}, async (f) => { saved.push(f); }, { config: TINY, ...o });
  return { saved, result: await r.done };
};

describe('league sim workers', () => {
  it('pool size: cores less one for the page, 1 to 4', () => {
    expect([poolSize(1), poolSize(2), poolSize(4), poolSize(16), poolSize(undefined)]).toEqual([1, 1, 3, 4, 1]);
  });

  it('a season in a pool of workers saves the same franchise as the main thread, bit for bit', async () => {
    const log: SimRequest['type'][] = [];
    const main = await run({ workers: 0 });
    const pooled = await run({ workers: 3, pool: (n) => openPool(n, standIn(log)) });
    expect(pooled.result).toEqual({ seasons: 1, stopped: false });
    expect(JSON.stringify(pooled.saved)).toBe(JSON.stringify(main.saved));
    // Every worker gets each context: one per week of film in an adaptive league, one a year otherwise.
    const contexts = log.filter((t) => t === 'context').length;
    expect(contexts % 3).toBe(0);
    expect(contexts).toBeGreaterThanOrEqual(3);
    expect(log).toContain('offseason');
  }, 300_000);

  it('a worker that fails mid-season: the year goes on on the main thread, same result', async () => {
    const main = await run({ workers: 0 });
    const broken = await run({ workers: 2, pool: (n) => openPool(n, standIn([], 5)) });
    expect(broken.result).toEqual({ seasons: 1, stopped: false });
    expect(JSON.stringify(broken.saved)).toBe(JSON.stringify(main.saved));
  }, 300_000);

  it('no workers at all (openPool gives null): the main thread plays it', async () => {
    const r = await run({ workers: 2, pool: () => null });
    expect(r.result).toEqual({ seasons: 1, stopped: false });
  }, 300_000);

  it('stop: the workers are dropped at once and nothing of the season in progress is kept', async () => {
    const saved: FranchiseState[] = [];
    const r = simSeasons(mine(), 2, () => {}, async (f) => { saved.push(f); }, { config: TINY, workers: 2, pool: (n) => openPool(n, standIn([])) });
    r.stop();
    expect(await r.done).toEqual({ seasons: 0, stopped: true });
    expect(saved).toEqual([]);
  });
});
