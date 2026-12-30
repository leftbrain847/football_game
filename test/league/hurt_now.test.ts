import { describe, expect, it } from 'vitest';
import { PACKAGES } from '../../src/franchise';
import type { FranchiseState, PlayerId } from '../../src/franchise/types';
import { newSeason, type LeagueSeason } from '../../src/league/season';
import type { SeasonInjury } from '../../src/league/injury';
import { hurtLine, hurtNow, outWords, teamHurt } from '../../src/league/myseason/hurt';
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

  it('claims nobody when it depends on which spot is filled first', () => {
    const s = charted(at([inj(x, 2)]), { X: [x, z], Z: [z, h, w4], H: [h, rb] });
    expect('by' in teamHurt(s, me)[0]!).toBe(false);
  });
});

it('no group lists a spot no game reads', () => {
  for (const p of Object.values(PACKAGES)) for (const s of ['HLD', 'LS', 'KR2']) expect((p.slots as readonly string[]).includes(s)).toBe(false);
});
