import { describe, expect, it } from 'vitest';
import { generateFranchise, type FranchiseState } from '../../src/franchise';
import { worldKey } from '../../src/league/store/chunks';
import { memoryChunks, openPlaysStore } from '../../src/client/plays/store';
import { playsSink } from '../../src/client/plays/seasons';
import { simSeasons } from '../../src/client/league/sim';
import { buildNflData, seasonInProgress, seasonsWithRows } from '../../src/client/nfldata';
import { playerGrade } from '../../src/client/nfldata/grade';
import { gradeOf } from '../../src/league/production/grade';
import type { PackedWarehouse } from '../../src/league/playlog';
import { DEFAULT_LEAGUE_SIM_CONFIG } from '../../src/league';
import { SMALL } from '../league/fixtures';
import { quickLearn } from '../league/quick_learn';

// Full-length games (SMALL's minute quarters leave too few snaps for the package's rankings to qualify anyone).
const TINY = quickLearn({ ...SMALL, game: DEFAULT_LEAGUE_SIM_CONFIG.game, calendar: { ...SMALL.calendar, regularSeasonWeeks: 4 }, schedule: { ...SMALL.schedule, gamesPerSeason: 3, byeWindow: { first: 2, last: 3 } }, playoffs: { ...SMALL.playoffs, perConference: 2 } });

// The path the hub's NFL Data tile takes: the League sim keeps a season's rows on the device, the area reads the
// newest one back and builds the package's model from it and the franchise as it is after that season.
describe('NFL Data in the game, from a simmed season in the plays store', () => {
  it('the newest kept season builds, and every view has something to show', { timeout: 120_000 }, async () => {
    const st = await openPlaysStore({ backend: memoryChunks(), storage: null, manager: null });
    const f0 = generateFranchise(21, { league: { conferences: 1, divisionsPerConference: 2, teamsPerDivision: 2 } });
    let f: FranchiseState = { ...f0, userTeamId: f0.league.teams[0]!.id };
    const r = simSeasons(f, 1, () => {}, async (x) => { f = x; }, { config: TINY, workers: 0, sink: playsSink(st, worldKey(f0)) });
    await r.done;

    const seasons = await seasonsWithRows(st, f);
    expect(seasons.length).toBe(1);
    const rows = await st.get<PackedWarehouse>({ world: worldKey(f), kind: 'rows', season: seasons[0]! });
    const reply = await buildNflData({ franchise: f, season: seasons[0]!, rows: rows! }, true);
    if (!reply.ok) throw new Error(reply.error);
    const out = reply.out;
    expect(out.teams.length).toBe(4);
    expect(out.teams.every((t) => t.wins + t.losses + t.ties === 3)).toBe(true);
    const groups = new Set(out.players.map((p) => p.group));
    for (const g of ['QB', 'RB', 'WR', 'CB']) expect(groups.has(g as never), g).toBe(true);
    expect(out.value.players.length).toBeGreaterThan(0);
    expect(out.moves.length).toBeGreaterThan(0);

    // A player's page reads his production out of the same model: the grader's grade and log, never another count.
    const graded = out.players.find((p) => p.group === 'RB')!;
    const g = await playerGrade(f, graded.id, st, true);
    expect(g).toEqual(gradeOf(out, graded.id, f.players[graded.id]!.position));
    expect(g!.grade!.production).toBe(graded.scores.production);
  });

  it('a season in progress builds through the weeks played, before it has finished rows', { timeout: 120_000 }, async () => {
    const st = await openPlaysStore({ backend: memoryChunks(), storage: null, manager: null });
    const f0 = generateFranchise(21, { league: { conferences: 1, divisionsPerConference: 2, teamsPerDivision: 2 } });
    let f: FranchiseState = { ...f0, userTeamId: f0.league.teams[0]!.id };
    const year = f.clock.year;
    const r = simSeasons(f, 1, () => {}, async (x) => { f = x; }, { config: TINY, workers: 0, sink: playsSink(st, worldKey(f0)), onWeek: async (x) => { f = x; }, stop: { year, team: f.userTeamId!, week: 3 } });
    expect((await r.done).paused).toBeTruthy();

    expect(await seasonsWithRows(st, f)).toEqual([]);
    const cur = await seasonInProgress(st, f);
    expect(cur?.season).toBe(year);
    const reply = await buildNflData({ franchise: f, season: cur!.season, rows: cur!.rows, live: cur!.live }, true);
    if (!reply.ok) throw new Error(reply.error);
    expect(reply.out.throughWeek).toBe(2);
    // Every game of weeks 1-2 counted once per side, none of week 3 or later.
    const games = cur!.live.schedule.games.filter((g) => g.week <= 2).length;
    expect(games).toBeGreaterThan(0);
    expect(reply.out.teams.reduce((n, t) => n + t.wins + t.losses + t.ties, 0)).toBe(2 * games);
    expect(reply.out.thisWeek?.week).toBe(3);
  });
});
