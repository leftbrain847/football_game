import { describe, expect, it } from 'vitest';
import { PACKAGES } from '../../src/franchise';
import type { FranchiseState, PlayerId } from '../../src/franchise/types';
import { newSeason, type LeagueSeason } from '../../src/league/season';
import type { SeasonInjury } from '../../src/league/injury';
import { hurtLine, hurtNow, outShort, outWords, teamHurt } from '../../src/league/myseason/hurt';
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
    expect(outShort(gone)).toBe('out: season');
  });

  it('in the playoffs it is the next game’s list; once the season is over nobody is listed', () => {
    const s = newSeason(base), job = { home: me, away: base.league.teams[1]!.id, seed: 1, injuries: [inj(rb2, 1)], week: 101 };
    expect([...hurtNow(at([inj(rb, 9)], { week: s.schedule.weeks }, { games: [], next: job })).keys()]).toEqual([rb2]);
    expect(hurtNow(at([inj(rb, 9)], { champion: me })).size).toBe(0);
  });

  it('names who has a starter’s spot, and never writes anything into the franchise', () => {
    const s = at([inj(rb, 3), inj(slots.RB[2] ?? rb2, 4)]), t = teamHurt(s, me);
    expect(t[0]!.id).toBe(rb);
    expect(t[0]!.spot).toMatchObject({ slot: 'RB', by: rb2 });
    expect(s.players[rb]!.injury).toBe(base.players[rb]!.injury);
  });

  it('claims nobody when the next man already starts elsewhere', () => {
    const chart = { ...base.depthCharts[me]!, slots: { ...slots, X: [slots.X[0]!, slots.Z[0]!] } };
    const s = { ...at([inj(slots.X[0]!, 2)]), depthCharts: { ...base.depthCharts, [me]: chart } };
    const x = teamHurt(s, me)[0]!;
    expect(x.spot!.slot).toBe('X');
    expect('by' in x.spot!).toBe(false);
  });
});

it('no group lists a spot no game reads', () => {
  for (const p of Object.values(PACKAGES)) for (const s of ['HLD', 'LS', 'KR2']) expect((p.slots as readonly string[]).includes(s)).toBe(false);
});
