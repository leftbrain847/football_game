import { describe, expect, it } from 'vitest';
import { chartIssues, PACKAGES } from '../../src/franchise';
import { weekGames } from '../../src/franchise/season';
import type { FranchiseState, PlayerId } from '../../src/franchise/types';
import { newSeason, type LeagueSeason } from '../../src/league/season';
import { withInjuries, type SeasonInjury } from '../../src/league/injury';
import { hurtLine, hurtNow, outWords, playsNext, teamHurt, wellAgain } from '../../src/league/myseason/hurt';
import { withCheckpoint, type Bracket } from '../../src/league/store/rewind';
import { smallFranchise } from './fixtures';

const base: FranchiseState = (() => { const f = smallFranchise(); return { ...f, userTeamId: f.league.teams[0]!.id }; })();
const me = base.userTeamId!, slots = base.depthCharts[me]!.slots;
const inj = (id: PlayerId, left: number, over: Partial<SeasonInjury> = {}): SeasonInjury => ({ id, team: me, vs: '', tier: 'mid', kind: 'hamstring_strain', weeks: left, y: base.clock.year, wk: 5, left, missed: 0, ...over });
const at = (injuries: SeasonInjury[], over: Partial<LeagueSeason> = {}, bracket?: Bracket): FranchiseState =>
  withCheckpoint(base, { kind: 'year-checkpoint', v: 1, year: base.clock.year, week: 5, season: { ...newSeason(base), week: 5, injuries, ...over }, check: 0, ...(bracket ? { bracket } : {}) });

describe('who is hurt this week', () => {
  const rb = slots.RB[0]!, rb2 = slots.RB[1]!;

  it('reads the season under way: the latest entry decides, a healed man is back', () => {
    const s = at([inj(rb, 3), inj(rb2, 2), inj(rb2, 0)]);
    expect([...hurtNow(s).keys()]).toEqual([rb]);
    expect(hurtLine(s, rb)).toBe('Out 3 weeks: hamstring strain');
    expect(hurtLine(s, rb2)).toBeNull();
    expect(outWords({ weeks: 1, season: false })).toBe('out 1 week');
  });

  it('says the season only when nothing is left of it for him', () => {
    const s = newSeason(base), left = s.schedule.weeks - 5 + s.rounds;
    expect(hurtNow(at([inj(rb, left - 1)])).get(rb)!.season).toBe(false);
    const gone = hurtNow(at([inj(rb, left)])).get(rb)!;
    expect(gone.season).toBe(true);
    expect(outWords(gone)).toBe('out for the season');
  });

  it('in the playoffs it is the next game’s list; once the season is over nobody is listed', () => {
    const s = newSeason(base), job = { home: me, away: base.league.teams[1]!.id, seed: 1, injuries: [inj(rb2, 1)], week: 101 };
    expect([...hurtNow(at([inj(rb, 9)], { week: s.schedule.weeks }, { games: [], next: job })).keys()]).toEqual([rb2]);
    expect(hurtNow(at([inj(rb, 9)], { champion: me })).size).toBe(0);
  });

  /** One team's receivers, as a chart lists them: starters are each other's first backups. */
  const [x, z, h, w4] = [slots.X[0]!, slots.Z[0]!, slots.H[0]!, base.rosters[me]!.active.find((id) => base.players[id]!.position === 'WR' && ![slots.X[0], slots.Z[0], slots.H[0]].includes(id))!];
  const charted = (s: FranchiseState, wide: Record<'X' | 'Z' | 'H', PlayerId[]>): FranchiseState =>
    ({ ...s, depthCharts: { ...s.depthCharts, [me]: { ...s.depthCharts[me]!, slots: { ...slots, ...wide } } } });

  it('names the man who joins the eleven, however the others shift, and writes nothing into the franchise', () => {
    const s = charted(at([inj(h, 3), inj(rb2, 1)]), { X: [x, z, h, w4], Z: [z, x, h, w4], H: [h, x, z, w4] }), t = teamHurt(s, me);
    expect(t.map((q) => [q.id, q.starter])).toEqual([[h, true], [rb2, false]]);
    expect(t[0]!.by).toBe(w4);
    expect(s.players[h]!.injury).toBe(base.players[h]!.injury);
  });

  it('two starters out: each man who comes in is named once', () => {
    const w5 = base.rosters[me]!.active.find((id) => base.players[id]!.position === 'WR' && ![x, z, h, w4].includes(id)) ?? rb2;
    const s = charted(at([inj(x, 3), inj(h, 3)]), { X: [x, z, h, w4, w5], Z: [z, x, h, w4, w5], H: [h, x, z, w4, w5] });
    expect(teamHurt(s, me).map((q) => q.by).sort()).toEqual([w4, w5].sort());
  });

  it('nobody is named twice across groups: a corner and the nickel back', () => {
    const cbs = base.rosters[me]!.active.filter((id) => base.players[id]!.position === 'CB'), [a, b, c, d] = cbs as [string, string, string, string];
    const s0 = at([inj(a, 3), inj(c, 3)]);
    const s = { ...s0, depthCharts: { ...s0.depthCharts, [me]: { ...s0.depthCharts[me]!, slots: { ...slots, CB1: [a, b, c, d], CB2: [b, a, c, d], NB: [c, a, b, d] } } } };
    const by = teamHurt(s, me).flatMap((q) => (q.by ? [q.by] : []));
    expect(new Set(by).size).toBe(by.length);
  });

  it('an injury is no problem to fix in the chart', () => {
    const s = withInjuries(base, [inj(x, 3)]);
    expect(chartIssues(s, me).length).toBeGreaterThan(chartIssues(base, me).length);
    expect(chartIssues(wellAgain(s), me)).toEqual(chartIssues(base, me));
  });

  it('names nobody for a week with no game', () => {
    const s0 = newSeason(base), bye = Array.from({ length: s0.schedule.weeks }, (_, i) => i + 1).find((w) => !weekGames(s0.schedule, w).some((g) => g.home === me || g.away === me))!;
    const wide = { X: [x, z, h, w4], Z: [z, x, h, w4], H: [h, x, z, w4] };
    const before = (week: number): FranchiseState => charted(at([inj(h, 1)], { week }), wide);
    expect(playsNext(before(bye - 1), me)).toBe(false);
    expect(teamHurt(before(bye - 1), me)[0]!.by).toBeUndefined();
    expect(teamHurt(before(bye), me)[0]!.by).toBe(w4);
  });

  it('in the playoffs, a man is out for the season once his team has no round left he could play', () => {
    const s = newSeason(base), them = base.league.teams[1]!.id, [a, b] = [base.league.teams[2]!.id, base.league.teams[3]!.id];
    const games = Array.from({ length: s.rounds - 1 }, (_, i) => ({ round: i + 1, home: me, away: them, score: [7, 0] as [number, number], ot: false, winner: me }));
    const waiting = at([], { week: s.schedule.weeks }, { games, next: { home: a, away: b, seed: 1, injuries: [inj(rb, 1)], week: 101 } });
    expect(hurtNow(waiting).get(rb)!.season).toBe(true);
  });

  it('claims nobody when it depends on which spot is filled first', () => {
    const s = charted(at([inj(x, 2)]), { X: [x, z], Z: [z, h, w4], H: [h, rb] });
    expect('by' in teamHurt(s, me)[0]!).toBe(false);
  });
});

it('no group lists a spot no game reads', () => {
  for (const p of Object.values(PACKAGES)) for (const s of ['HLD', 'LS', 'KR2']) expect((p.slots as readonly string[]).includes(s)).toBe(false);
});
