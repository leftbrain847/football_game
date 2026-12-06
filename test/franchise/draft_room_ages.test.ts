/**
 * The draft room's list (J, 2026-12-06: prospects aged 27 to 29 in the draft room). The rookie class is 19 to 24 as
 * the room shows ages (the draft year); the older men in the list were the user's own roster, listed by default
 * beside the prospects. `roomListed` keeps the roster out unless asked for, and the user's picks always in.
 */
import { describe, expect, it } from 'vitest';
import { draftOf, generateFranchise, makePick, onTheClock, roomListed, simToUserPick, startFranchise, type PlayerId } from '../../src/franchise';
import { DRAFT_UI } from '../../src/client/franchise/draft';

const ME = generateFranchise(41, { year: 2026 }).league.teams[3]!.id;
const PRE = startFranchise(41, 'pre_draft', { year: 2026, userTeamId: ME });
const rosterOf = (s: typeof PRE): PlayerId[] => { const r = s.rosters[ME]!; return [...r.active, ...r.practice, ...r.reserve]; };
/** Ages as the room shows them (the clock sits in the draft year). */
const agesOf = (s: typeof PRE, ids: Iterable<PlayerId>): number[] => [...ids].map((id) => s.clock.year - s.players[id]!.birthYear);

describe('draft room ages', () => {
  it('every prospect in a rookie class is young', () => {
    for (const seed of [41, 7, 1234]) {
      const s = startFranchise(seed, 'pre_draft', { year: 2026 });
      const ages = agesOf(s, draftOf(s)!.pool);
      expect(Math.min(...ages)).toBeGreaterThanOrEqual(19);
      expect(Math.max(...ages)).toBeLessThanOrEqual(24);
    }
  });

  it('the list as the room opens: prospects only, no one 25 or older', () => {
    const listed = roomListed(draftOf(PRE)!, ME, rosterOf(PRE), DRAFT_UI.showMine);
    expect(DRAFT_UI.showMine).toBe(false);
    expect(listed.size).toBe(draftOf(PRE)!.pool.length);
    expect(Math.max(...agesOf(PRE, listed))).toBeLessThanOrEqual(24);
    // With the roster on, the veterans come back: that's where the 27- to 29-year-olds came from.
    const all = agesOf(PRE, roomListed(draftOf(PRE)!, ME, rosterOf(PRE), true));
    expect(all.filter((a) => a >= 27 && a <= 29).length).toBeGreaterThan(0);
  });

  it('your own picks stay listed; others’ picks leave', () => {
    let s = simToUserPick(PRE);
    const d0 = draftOf(s)!;
    expect(onTheClock(d0)!.teamId).toBe(ME);
    const mine = d0.pool.find((id) => !d0.picks.some((p) => p.playerId === id))!;
    s = makePick(s, mine);
    const d = draftOf(s)!, listed = roomListed(d, ME, rosterOf(s), false);
    expect(listed.has(mine)).toBe(true);
    for (const p of d.picks) if (p.teamId !== ME) expect(listed.has(p.playerId)).toBe(false);
    for (const id of rosterOf(s)) expect(listed.has(id)).toBe(false);
  });
});
