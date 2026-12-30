/** What a trade does to your team (src/franchise/trade/impact.ts) and the trade sheet's words for it: all of it read back from the trade itself. */
import { describe, expect, it } from 'vitest';
import {
  bestSpotFor, executeTrade, generateFranchise, overall, pinPlayer, playerAsset, slotFit, startHim, teamChart, teamImpact, toggleLock, unitRatings, type FranchiseState, type PlayerId,
} from '../../../src/franchise';
import { capHit, payroll } from '../../../src/franchise/contracts';
import { capWords, ratingWords, spotWords } from '../../../src/client/franchise/trade';

const S = generateFranchise(41, { year: 2026 }), me = S.league.teams[3]!.id, them = S.league.teams[9]!.id;
const best = (s: FranchiseState, team: string, pos: string): PlayerId => s.rosters[team]!.active.filter((id) => s.players[id]!.position === pos).sort((a, b) => overall(s.players[b]!) - overall(s.players[a]!))[0]!;
/** Teams whose best back beats yours, so the trade below helps. */
const mine = S.league.teams.map((t) => t.id).filter((t) => t !== them).sort((a, b) => overall(S.players[best(S, a, 'RB')]!) - overall(S.players[best(S, b, 'RB')]!))[0]!;
const star = best(S, them, 'RB'), old = teamChart(S, mine).packages.off_base.RB![0]!, wr = teamChart(S, mine).packages.off_base.X![0]!;
const trade = (gets: PlayerId[]) => executeTrade(S, { teamId: them, otherTeamId: mine, gives: [playerAsset(star)], gets: gets.map(playerAsset) });

describe('your side of a trade', () => {
  it('a man you trade for does not start by himself; started, he does, everywhere that spot is used', () => {
    const t = trade([wr]);
    expect(teamChart(t, mine).packages.off_base.RB![0]).toBe(old);
    const spot = bestSpotFor(t, mine, star)!;
    expect(spot).toMatchObject({ slot: 'RB', from: old, to: star, toFit: slotFit(t, star, 'RB').overall, fromFit: slotFit(t, old, 'RB').overall });
    expect(spot.gain).toBeGreaterThan(0);
    const s = startHim(t, mine, star, 'RB'), c = teamChart(s, mine).packages;
    for (const pkg of ['off_base', 'off_short', 'off_goal'] as const) expect(c[pkg].RB!.slice(0, 2)[0]).toBe(star);
    expect(c.off_base.RB).toContain(old);
  });

  it('the ratings, the spots and the cap are what the trade leaves behind', () => {
    const s = startHim(trade([wr]), mine, star, 'RB'), i = teamImpact(S, s, mine);
    expect(i.before).toEqual(unitRatings(S, mine));
    expect(i.after).toEqual(unitRatings(s, mine));
    expect(i.after.rushing).toBeGreaterThan(i.before.rushing);
    expect(i.spots.find((x) => x.slot === 'RB')).toMatchObject({ from: old, to: star });
    expect(i.spots.find((x) => x.from === wr)?.to).toBe(teamChart(s, mine).packages.off_base.X![0]);
    expect(i.cap.before - i.cap.after).toBe(payroll(s, mine, 2026) - payroll(S, mine, 2026));
    expect(i.cap.hits[star]).toBe(capHit(S.players[star]!.contract, 2026));
  });

  it('leaves a pinned man and a locked spot alone', () => {
    const t = trade([wr]);
    expect(bestSpotFor(pinPlayer(t, mine, old, 'RB', 0), mine, star)).toBeNull();
    expect(bestSpotFor(toggleLock(t, mine, 'off_base', 'RB'), mine, star)).toBeNull();
    const locked = toggleLock(t, mine, 'off_short', 'RB');
    expect(teamChart(startHim(locked, mine, star, 'RB'), mine).packages.off_short.RB![0]).toBe(old);
  });
});

describe('the words', () => {
  it('say who takes over, which ratings move and what the cap is left at', () => {
    const s = startHim(trade([wr]), mine, star, 'RB'), i = teamImpact(S, s, mine);
    expect(ratingWords(i)).toContain(`Rushing ${i.before.rushing} → ${i.after.rushing}`);
    const lost = spotWords(s, i, star);
    expect(lost.some((l) => l.includes(S.players[wr]!.lastName) && l.includes('split end'))).toBe(true);
    expect(lost.join()).not.toContain(S.players[star]!.lastName);
    expect(capWords(s, { ...i, cap: { ...i.cap, after: 8100 } }, star)).toContain('That leaves you $8.1M.');
    expect(capWords(s, { ...i, cap: { ...i.cap, after: -5200 } }, star)).toContain('$5.2M over');
    expect(ratingWords({ before: i.before, after: i.before })).toBeNull();
  });
});
