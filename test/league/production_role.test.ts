import { describe, expect, it } from 'vitest';
import { pinPlayer, type FranchiseState, type PlayerId, type TeamId } from '../../src/franchise';
import { DEFAULT_LEAGUE_SIM_CONFIG, applyWeek, coachingOf, mergeWarehouses, newSeason, newWorld, playJob, playerInfoOf, rebuildDepthCharts, weekJobs, withFilm, type LeagueWorld, type Warehouse } from '../../src/league';
import { contractOf } from '../../src/league/nfldata/adapter';
import { simPlays } from '../../src/league/nfldata/plays';
import { NFL_DATA_CONFIG } from '../../src/league/nfldata/config';
import { chartRoles, gameRole, gradeOf, gradeWords, mostPlayed, roleLabel, rosterRole, sideRole } from '../../src/league/production';
import { playerSeasonsOf, playerWeeksOf, packLines, unpackLines, type PlayerWeek } from '../../src/league/warehouse/lines';
import { buildModel, config as PKG, validateInputs } from '../../vendor/nfl_data/index.ts';
import { smallFranchise } from './fixtures';

/** The heaviest player listed at a position on a team's active roster (a big man J moves). */
const biggest = (f: FranchiseState, t: TeamId, pos: string): PlayerId =>
  f.rosters[t]!.active.filter((id) => f.players[id]!.position === pos).sort((a, b) => f.players[b]!.weightLb - f.players[a]!.weightLb || (a < b ? -1 : 1))[0]!;

const WEEKS = 3;

describe('role played: the pure rules', () => {
  it('the chart names the position on each side; the best-ranked slot wins', () => {
    const roles = chartRoles([{ RB: ['de1'], LE: ['x', 'de1'], MLB: ['rb1'], QB: ['qb'] }]);
    expect(roles.get('de1')).toEqual({ offense: 'RB', defense: 'DE', main: 'offense' });
    expect(roles.get('rb1')).toEqual({ defense: 'LB', main: 'defense' });
    expect(rosterRole('DE', roles.get('de1'))).toBe('RB');
    expect(rosterRole('RB', roles.get('rb1'))).toBe('LB');
    expect(rosterRole('QB', undefined)).toBe('QB');
  });

  it('off the chart: what he did, else his listed position on that side, else the default', () => {
    expect(sideRole('offense', 'DE', undefined, { pass: 0, carry: 2, catch: 0 })).toBe('RB');
    expect(sideRole('offense', 'WR', undefined, { pass: 0, carry: 0, catch: 0 })).toBe('WR');
    expect(sideRole('defense', 'RB', undefined)).toBe('LB');
  });

  it('a game role by snaps on each side; the season by snaps by role', () => {
    const g = gameRole('DE', { offense: 'RB', defense: 'DE' }, { off: 30, def: 12 });
    expect(g).toMatchObject({ offense: 'RB', defense: 'DE', main: 'RB', mainSide: 'offense' });
    expect(gameRole('DE', { offense: 'RB', defense: 'DE' }, { off: 10, def: 10 }).main).toBe('DE');
    expect(mostPlayed([{ role: 'RB', snaps: 30 }, { role: 'DE', snaps: 12 }, { role: 'DE', snaps: 20 }])).toBe('DE');
    expect(roleLabel('RB', 'DE')).toBe('RB (DE)');
    expect(roleLabel('RB', 'RB')).toBe('RB');
  });
});

