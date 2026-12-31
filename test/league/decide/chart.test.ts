/** The depth chart row of "Who decides": your chart is yours, in season and through a summer; every other team's staff goes on as ever. */
import { describe, expect, it } from 'vitest';
import { setSlot, teamChart, type FranchiseState, type PlayerId } from '../../../src/franchise';
import { DEPTH_SLOT_SPECS, type DepthSlot } from '../../../src/franchise/depth';
import { emptyTape, newSeason, newWorld, setAdaptive, weekStep, type LeagueSeason } from '../../../src/league';
import { hisChart, ideaStands, keepChart, STAFF_DECIDES, withDecides, withDepthIdea, type Who } from '../../../src/league/decide';
import { rebuildDepthCharts, removePlayers } from '../../../src/league/offseason';
import { gameCheckOf, yearWorld } from '../../../src/league/store/rewind';
import { emptyUsage, type UsageTape } from '../../../src/league/usage/record';
import { usageScore } from '../../../src/league/usage/depth';
import { weekModel } from '../../../src/league/usage/inseason';
import { SMALL, smallFranchise } from '../fixtures';

const f0 = smallFranchise(31), [team, other] = f0.league.teams.map((t) => t.id) as [string, string];
const none = weekModel({ franchise: f0, usage: undefined }, undefined);
const SIDE = { offense: 'o', defense: 'd', special: 's' } as const;
/** The spot where a team's backup is closest to its starter (and starts nowhere else on that side). */
function closest(t: string): readonly [DepthSlot, PlayerId, PlayerId] {
  const c = f0.depthCharts[t]!.slots, score = (id: PlayerId, s: DepthSlot): number => usageScore(none, t, f0.players[id]!, s);
  return (['RB', 'X', 'Z', 'Y', 'LT', 'LG', 'C', 'RG', 'RT', 'LE', 'RE', 'MLB', 'WLB', 'CB1', 'CB2', 'FS', 'SS'] as DepthSlot[]).flatMap((s) => {
    const b = c[s].slice(1).find((id) => !(Object.keys(c) as DepthSlot[]).some((x) => x !== s && DEPTH_SLOT_SPECS[x].side === DEPTH_SLOT_SPECS[s].side && c[x][0] === id));
    return b ? [[s, c[s][0]!, b] as const] : [];
  }).sort((x, y) => (score(x[1], x[0]) - score(x[2], x[0])) - (score(y[1], y[0]) - score(y[2], y[0])))[0]!;
}
const by = (depth: Who): FranchiseState => withDecides({ ...f0, userTeamId: team }, { team, who: { ...STAFF_DECIDES, depth }, simming: 'stop' });
/** Two teams each with a backup who outplays the starter by far, week after week. */
function season(state: FranchiseState, week = 6): LeagueSeason {
  const p: UsageTape['p'] = {}, side: UsageTape['side'] = {};
  for (const t of [team, other]) {
    const [slot, a, b] = closest(t);
    p[`${t}|${a}|${slot}`] = [70 * week, -700 * week]; p[`${t}|${b}|${slot}`] = [50 * week, 1500 * week]; side[`${t}|${SIDE[DEPTH_SLOT_SPECS[slot].side]}`] = [120 * week, 800 * week];
  }
  return { ...newSeason(state, SMALL), schedule: { ...newSeason(state, SMALL).schedule, weeks: 12 }, week, tape: { ...emptyTape(), usage: { ...emptyUsage(), p, side } } };
}
const step = (state: FranchiseState): LeagueSeason => { const s = season(state), w = setAdaptive({ ...newWorld(state), franchise: state }, true); return weekStep(w, SMALL)!(s, s); };

describe('who decides: the depth chart', () => {
  it('Staff changes it, as before; Me leaves it alone; Ask keeps the idea for him. The other teams’ staffs do the same every time', () => {
    const [staff, me, ask] = (['staff', 'me', 'ask'] as const).map((w) => step(by(w))) as [LeagueSeason, LeagueSeason, LeagueSeason];
    expect(staff.charts?.[team]).toBeDefined();
    expect(staff.asked).toBeUndefined();
    for (const s of [me, ask]) {
      expect(s.charts?.[team]).toBeUndefined();
      expect(s.charts?.[other]).toEqual(staff.charts![other]);
      expect(s.depth!.filter((c) => c.team === team)).toEqual([]);
    }
    expect(me.asked).toBeUndefined();
    expect(ask.asked).toEqual(staff.depth!.filter((c) => c.team === team));
  });

  it('his yes makes the change on his chart, in every group that has the spot, and the idea is done with', () => {
    const f = by('ask'), idea = step(f).asked![0]!, next = withDepthIdea(f, team, idea);
    expect(ideaStands(f, team, idea)).toBe(true);
    for (const pkg of Object.values(teamChart(next, team).packages)) if (pkg[idea.slot]) expect(pkg[idea.slot]![0]).toBe(idea.id);
    expect(next.depthCharts[team]!.slots[idea.slot][0]).toBe(idea.id);
    expect(ideaStands(next, team, idea)).toBe(false);
  });

  it('a summer keeps his order: a man who left is out, the next man up is in, new men follow', () => {
    const slot: DepthSlot = 'RB', chart = teamChart(f0, team).packages, pkg = (Object.keys(chart) as (keyof typeof chart)[]).find((k) => (chart[k][slot]?.length ?? 0) > 1)!;
    const [a, b] = chart[pkg][slot] as [PlayerId, PlayerId];
    const before = setSlot(f0, team, pkg, slot, [b, a]);
    // His second choice leads; he stays: still leads. He goes: the other man is next.
    expect(teamChart(keepChart(before, rebuildDepthCharts(before), team), team).packages[pkg][slot]!.slice(0, 2)).toEqual([b, a]);
    const without = rebuildDepthCharts(removePlayers(before, new Set([b]))), kept = keepChart(before, without, team);
    expect(teamChart(kept, team).packages[pkg][slot]![0]).toBe(a);
    const active = new Set(without.rosters[team]!.active);
    for (const pc of Object.values(teamChart(kept, team).packages)) {
      const heads = Object.values(pc).map((ids) => ids![0]);
      for (const ids of Object.values(pc)) { expect(ids!.length).toBeGreaterThan(0); for (const id of ids!) expect(active.has(id)).toBe(true); }
      expect(new Set(heads).size, 'nobody starts twice').toBe(heads.length);
    }
    expect(kept.depthCharts[other]).toEqual(without.depthCharts[other]);
  });

  it('only that row is a change to the games; the others are about the summer', () => {
    const plain = gameCheckOf(yearWorld(f0)), g = (s: FranchiseState): number => gameCheckOf(yearWorld({ ...s, userTeamId: null }));
    expect(g(by('staff'))).toBe(plain);
    expect(g(withDecides(f0, { team, who: { ...STAFF_DECIDES, resign: 'me', cut: 'ask' }, simming: 'staff' }))).toBe(plain);
    expect(g(by('me'))).not.toBe(plain);
    expect(hisChart(by('staff'))).toBeUndefined();
  });
});
