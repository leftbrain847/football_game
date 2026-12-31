import { describe, expect, it } from 'vitest';
import { fakePage } from './fake_dom';
import { startFranchise, type FranchiseState } from '../../src/franchise';
import { franchiseDefenseHost, franchisePlayHost, HOST_WORDS } from '../../src/client/designer/host';
import { designsOf } from '../../src/league/designs';
import { leagueOf, withLeague } from '../../src/league/saved';
import { newDesign } from '../../src/league/adapt/design';
import { newDefenseDesign } from '../../src/league/adapt/defense_design';

// While a league sims, its next weekly save replaces the franchise: a design changed then would be lost. So nothing is
// changed, and nothing says it was (review of the 2026-12-22 reorganisation).
describe('a league\'s designs while it sims', () => {
  const f = startFranchise(7, 'post_draft'), state: FranchiseState = { ...f, userTeamId: f.league.teams[0]!.id };
  const run = (busy: boolean) => {
    fakePage(new Map());
    let saves = 0, now = state;
    const o = { state: () => now, save: (n: FranchiseState) => { saves++; now = n; }, busy: () => busy, storage: null };
    return { plays: franchisePlayHost(o), defenses: franchiseDefenseHost(o), saves: () => saves, now: () => now, set: (n: FranchiseState) => { now = n; } };
  };

  it('no play is made, saved or deleted, and no defense made or put in the book', () => {
    const h = run(true), d = newDesign('user.1', 'pass', 'Late');
    expect(h.plays.create('pass')).toBeNull();
    h.plays.save(d); h.plays.remove('user.1');
    expect(h.defenses.create('Wall')).toEqual({ reason: HOST_WORDS.busy });
    expect(h.defenses.book!.put(newDefenseDesign('def.1', 'Wall'))).toBeNull();
    h.defenses.book!.take('def.1');
    expect(h.saves()).toBe(0);
  });
  it('the same steps work once it stops', () => {
    const h = run(false);
    expect(h.plays.create('run')).not.toBeNull();
    expect(designsOf(h.now()).plays).toHaveLength(1);
    expect(h.saves()).toBe(1);
  });

  it('Your defenses lists yours alone: what your staff drew up is not yours to take out', () => {
    const h = run(false), made = h.defenses.create('Wall') as ReturnType<typeof newDefenseDesign>;
    h.defenses.book!.put(made);
    const s = h.now(), l = leagueOf(s)!, st = l.adapt!.staffs[s.userTeamId!]!, [mine] = st.defenseBook!;
    expect(mine!.origin).toBe('user');
    const adapt = { ...l.adapt!, staffs: { ...l.adapt!.staffs, [st.teamId]: { ...st, defenseBook: [{ ...mine!, design: { ...mine!.design, id: 'def.theirs' }, origin: 'invented' as const }, mine!] } } };
    h.set(withLeague(s, { ...l, adapt }));
    expect(h.defenses.designs().map((d) => d.design.id)).toEqual([made.id]);
    expect(h.defenses.book!.has('def.theirs')).toBe(false);
  });
});
