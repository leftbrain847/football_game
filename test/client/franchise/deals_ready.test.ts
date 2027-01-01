/** The Deals ending sheet waits for the league to be ready, and does its teams' practice outside itself (src/client/franchise/deals.ts). */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FranchiseState } from '../../../src/franchise';
import { franchiseOf, newSeason, newWorld, setRules, type LeagueWorld } from '../../../src/league';
import { CHECKPOINT_KEY, rulesToLearn } from '../../../src/league/store/rewind';
import { dealsWhenReady } from '../../../src/client/franchise/deals';
import { SMALL, smallFranchise } from '../../league/fixtures';
import { FakeNode } from '../fake_dom';

const league = (adaptive: boolean): LeagueWorld => setRules(newWorld(smallFranchise(11), { adaptive }), { customRules: { list: [{ when: [{ id: 'run' }, { id: 'gainAtLeast', n: 5 }], then: { id: 'offensePoints', n: 2 } }] } });
const at = (w: LeagueWorld, over: boolean): FranchiseState => {
  const f = franchiseOf(w, w.franchise.league.teams[0]!.id), season = { ...newSeason(w.franchise, SMALL), champion: over ? f.league.teams[1]!.id : null };
  return { ...f, extra: { ...f.extra, [CHECKPOINT_KEY]: { kind: 'year-checkpoint', v: 1, year: season.year, week: season.week, season } } };
};
/** Presses the button: what opened at once, and whether it was asked to learn first. */
const press = (state: FranchiseState, learns: boolean, busy = false) => {
  const open = vi.fn(), learn = vi.fn((_h: unknown, _then: () => void) => learns);
  dealsWhenReady({ state: () => state, save: async () => {}, busy: () => busy }, state.userTeamId!, open, learn as never);
  return { opened: open.mock.calls.length, learned: learn.mock.calls.length, then: () => learn.mock.calls[0]![1]!(), open };
};

describe('opening Deals ending', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it('the season over and the rules changed: the teams practice first, and then it opens', () => {
    const s = at(league(true), true), p = press(s, true);
    expect(rulesToLearn(s)).toBe(true);
    expect([p.opened, p.learned]).toEqual([0, 1]);
    p.then();
    expect(p.open).toHaveBeenCalledTimes(1);
  });

  it('with nothing to learn, or the season still on, it opens at once', () => {
    expect(press(at(league(false), true), false).opened).toBe(1);
    const on = press(at(league(true), false), true);
    expect([on.opened, on.learned]).toEqual([1, 0]);
  });

  it('while the league sims it says so and works nothing out on the page', () => {
    const body = new FakeNode('body');
    vi.stubGlobal('document', { body, createElement: (t: string) => new FakeNode(t), createTextNode: (t: string) => new FakeNode('#text', t), querySelector: () => null, getElementById: () => null });
    vi.stubGlobal('window', { setTimeout, clearTimeout });
    vi.stubGlobal('requestAnimationFrame', (f: () => void) => { f(); return 0; });
    const p = press(at(league(true), true), true, true);
    expect([p.opened, p.learned]).toEqual([0, 0]);
    expect(body.textContent).toContain('simming');
  });
});
