import { describe, expect, it } from 'vitest';
import { DEFAULT_LEAGUE_SIM_CONFIG, applyWeek, coachingOf, mergeWarehouses, newSeason, newWorld, offseason, playJob, weekJobs, withFilm, type LeagueSeason, type LeagueWorld, type Warehouse } from '../../src/league';
import { contractOf } from '../../src/league/nfldata/adapter';
import { FIELDS, buildModel, validateInputs, type ModelInputs } from '../../vendor/nfl_data/index.ts';
import { smallFranchise } from './fixtures';

// A small league (8 teams) through one offseason (so the ledger has moves) and WEEKS logged weeks of its next season.
const WEEKS = 4;
function league(): { world: LeagueWorld; live: LeagueSeason; wh: Warehouse } {
  const w0 = newWorld(smallFranchise(7), { adaptive: true });
  const world = offseason(w0, newSeason(w0.franchise, DEFAULT_LEAGUE_SIM_CONFIG)).world;
  let s = newSeason(world.franchise, DEFAULT_LEAGUE_SIM_CONFIG);
  const logs: Warehouse[] = [];
  for (let wk = 0; wk < WEEKS; wk++) {
    const ctx = withFilm({ franchise: world.franchise, game: DEFAULT_LEAGUE_SIM_CONFIG.game, coaching: coachingOf(world)!, log: true }, s);
    const results = weekJobs(world.franchise, s).map((j) => playJob(ctx, j));
    logs.push(...results.map((r) => r.log!));
    s = applyWeek(world.franchise, s, results);
  }
  return { world, live: s, wh: mergeWarehouses(logs) };
}

describe('NFL Data adapter: the game league as the package contract', () => {
  const { world, live, wh } = league();
  const { inputs, models, week } = contractOf({ world, season: live.year, wh, live });

  it('the contract validates, field by field', () => {
    expect(validateInputs(inputs)).toEqual([]);
    expect(validateInputs(JSON.parse(JSON.stringify(inputs)))).toEqual([]);
  });

  it('every contract table is filled (drops and practice reports are the only things the sim has none of)', () => {
    const filled = (t: keyof ModelInputs): number => { const v = inputs[t]; return Array.isArray(v) ? v.length : v && typeof v === 'object' ? Object.keys(v).length : 0; };
    for (const t of [...Object.keys(FIELDS), 'plays', 'participation'] as (keyof ModelInputs)[]) {
      if (t === 'trades') continue; // AI trades happen when they happen
      expect(filled(t), t).toBeGreaterThan(0);
    }
    expect(inputs.games.filter((g) => g.homeScore !== null).length).toBe(WEEKS * 4);
    expect(week).toBe(WEEKS + 1);
    expect(models.throws).toBeGreaterThan(200);
  });

  it('box lines agree with the play log: completions are targets caught, sacks are pressures', () => {
    for (const g of inputs.playerGames) {
      if (g.tgt !== undefined) expect(g.tgt).toBeGreaterThanOrEqual(0);
      if (g.sk) expect(g.db ?? 0).toBeGreaterThanOrEqual(g.sk);
    }
    for (const p of inputs.pfrPass) expect(p.pressured).toBeGreaterThanOrEqual(p.sacked);
    // A season's targets equal its throws (every throw has a target).
    const tgts = inputs.playerGames.reduce((a, g) => a + (g.tgt ?? 0), 0);
    expect(tgts).toBe(inputs.ngsReceiving.reduce((a, r) => a + r.tgt, 0));
  });

  it('the package model builds and fills every view: rankings at every group (RB and CB too), value, moves, depth', { timeout: 120_000 }, () => {
    const out = buildModel(inputs, { sources: [{ id: 'sim', label: 'Play log', asOf: inputs.games[0]!.gameday, coverage: `through week ${WEEKS}`, state: 'fresh', note: '' }], dataAsOf: inputs.games[0]!.gameday });
    expect(out.teams.length).toBe(8);
    const groups = new Set(out.players.map((p) => p.group));
    for (const g of ['QB', 'RB', 'WR', 'TE', 'EDGE', 'IDL', 'LB', 'CB', 'S']) expect(groups.has(g as never), g).toBe(true);
    expect(out.value.players.length).toBeGreaterThan(0);
    expect(out.moves.length).toBeGreaterThan(0);
    expect(out.depthCharts?.length).toBe(8);
    expect(out.thisWeek).toBeDefined();
    // 2.1.0: this week's pass rushers carry projected sacks, the skill players a projected stat line.
    const mp = out.thisWeek!.matchupPlayers ?? [];
    const sacks = mp.filter((p) => p.sacks);
    expect(sacks.length).toBeGreaterThan(0);
    for (const p of sacks) { expect(['EDGE', 'IDL']).toContain(p.group); expect(p.sacks!.proj).toBeGreaterThanOrEqual(0); expect(p.sacks!.qb).not.toBeNull(); }
    const lines = mp.filter((p) => ['QB', 'RB', 'WR', 'TE'].includes(p.group));
    expect(lines.length).toBeGreaterThan(0);
    for (const p of lines) expect(p.line?.stats.length, p.group).toBeGreaterThan(0);
  });

  it('is deterministic', () => {
    expect(JSON.stringify(contractOf({ world, season: live.year, wh, live }).inputs)).toBe(JSON.stringify(inputs));
  });
});
