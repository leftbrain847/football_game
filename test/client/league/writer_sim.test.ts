import { describe, expect, it } from 'vitest';
import { simSeasons } from '../../../src/client/league/sim';
import { openPool } from '../../../src/client/league/pool';
import { bookOf, checkpointIn, readWriter, WRITER_KEY } from '../../../src/league';
import type { FranchiseState } from '../../../src/franchise';
import { mine, standIn, TINY } from '../sim_fixtures';

const ON = { ...TINY, writer: { enabled: true } };
const bookJson = (s: FranchiseState): string => JSON.stringify(s.extra?.[WRITER_KEY]);

async function run(state: FranchiseState, seasons: number, o: Parameters<typeof simSeasons>[4]): Promise<FranchiseState> {
  let out = state;
  const r = await simSeasons(state, seasons, () => {}, async (next) => { out = next; }, o).done;
  expect(r.error).toBeUndefined();
  return out;
}

describe('the writer in the league sim', () => {
  it('covers the person\'s team, the same book from workers as from this thread, and marks years simmed in one go', async () => {
    const here = await run(mine(), 2, { workers: 0, config: ON }), there = await run(mine(), 2, { workers: 2, pool: (n) => openPool(n, standIn([])), config: ON });
    const book = bookOf(here)!;
    expect(book.team).toBe(mine().userTeamId);
    expect(book.years.map((y) => [y.facts.year - mine().clock.year, !!y.short])).toEqual([[0, true], [1, true], [2, false]]);
    expect(bookJson(there)).toBe(bookJson(here));
    expect(readWriter(here)!.short).toHaveLength(2);
  }, 120_000);

  it('turned on in the middle of a season he starts with the next week, and no played game is played again', async () => {
    let saved: FranchiseState | null = null;
    const stop = simSeasons(mine(), 1, () => {}, async () => {}, { workers: 0, config: TINY, onWeek: async (s) => { if (checkpointIn(s)?.week === 2) { saved = s; stop.stop(); } } });
    await stop.done;
    const from = saved! as FranchiseState, weeks: number[] = [];
    expect(checkpointIn(from)!.season.writer).toBeUndefined();
    const end = await run(from, 1, { workers: 0, config: ON, onWeek: async (s) => { weeks.push(checkpointIn(s)!.week); } });
    expect(weeks).toEqual([3, 4]);
    expect(bookOf(end)!.years[0]!.short).toBeUndefined();
    const plain = await run(from, 1, { workers: 0, config: TINY });
    expect(end.extra?.['league']).toEqual(plain.extra?.['league']);
  }, 120_000);
});
