/** What the teams' practice found, told: sized by the staffs' own sum, dismissed until there is something new. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dismissFound, foundDismissed, foundKey, teamsFoundCard, teamsFoundSection } from '../../../src/client/league/teams_found';
import type { FranchiseState } from '../../../src/franchise';
import { franchiseOf, newWorld, setRules, usageModelOf, type LeagueWorld } from '../../../src/league';
import { traitKey } from '../../../src/league/trait_practice';
import { FOUND, findingWords, foundIn, positionWords, sizeWords } from '../../../src/league/usage/found';
import type { TraitState } from '../../../src/league/usage/traits';
import { smallFranchise } from '../../league/fixtures';
import { FakeNode } from '../fake_dom';

const RULES = { customRules: { list: [{ when: [{ id: 'moveBeat', n: 3 }], then: { id: 'offensePoints', n: 3 } }] } };
/** A league whose practice found this much. */
function league(by: TraitState['by'], whole: TraitState['whole'] = {}): { w: LeagueWorld; state: FranchiseState } {
  const w0 = setRules(newWorld(smallFranchise(11), { adaptive: true }), RULES as never), me = w0.franchise.league.teams[2]!.id;
  const w = { ...w0, traits: { version: 1 as const, key: traitKey(w0.rules)!, year: w0.franchise.clock.year, snaps: 2000, kinds: { run: 800, pass: 1200 }, paid: 400, by, whole, sums: [{}, {}] as [object, object] } };
  return { w, state: franchiseOf(w, me) };
}
const JUMP = { RB: { jumping: { w: 2300, mean: 60 }, weightLb: { w: -300, mean: 215 } }, LB: { tackling: { w: 400, mean: 70 } } };

describe('what the teams found', () => {
  it('sizes a trait as the staff itself counts it', () => {
    const { w, state } = league(JUMP), me = state.userTeamId!, model = usageModelOf(w), back = Object.values(w.franchise.players).find((p) => p.position === 'RB')!;
    const f = foundIn(state)[0]!, jump = f.list.find((x) => x.pos === 'RB' && x.key === 'jumping')!, lb = f.list.find((x) => x.key === 'weightLb')!;
    // The same back at the traits' means, and with a step more of each.
    const at = (jumping: number, weightLb: number): number => model.attrPoints(me, 'RB', { heightIn: back.heightIn, weightLb, ratings: { ...back.ratings, jumping } });
    expect(jump.size).toBeCloseTo(at(60 + FOUND.step.rating, 215) - at(60, 215), 2);
    expect(lb.size).toBeCloseTo(at(60, 215 + FOUND.step.weightLb) - at(60, 215), 2);
    expect(jump.size).toBeGreaterThan(0);
    expect(lb.size).toBeLessThan(0);
    expect(f.list.map((x) => Math.abs(x.size))).toEqual([...f.list.map((x) => Math.abs(x.size))].sort((a, b) => b - a));
  });

  it('sizes a position as the staff itself values it', () => {
    const whole = { RB: 2000, LB: -900 }, on = league({}, whole), off = league({}), me = on.state.userTeamId!;
    const now = usageModelOf(on.w).weights(me), was = usageModelOf(off.w).weights(me), f = foundIn(on.state)[0]!;
    expect(f.positions.map((p) => p.pos).sort()).toEqual(['LB', 'RB']);
    for (const p of f.positions) expect(p.times).toBeCloseTo(now[p.pos] / was[p.pos], 1);
    expect(on.w.adapt!.staffs[me]!.style.trust).not.toBeCloseTo(1, 1);
  });

  it('says it in words, whichever way it goes', () => {
    expect(findingWords({ pos: 'RB', key: 'jumping', size: 3 })).toBe('Jumping is worth more at RB');
    expect(sizeWords({ pos: 'RB', key: 'jumping', size: 2.94 })).toBe('10 more jumping adds 2.9 overall');
    expect(findingWords({ pos: 'RB', key: 'weightLb', size: -1 })).toBe('Lighter is worth more at RB');
    expect(sizeWords({ pos: 'RB', key: 'weightLb', size: -1 })).toBe('20 lb heavier takes off 1.0 overall');
    expect(findingWords({ pos: 'WR', key: 'heightIn', size: 1 })).toBe('Taller is worth more at WR');
    expect(positionWords({ pos: 'RB', times: 1.24 })).toBe('A better RB counts 1.2 times as much');
  });

  it('says nothing for rules no longer in force, and nothing before a practice', () => {
    const { w, state } = league(JUMP);
    expect(foundIn(franchiseOf(setRules(w, { customRules: { list: [] } } as never), state.userTeamId))).toEqual([]);
    expect(foundIn(smallFranchise(11))).toEqual([]);
  });

  it('is dismissed until the teams find something else', () => {
    const m = new Map<string, string>(), s = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); } };
    const a = foundIn(league(JUMP).state);
    expect(foundDismissed('x', a, s)).toBe(false);
    dismissFound('x', a, s);
    expect(foundDismissed('x', a, s)).toBe(true);
    expect(foundDismissed('y', a, s)).toBe(false);
    // The next season finds the same, a little bigger: nothing new. Another trait: new.
    expect(foundDismissed('x', foundIn(league({ ...JUMP, LB: { tackling: { w: 500, mean: 71 } } }).state), s)).toBe(true);
    const more = foundIn(league({ ...JUMP, CB: { tackling: { w: 500, mean: 71 } } }).state);
    expect(foundKey(more[0]!)).not.toBe(foundKey(a[0]!));
    expect(foundDismissed('x', more, s)).toBe(false);
    expect(foundDismissed('x', foundIn(league(JUMP, { LB: 2000 }).state), s)).toBe(false);
  });

  describe('the card', () => {
    beforeEach(() => { vi.stubGlobal('document', { createElement: (t: string) => new FakeNode(t), createTextNode: (t: string) => new FakeNode('#text', t) }); });
    afterEach(() => { vi.unstubAllGlobals(); });
    it('names the rule and the biggest finds, and all of them where the rule is made', () => {
      const four = { ...JUMP, CB: { tackling: { w: 500, mean: 71 } }, WR: { jumping: { w: 350, mean: 71 } } }, { state } = league(four, { RB: 2000 });
      const card = teamsFoundCard('x', state)!.textContent;
      expect(card).toContain('hurdle');
      expect(card).toContain('Jumping is worth more at RB');
      expect(card).toContain('2 more under Design › Rules.');
      const all = teamsFoundSection(state, 'rules')!.textContent;
      expect(all).toContain('A better RB counts');
      expect(all).not.toContain('more under Design');
      expect(teamsFoundSection(state, 'physics')).toBeNull();
    });
    it('says so when practice found nothing', () => {
      const card = teamsFoundCard('x', league({}).state)!.textContent;
      expect(card).toContain('found nothing clear');
      expect(card).toContain('2,000 new practice snaps');
      const { w, state } = league({}), { sums: _s, ...t } = w.traits!;
      expect(teamsFoundCard('x', franchiseOf({ ...w, traits: { ...t, snaps: 300 } }, state.userTeamId))!.textContent).toContain('stopped after 300 practice snaps');
    });
  });
});
