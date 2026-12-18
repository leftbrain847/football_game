// J (2026-12-12): the watch screen froze at a change of possession: only the first play's 22 were warmed, so the other
// units' bodies sewed their gear all at once at their first snap. `rosterWarmList` is every body either team can bring
// on, next unit first, warmed in idle slices from game start.
import { describe, expect, it } from 'vitest';
import { CHART_SLOTS, emptyLineup, matchLineups, type ChartSlot, type LineupPlayer, type TeamLineup } from '../../src/franchise';
import { DEFAULT_ROSTER_WARM, rosterWarmList, type RosterWarmConfig } from '../../src/game';
import { smallFranchise } from '../league/fixtures';

const man = (id: string, heightIn: number, weightLb: number, position: LineupPlayer['position'] = 'WR', jersey = 1): LineupPlayer =>
  ({ id, firstName: id, lastName: id, jersey, position, ratings: {} as LineupPlayer['ratings'], overall: 50, body: { heightIn, weightLb } });

/** A lineup with `slots` filled as given and `pool` = everyone listed plus `extra`. */
function lineup(team: string, slots: Partial<Record<ChartSlot, LineupPlayer[]>>, extra: LineupPlayer[] = []): TeamLineup {
  const l = emptyLineup(team);
  for (const [s, ms] of Object.entries(slots)) l.slots[s as ChartSlot] = ms!;
  l.pool = [...new Set([...Object.values(slots).flat(), ...extra])] as LineupPlayer[];
  return l;
}

const ids = (list: { team: number; id: string }[]) => list.map((w) => `${w.team}:${w.id}`);

describe('rosterWarmList: every body either team can bring on', () => {
  // Team 0 on offense at the first play.
  const a = lineup('A', { QB: [man('aQB', 75, 220, 'QB'), man('aQB2', 74, 215, 'QB')], LE: [man('aLE', 76, 270, 'DE')], K: [man('aK', 72, 200, 'K')] }, [man('aSpare', 70, 190, 'CB')]);
  const b = lineup('B', { QB: [man('bQB', 76, 230, 'QB')], LE: [man('bLE', 77, 280, 'DE'), man('bLE2', 75, 265, 'DE')], P: [man('bP', 73, 205, 'P')] });

  it('the next unit first (their offense, our defense), then the unit on the field, then special teams, row by row, then the pool', () => {
    expect(ids(rosterWarmList([a, b], 0))).toEqual([
      // starters: next (team 1's offense, team 0's defense), now (team 0's offense, team 1's defense), special
      '1:bQB', '0:aLE', '0:aQB', '1:bLE', '0:aK', '1:bP',
      // second row, the same order
      '0:aQB2', '1:bLE2',
      // the rest of the pools, the offense's team first
      '0:aSpare',
    ]);
  });

  it('marks the next unit\'s starters as must-have (never cut by the card\'s roster budget), and nobody else', () => {
    const list = rosterWarmList([a, b], 0);
    expect(list.filter((w) => w.must).map((w) => `${w.team}:${w.id}`)).toEqual(['1:bQB', '0:aLE']);
  });

  it('turns with the ball: team 1 on offense puts team 0 offense first', () => {
    expect(ids(rosterWarmList([a, b], 1)).slice(0, 4)).toEqual(['0:aQB', '1:bLE', '1:bQB', '0:aLE']);
  });

  it('one entry per distinct body and team; a man without a body is left out; a team with no roster adds nothing', () => {
    const twin = man('twin', 75, 220, 'QB');
    const noBody = { ...man('ghost', 70, 180), body: undefined };
    const l = lineup('A', { QB: [man('q', 75, 220, 'QB'), twin], RB: [noBody], X: [man('x', 75, 220, 'WR')] });
    const list = rosterWarmList([l, null], 0);
    // `twin` shares q's build and position: one gear; `x` has the same size but a WR's build.
    expect(ids(list)).toEqual(['0:q', '0:x']);
    expect(list[0]!.body).toEqual({ heightIn: 75, weightLb: 220, position: 'QB' });
    // The same body on the other team is that team's (its own uniform).
    const both = rosterWarmList([l, lineup('B', { QB: [man('q2', 75, 220, 'QB')] })], 0);
    expect(ids(both)).toContain('1:q2');
    expect(rosterWarmList([null, null], 0)).toEqual([]);
  });

  it('package lineups are walked after the base, and depth and pool follow the config', () => {
    const l = lineup('A', { QB: [man('q', 75, 220, 'QB')] });
    const goal = lineup('A', { RB2: [man('fb', 72, 250, 'RB')], QB: [man('q', 75, 220, 'QB')] });
    l.packages = { off_goal: goal };
    l.pool.push(man('late', 69, 180, 'CB'));
    expect(ids(rosterWarmList([l, null], 0))).toEqual(['0:q', '0:fb', '0:late']);
    const cfg: RosterWarmConfig = { ...DEFAULT_ROSTER_WARM, depths: 1, pool: false };
    const deep = lineup('A', { QB: [man('q', 75, 220, 'QB'), man('q2', 73, 210, 'QB')] });
    expect(ids(rosterWarmList([deep, null], 0, cfg))).toEqual(['0:q']);
    expect(ids(rosterWarmList([deep, null], 0, { ...cfg, units: ['now'] }))).toEqual(['0:q']);
    expect(ids(rosterWarmList([deep, null], 0, { ...cfg, units: ['next'] }))).toEqual([]);
  });

  it('a generated matchup: every pooled body of both teams is listed once, starters of the next units first, deterministically', () => {
    const f = smallFranchise(11);
    const [home, away] = matchLineups(f, f.league.teams[0]!.id, f.league.teams[1]!.id)!;
    const list = rosterWarmList([home, away], 0);
    expect(rosterWarmList([home, away], 0)).toEqual(list);
    const key = (t: number, p: LineupPlayer) => `${t}|${p.body!.heightIn}|${p.body!.weightLb}|${p.position}`;
    const want = new Set([...home.pool.map((p) => key(0, p)), ...away.pool.map((p) => key(1, p))].filter((k) => !k.includes('undefined')));
    const got = list.map((w) => `${w.team}|${w.body.heightIn}|${w.body.weightLb}|${w.body.position}`);
    expect(new Set(got).size).toBe(got.length);
    expect(new Set(got)).toEqual(want);
    // The first entries are team 1's offensive starters and team 0's defensive ones (the next units).
    const nextStarters = new Set([
      ...Object.entries(away.slots).filter(([s]) => CHART_SLOTS[s as ChartSlot].side === 'offense').map(([, ms]) => ms[0]?.id),
      ...Object.entries(home.slots).filter(([s]) => CHART_SLOTS[s as ChartSlot].side === 'defense').map(([, ms]) => ms[0]?.id),
    ]);
    expect(list.slice(0, 10).every((w) => nextStarters.has(w.id))).toBe(true);
  });
});
