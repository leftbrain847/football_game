import { describe, expect, it } from 'vitest';
import { adaptNow, franchiseOf, giveDesign, leagueOf, newDesignId, newWorld, saveDesign, takeBack, teamsWith, type LeagueWorld } from '../../src/league';
import { giveDefenseDesign, newDefenseDesignId, takeBackDefenseDesign } from '../../src/league/defense_designs';
import { newDefenseDesign, type DefenseDesign } from '../../src/league/adapt/defense_design';
import { applySandbox } from '../../src/league/sandbox';
import { booksOf, encodeSnapshot } from '../../src/league/store/snapcodec';
import { snapshotOf } from '../../src/league/store/season_log';
import type { FranchiseState } from '../../src/franchise/types';
import type { AdaptState } from '../../src/league/adapt/learn';
import { forestersDesign } from './design_fixtures';
import { SMALL, smallFranchise } from './fixtures';

/** A league with two memories (src/league/learning/state.ts): what a person changes is in both, and what he is shown is the one its coaches go by. */

/** A league whose two systems have parted: the new one's first team has dropped a play. `on`: it learns by the new one. */
function parted(on = true): { s: FranchiseState; me: string; other: string } {
  const w = newWorld(smallFranchise(11), { adaptive: true }), [me, other] = w.franchise.league.teams.map((t) => t.id) as [string, string], a = w.adapt!;
  const adaptNew: AdaptState = { ...a, staffs: { ...a.staffs, [me]: { ...a.staffs[me]!, book: a.staffs[me]!.book.slice(1) } } };
  const both: LeagueWorld = { ...applySandbox(w, on ? { learning: { system: 'new' } } : {}), adaptNew };
  return { s: franchiseOf(both, me), me, other };
}
/** A legal defense: two men moved, one job given. */
function sample(id: string): DefenseDesign {
  const d = newDefenseDesign(id, 'Spy and shade');
  d.men[4] = { at: { x: -3, y: 4 }, duty: { kind: 'guard', targetId: 'o2' } };
  return d;
}
const has = (a: AdaptState | null | undefined, team: string, id: string): boolean => !!a?.staffs[team]?.book.some((e) => e.program.id === id);

describe('two memories', () => {
  it('the screens show the one making the calls', () => {
    const on = parted(), off = parted(false);
    expect(adaptNow(on.s)).toBe(leagueOf(on.s)!.adaptNew);
    expect(adaptNow(off.s)).toBe(leagueOf(off.s)!.adapt);
    expect(adaptNow(smallFranchise(3))).toBeNull();
  });

  it('a play you give a team, or take back, is given and taken in both', () => {
    for (const p of [parted(), parted(false)]) {
      const n = newDesignId(p.s), r = giveDesign(saveDesign(n.state, forestersDesign(n.id)), n.id, [p.other]);
      if (!r.ok) throw new Error(r.reasons.join(' '));
      const l = leagueOf(r.state)!;
      for (const a of [l.adapt, l.adaptNew]) { expect(has(a, p.other, n.id)).toBe(true); expect(a!.lore[n.id]?.user).toBe(true); }
      // Nothing else of either moved into the other.
      expect(l.adapt!.staffs[p.me]!.book.length).toBe(l.adaptNew!.staffs[p.me]!.book.length + 1);
      expect(teamsWith(r.state, n.id)).toEqual([p.other]);
      const back = leagueOf(takeBack(r.state, n.id, [p.other]))!;
      expect([back.adapt, back.adaptNew].some((a) => has(a, p.other, n.id))).toBe(false);
    }
  });

  it('and so is a defense', () => {
    const p = parted(), n = newDefenseDesignId(p.s);
    if (!('id' in n)) throw new Error('no id');
    const r = giveDefenseDesign(n.state, sample(n.id), [p.other]);
    if (!r.ok) throw new Error(r.reasons.join(' '));
    const held = (s: FranchiseState): boolean[] => [leagueOf(s)!.adapt!, leagueOf(s)!.adaptNew!].map((a) => !!a.staffs[p.other]!.defenseBook?.some((e) => e.design.id === n.id));
    expect(held(r.state)).toEqual([true, true]);
    expect(held(takeBackDefenseDesign(r.state, n.id, [p.other]))).toEqual([false, false]);
  });

  it('a season\'s stored playbooks are the ones its coaches called from', () => {
    for (const on of [true, false]) {
      const { s, me } = parted(on), l = leagueOf(s)!, w: LeagueWorld = { ...l, franchise: { ...s, extra: { ...s.extra, league: null } } };
      const e = encodeSnapshot(JSON.parse(JSON.stringify(snapshotOf(w, SMALL, null))) as ReturnType<typeof snapshotOf>, null);
      expect(booksOf(e.books, { [e.season]: e.programs })[me]!.map((x) => x.program.id)).toEqual(adaptNow(s)!.staffs[me]!.book.map((x) => x.program.id));
    }
  });
});
