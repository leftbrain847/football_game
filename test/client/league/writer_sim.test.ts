import { describe, expect, it, vi } from 'vitest';
import { simSeasons } from '../../../src/client/league/sim';
import { openPool } from '../../../src/client/league/pool';
import { bookOf, checkpointIn, pendingJobs, playJob, readWriter, startYear, WRITER_KEY, yearWorld } from '../../../src/league';
import { gameKey, withPlayed, type PlayedGame } from '../../../src/league/myseason';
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
    const OFF = { ...TINY, writer: { enabled: false } };
    const stop = simSeasons(mine(), 1, () => {}, async () => {}, { workers: 0, config: OFF, onWeek: async (s) => { if (checkpointIn(s)?.week === 2) { saved = s; stop.stop(); } } });
    await stop.done;
    const from = saved! as FranchiseState, weeks: number[] = [];
    expect(checkpointIn(from)!.season.writer).toBeUndefined();
    const end = await run(from, 1, { workers: 0, config: ON, onWeek: async (s) => { weeks.push(checkpointIn(s)!.week); } });
    expect(weeks).toEqual([3, 4]);
    expect(bookOf(end)!.years[0]!.short).toBeUndefined();
    const plain = await run(from, 1, { workers: 0, config: OFF });
    expect(bookOf(plain)).toBeNull();
    expect(end.extra?.['league']).toEqual(plain.extra?.['league']);
  }, 120_000);

  it('a book with a broken year in it never stops the league, one season at a time or two at once', async () => {
    const f = await run(mine(), 1, { workers: 0, config: ON }), book = bookOf(f)!, broken = { ...f, extra: { ...f.extra, [WRITER_KEY]: { ...book, years: [{}, ...book.years.slice(1)] } } } as FranchiseState;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    let seasons = 0;
    const done = await simSeasons(broken, 2, () => {}, async () => { seasons++; }, { workers: 0, config: ON }).done;
    warn.mockRestore();
    expect(done).toMatchObject({ seasons: 2 });
    expect(seasons).toBe(2);
  }, 120_000);

  it('a game the person played himself is told like any other: its score, and what his men did in it', async () => {
    const state = mine(), team = state.userTeamId!, j = startYear(yearWorld(state), TINY), job = pendingJobs(j).find((x) => x.home === team || x.away === team)!;
    const r = playJob(j.context, job), home = job.home === team, man = state.depthCharts[team]!.slots.RB[0]!;
    const g: PlayedGame = { key: gameKey(job), year: job.season!, week: job.week!, home: job.home, away: job.away, score: home ? [41, 3] : [3, 41], box: { ...r.box, lines: { ...r.box.lines, [man]: { ra: 20, ry: 211 } } }, snaps: { ...r.snaps, [man]: 40 }, plays: r.plays };
    const facts = readWriter(await run(withPlayed(state, g), 1, { workers: 0, config: ON }))!.facts.filter((f) => f.when.week === job.week);
    expect(facts.find((f) => f.kind === 'game')!.data).toMatchObject({ us: 41, them: 3, won: true });
    expect(facts.find((f) => f.kind === 'big_game' && f.players[0] === man)!.data).toMatchObject({ st: 'ry', n: 211 });
  }, 120_000);
});
