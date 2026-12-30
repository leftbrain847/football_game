/** The depth chart screen's words about itself match what games do with the chart. */
import { describe, expect, it } from 'vitest';
import { CHART_SLOTS, packageFor, PACKAGE_IDS } from '../../../src/franchise';
import { newSeason } from '../../../src/league';
import { withCheckpoint, type YearCheckpoint } from '../../../src/league/store/rewind';
import { DEFAULT_USAGE_CONFIG } from '../../../src/league/usage/config';
import { coachLines, packageWords } from '../../../src/client/depth/words';
import { SMALL, smallFranchise } from '../../league/fixtures';

const f = { ...smallFranchise(31) }, me = f.league.teams[0]!.id, mine = { ...f, userTeamId: me };
const [a, b] = f.depthCharts[me]!.slots.RB as [string, string];

describe('when each group plays', () => {
  it('says the numbers the games go by', () => {
    const at = (down: 1 | 2 | 3 | 4, distance: number, yardsToGoal: number): string => packageWords(packageFor('offense', { down, distance, yardsToGoal } as never));
    expect(at(3, 2, 50)).toBe('Plays on 3rd or 4th down with 2 yards or less to go.');
    expect(at(1, 3, 3)).toBe('Plays with 3 yards or less to the goal line.');
    expect(at(1, 10, 50)).toContain('Plays every down');
    for (const p of PACKAGE_IDS) expect(packageWords(p).length).toBeGreaterThan(5);
  });
});

describe('what your coach does to your chart', () => {
  it('names each change this season, newest first, and says when he may make more', () => {
    const change = (week: number, id: string, out: string) => ({ week, team: me, kind: 'promote' as const, id, slot: 'RB' as const, from: 'RB' as const, benched: out, gain: 5, lists: {} });
    const s = withCheckpoint(mine, { kind: 'year-checkpoint', v: 1, year: f.clock.year, week: 9, check: 1, season: { ...newSeason(f, SMALL), week: 9, depth: [change(5, b, a), { ...change(6, b, a), team: f.league.teams[1]!.id }, change(9, a, b)] } } as YearCheckpoint);
    const l = coachLines(s, me)!, last = (id: string): string => f.players[id]!.lastName;
    expect(l.length).toBe(3);
    expect(l[0]).toBe(`Week 9: your coach started ${f.players[a]!.firstName[0]}. ${last(a)} at ${CHART_SLOTS.RB.label} over ${f.players[b]!.firstName[0]}. ${last(b)}.`);
    expect(l[1]).toContain('Week 5');
    expect(l[2]).toContain(`From week ${DEFAULT_USAGE_CONFIG.inSeason.fromWeek + 1}`);
    expect(coachLines(s, me, 1)!.length).toBe(2);
  });

  it('says nothing where he can\'t', () => {
    expect(coachLines(mine, me, 3, { ...DEFAULT_USAGE_CONFIG, inSeason: { ...DEFAULT_USAGE_CONFIG.inSeason, enabled: false } })).toBeNull();
  });
});
