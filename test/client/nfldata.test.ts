import { describe, expect, it } from 'vitest';
import { generateFranchise, type FranchiseState } from '../../src/franchise';
import { worldKey } from '../../src/league/store/chunks';
import { memoryChunks, openPlaysStore } from '../../src/client/plays/store';
import { recordSeason } from '../../src/client/plays/seasons';
import { simSeasons } from '../../src/client/league/sim';
import { buildNflData, seasonsWithRows } from '../../src/client/nfldata';
import type { PackedWarehouse } from '../../src/league/playlog';
import { DEFAULT_LEAGUE_SIM_CONFIG } from '../../src/league';
import { SMALL } from '../league/fixtures';

// Full-length games (SMALL's minute quarters leave too few snaps for the package's rankings to qualify anyone).
const TINY = { ...SMALL, game: DEFAULT_LEAGUE_SIM_CONFIG.game, calendar: { ...SMALL.calendar, regularSeasonWeeks: 4 }, schedule: { ...SMALL.schedule, gamesPerSeason: 3, byeWindow: { first: 2, last: 3 } }, playoffs: { ...SMALL.playoffs, perConference: 2 } };

// The path the hub's NFL Data tile takes: the League sim keeps a season's rows on the device, the area reads the
// newest one back and builds the package's model from it and the franchise as it is after that season.
describe('NFL Data in the game, from a simmed season in the plays store', () => {
  it('the newest kept season builds, and every view has something to show', { timeout: 120_000 }, async () => {
    const st = await openPlaysStore({ backend: memoryChunks(), storage: null, manager: null });
    const f0 = generateFranchise(21, { league: { conferences: 1, divisionsPerConference: 2, teamsPerDivision: 2 } });
    let f: FranchiseState = { ...f0, userTeamId: f0.league.teams[0]!.id };
    const r = simSeasons(f, 1, () => {}, async (x) => { f = x; }, { config: TINY, workers: 0, log: (s) => recordSeason(st, worldKey(f0), s).then(() => undefined) });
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
  });
});
