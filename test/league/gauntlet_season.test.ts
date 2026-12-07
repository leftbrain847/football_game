import { describe, expect, it } from 'vitest';
import { DEFAULT_GAUNTLET, PICK_ORDER, attemptSeed, dailyGauntlet, GAUNTLET_SPECS, type Gauntlet } from '../../src/league/gauntlet';
import { seasonStageGame, simSeasonStage, standingLine } from '../../src/league/gauntlet/season';

const g = dailyGauntlet('2026-12-07', GAUNTLET_SPECS.season);
const firstPicks = (x: Gauntlet): string[] => {
  const used = new Set<string>();
  return PICK_ORDER.map((pos) => { const p = x.pool.find((y) => y.pos === pos && !used.has(y.id))!; used.add(p.id); return p.id; });
};

describe('a season stage of the gauntlet', () => {
  it('builds the stage league with your five starting on an average team, and sims a season to a standing', () => {
    const picks = firstPicks(g), stage = g.stages[0]!;
    const sg = seasonStageGame(g, stage, picks, [], attemptSeed(g, 0, 1));
    const chart = sg.state.depthCharts[sg.team]!;
    const qb = sg.state.players[chart.slots.QB[0]!]!, mine = g.pool.find((p) => p.id === picks[0])!;
    expect([qb.lastName, qb.weightLb, qb.ratings.throwPower]).toEqual([mine.lastName, mine.weightLb, mine.ratings.throwPower]);
    expect(sg.state.league.teams).toHaveLength(8);
    const t0 = performance.now();
    const a = simSeasonStage(sg);
    const ms = performance.now() - t0;
    if (process.env['PRINT']) process.stderr.write(`season stage: ${Math.round(ms)} ms, ${standingLine(a.standing)}\n`);
    expect(a.standing.w + a.standing.l + a.standing.t).toBe(DEFAULT_GAUNTLET.season.games);
    expect(a.standing.rank).toBeGreaterThanOrEqual(1);
    expect(standingLine(a.standing)).toMatch(/of 8: (in|out of) the playoffs$/);
    // Same try, same season; the same league on another try, a different season.
    const b = simSeasonStage(seasonStageGame(g, stage, picks, [], attemptSeed(g, 0, 1)));
    expect(b.standing).toEqual(a.standing);
    const other = seasonStageGame(g, stage, picks, [], attemptSeed(g, 0, 2));
    expect(other.state.league).toEqual(sg.state.league);
  }, 120_000);
});
