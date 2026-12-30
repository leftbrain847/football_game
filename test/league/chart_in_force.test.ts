/**
 * Your depth chart edits count all season (docs/decisions/depth_chart_editing.md). Once your staff has changed your
 * chart in season, the season carries its own copy and the games play it; an edit starts from that copy and takes its
 * place, and a man who has left the team never plays from it.
 */
import { describe, expect, it } from 'vitest';
import { reorderSlot, teamChart, toggleLock, type FranchiseState, type PlayerId } from '../../src/franchise';
import { lineupOf } from '../../src/franchise/bridge';
import { newSeason, type LeagueSeason } from '../../src/league';
import { carryYear, CHECKPOINT_KEY, checkpointIn, withCheckpoint, type YearCheckpoint } from '../../src/league/store/rewind';
import { seasonChartOf, withChartInForce } from '../../src/league/store/charts';
import { withCharts } from '../../src/league/usage/inseason';
import { SMALL, smallFranchise } from './fixtures';

const f0 = smallFranchise(31), me = f0.league.teams[0]!.id, other = f0.league.teams[1]!.id;
const own = f0.depthCharts[me]!, [a, b] = own.slots.RB as [PlayerId, PlayerId];
/** Week 5: the staff made the backup the starter at RB (and another team changed its own chart). */
const season: LeagueSeason = {
  ...newSeason(f0, SMALL), week: 5,
  charts: { [me]: { ...own, slots: { ...own.slots, RB: [b, a, ...own.slots.RB.slice(2)] } }, [other]: f0.depthCharts[other]! },
};
const at = (s: FranchiseState, x: Partial<LeagueSeason> = {}): FranchiseState =>
  withCheckpoint(s, { kind: 'year-checkpoint', v: 1, year: s.clock.year, week: 5, season: { ...season, ...x }, check: 1, from: 7 } as YearCheckpoint);
/** Who a game this week starts at RB: the season's charts over the file's, as every league game is played. */
const plays = (s: FranchiseState): PlayerId | undefined => lineupOf(withCharts(s, checkpointIn(s)!.season.charts), me, undefined, 'off_base').slots.RB[0]?.id;

describe('an edit after your staff changed your chart', () => {
  it('starts from the chart the team plays now, and is what the team plays next', () => {
    const s = at(f0);
    expect(plays(s)).toBe(b);
    const open = withChartInForce(s, me);
    expect(teamChart(open, me).packages.off_base.RB![0]).toBe(b);
    expect(plays(open)).toBe(b); // looking changes nothing
    expect(plays(carryYear(reorderSlot(open, me, 'off_base', 'RB', a, 0)))).toBe(a);
    // Edited without it, the season's chart played on over the edit: the bug.
    expect(plays(reorderSlot(s, me, 'off_base', 'RB', a, 0))).toBe(b);
  });

  it('keeps the other teams\' season charts and your locked spots, and the year can\'t be played again from its start', () => {
    const out = withChartInForce(toggleLock(at(f0), me, 'off_base', 'X'), me), cp = checkpointIn(out)!;
    expect(Object.keys(cp.season.charts!)).toEqual([other]);
    expect(teamChart(out, me).locks.off_base).toEqual(['X']);
    expect(cp.from).toBeUndefined();
  });

  it('is the franchise untouched when the staff changed nothing, with no year in progress, or once the season is over', () => {
    for (const s of [f0, at(f0, { charts: {} }), at(f0, { champion: me })]) expect(withChartInForce(s, me)).toBe(s);
    expect(seasonChartOf(at(f0), me)).not.toBeNull();
    expect(CHECKPOINT_KEY in (f0.extra ?? {})).toBe(false);
  });
});

it('a man who left the team no longer plays from its season chart', () => {
  const r = f0.rosters[me]!, gone: FranchiseState = { ...f0, rosters: { ...f0.rosters, [me]: { ...r, active: r.active.filter((id) => id !== b) } } };
  expect(plays(at(gone))).toBe(a);
  // Nobody gone: the charts are handed on as they are.
  expect(withCharts(f0, season.charts).depthCharts[me]).toBe(season.charts![me]);
});