describe('role played: a DE pinned at RB and an RB at linebacker, simmed with the play log', () => {
  // An 8-team league; one team plays its biggest DE at running back and its biggest RB at middle linebacker.
  // Seed 24 (23 until the run-precision retune, 2026-12-06: there the DE's snaps in the end rotation came to outnumber his snaps at back).
  const f0 = smallFranchise(24), t = f0.league.teams[0]!.id, de = biggest(f0, t, 'DE'), rb = biggest(f0, t, 'RB');
  const world0 = newWorld(f0, { adaptive: true });
  const pinned = rebuildDepthCharts(pinPlayer(pinPlayer(world0.franchise, t, de, 'RB', 0), t, rb, 'MLB', 0));
  const world: LeagueWorld = { ...world0, franchise: pinned };
  let s = newSeason(world.franchise, DEFAULT_LEAGUE_SIM_CONFIG);
  const logs: Warehouse[] = [], lineRows: PlayerWeek[] = [], info = playerInfoOf(world.franchise);
  for (let wk = 0; wk < WEEKS; wk++) {
    const ctx = withFilm({ franchise: world.franchise, game: DEFAULT_LEAGUE_SIM_CONFIG.game, coaching: coachingOf(world)!, log: true }, s);
    const results = weekJobs(world.franchise, s).map((j) => playJob(ctx, j));
    for (const r of results) {
      logs.push(r.log!);
      lineRows.push(...playerWeeksOf({ season: s.year, week: s.week + 1, home: r.home, away: r.away, box: r.box }, r.log!, info));
    }
    s = applyWeek(world.franchise, s, results);
  }
  const wh = mergeWarehouses(logs);
  const { inputs } = contractOf({ world, season: s.year, wh, live: s });
  const plays = simPlays(wh);

  it('the chart has them where they were put', () => {
    expect(pinned.depthCharts[t]!.slots.RB[0]).toBe(de);
    expect(pinned.depthCharts[t]!.slots.MLB[0]).toBe(rb);
    expect(info[de]!.chart?.offense).toBe('RB');
    expect(info[rb]!.chart?.defense).toBe('LB');
  });

  it('the DE\'s rushing line equals the engine\'s own carries and yards from the rows, counted once', () => {
    const runs = plays.filter((x) => x.carrier === de && (!x.pass || x.scramble));
    expect(runs.length).toBeGreaterThan(0);
    const carries = runs.length, yards = runs.reduce((a, x) => a + x.yards, 0);
    const skill = inputs.playerWeeks.filter((w) => w.p === de && w.kind === 'SKILL');
    const col = (title: string): number => PKG.GAME_LOG.columns.SKILL.findIndex((c) => c.title === title);
    expect(skill.reduce((a, w) => a + w.v[col('Carries')]!, 0)).toBe(carries);
    expect(skill.reduce((a, w) => a + w.v[col('Rushing yards')]!, 0)).toBeCloseTo(yards, 1);
    // No carries anywhere else (no DEF or QB log carries them).
    for (const w of inputs.playerWeeks.filter((x) => x.p === de && x.kind !== 'SKILL')) expect(w.kind).toBe('DEF');
    expect(skill.every((w) => w.pos === 'RB')).toBe(true);
    // The player lines agree with the same rows.
    const mine = lineRows.filter((w) => w.player_id === de);
    expect(mine.reduce((a, w) => a + w.carries, 0)).toBe(carries);
    expect(mine.every((w) => w.listed_position === 'DE')).toBe(true);
    const season = playerSeasonsOf(lineRows, info).find((x) => x.player_id === de)!;
    expect(season.position).toBe('RB');
    expect(season.listed_position).toBe('DE');
  });

  it('he shows as RB in the grader: roster, snaps, page, and the RB group', { timeout: 120_000 }, () => {
    expect(validateInputs(inputs)).toEqual([]);
    expect(inputs.roster.find((r) => r.gsis === de)!.depth).toBe('RB');
    expect(inputs.snaps.filter((x) => x.p === de && x.off > x.def).every((x) => x.pos === 'RB')).toBe(true);
    const out = buildModel(inputs, { sources: [{ id: 'sim', label: 'Play log', asOf: inputs.games[0]!.gameday, coverage: 'test', state: 'fresh', note: '' }], dataAsOf: inputs.games[0]!.gameday });
    const page = out.profiles.find((p) => p.id === de)!;
    expect(page.pos).toBe('RB');
    expect(page.kind).toBe('SKILL');
    const graded = out.players.find((p) => p.id === de);
    if (graded) expect(graded.group).toBe('RB');
    // The player page's production is read out of this same model: the role he played, his listed position alongside.
    const g = gradeOf(out, de, 'DE')!;
    expect(g.label).toBe('RB (DE)');
    expect(gradeWords(g)).toContain('RB (DE)');
    const carries = plays.filter((x) => x.carrier === de && (!x.pass || x.scramble)).length;
    expect(g.totals.find(([l]) => l === 'Car')?.[1]).toBe(carries);
    if (graded) expect(g.grade?.group).toBe('RB');
  });

  it('the inverse: an RB at linebacker logs his tackles as a linebacker, none lost', () => {
    const tackles = plays.filter((x) => x.tklBy === rb).length;
    expect(tackles).toBeGreaterThan(0);
    const def = inputs.playerWeeks.filter((w) => w.p === rb && w.kind === 'DEF');
    const col = PKG.GAME_LOG.columns.DEF.findIndex((c) => c.title === 'Tackles, solo and assisted');
    expect(def.reduce((a, w) => a + w.v[col]!, 0)).toBe(tackles);
    expect(def.every((w) => w.pos === 'LB')).toBe(true);
    expect(inputs.roster.find((r) => r.gsis === rb)!.depth).toBe('LB');
    expect(playerSeasonsOf(lineRows, info).find((x) => x.player_id === rb)!.position).toBe('LB');
  });

  it('every carry and catch in the rows lands in exactly one game log line', () => {
    const col = (title: string): number => PKG.GAME_LOG.columns.SKILL.findIndex((c) => c.title === title);
    const qcol = PKG.GAME_LOG.columns.QB.findIndex((c) => c.title === 'Carries');
    const logged = inputs.playerWeeks.reduce((a, w) => a + (w.kind === 'SKILL' ? w.v[col('Carries')]! : w.kind === 'QB' ? w.v[qcol]! : 0), 0);
    const games = new Set(inputs.games.filter((g) => g.homeScore !== null).map((g) => g.id));
    expect(games.size).toBeGreaterThan(0);
    expect(logged).toBe(plays.filter((x) => x.carrier && (!x.pass || x.scramble)).length);
    expect(inputs.playerWeeks.reduce((a, w) => a + (w.kind === 'SKILL' ? w.v[col('Receptions')]! : 0), 0)).toBe(plays.filter((x) => x.complete).length);
  });

  it('player lines keep the listed position through storage', () => {
    const back = unpackLines(packLines('weeks', lineRows));
    expect(back.rows).toEqual(lineRows);
    expect(NFL_DATA_CONFIG.roles).toBeDefined();
  });
});
