/** What a trade does to your team (src/franchise/trade/impact.ts) and the trade sheet's words for it: all of it read back from the trade itself. */
import { describe, expect, it } from 'vitest';
import {
  bestSpotFor, CHART_SLOTS, executeTrade, fillHoles, generateFranchise, lineupAfter, overall, PACKAGE_IDS, PACKAGES, pinPlayer, playerAsset, slotFit, startHim, startsIn, teamChart, teamImpact, toggleLock, unitRatings, type FranchiseState, type PlayerId,
} from '../../../src/franchise';
import { capHit, payroll } from '../../../src/franchise/contracts';
import { capWords, ratingWords, spotWords, TRADE_WORDS } from '../../../src/client/franchise/trade';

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

describe('a starter traded away whose backup already starts elsewhere', () => {
  /** Every man starting at two spots of one offense or defense group. */
  const doubles = (s: FranchiseState, team: string): string[] => PACKAGE_IDS.filter((p) => PACKAGES[p].side !== 'special').flatMap((p) => {
    const ids = PACKAGES[p].slots.map((x) => teamChart(s, team).packages[p][x]?.[0]).filter((x): x is string => !!x);
    return ids.filter((id, i) => ids.indexOf(id) !== i).map((id) => `${p}:${id}`);
  });

  it('leaves nobody starting twice, on any team, for any lineman or defensive back sent away', () => {
    let seen = 0;
    for (const t of S.league.teams.slice(0, 8).map((x) => x.id)) for (const slot of ['LT', 'LG', 'C', 'RT', 'CB1', 'FS'] as const) {
      const pkg = slot === 'CB1' || slot === 'FS' ? 'def_base' : 'off_base', gone = teamChart(S, t).packages[pkg][slot]![0]!, other = t === them ? mine : them;
      const traded = executeTrade(S, { teamId: other, otherTeamId: t, gives: [playerAsset(best(S, other, 'RB'))], gets: [playerAsset(gone)] });
      if (doubles(traded, t).length) seen++;
      const fixed = fillHoles(traded, t);
      expect(doubles(fixed, t)).toEqual([]);
      // Every spot that changed hands is named, the one a man moved out of too.
      for (const x of teamImpact(S, fixed, t).spots) expect(x.to).not.toBeNull();
    }
    expect(seen).toBeGreaterThan(0); // the fault it is for really happens
  });

  /** Men who start on offense and on defense. */
  const bothWays = (s: FranchiseState, team: string): string[] => {
    const of = (side: 'offense' | 'defense'): Set<string> => new Set(PACKAGE_IDS.filter((p) => PACKAGES[p].side === side).flatMap((p) => PACKAGES[p].slots.map((x) => teamChart(s, team).packages[p][x]?.[0]).filter((x): x is string => !!x)));
    const o = of('offense');
    return [...of('defense')].filter((id) => o.has(id));
  };

  it('starts nobody on both sides of the ball who didn\'t before, and fills with a man of the position when there is one', () => {
    let filled = 0;
    for (const t of S.league.teams.map((x) => x.id)) for (const slot of ['CB1', 'CB2', 'FS', 'MLB', 'LE', 'X', 'RB', 'Y'] as const) {
      const pkg = (PACKAGES.def_base.slots as readonly string[]).includes(slot) ? 'def_base' : 'off_base', gone = teamChart(S, t).packages[pkg][slot]![0]!, other = t === them ? mine : them;
      const traded = executeTrade(S, { teamId: other, otherTeamId: t, gives: [playerAsset(best(S, other, 'QB'))], gets: [playerAsset(gone)] }), fixed = fillHoles(traded, t, S);
      const was = new Set(bothWays(S, t)), fresh = (x: FranchiseState): string[] => bothWays(x, t).filter((id) => !was.has(id));
      expect(fresh(fixed)).toEqual([]);
      expect(doubles(fixed, t)).toEqual([]);
      const starts = new Set(PACKAGE_IDS.filter((p) => PACKAGES[p].side !== 'special').flatMap((p) => PACKAGES[p].slots.map((x) => teamChart(fixed, t).packages[p][x]?.[0])));
      // Each base spot the filler itself gave away: to a man of its position while one was sitting.
      for (const p of ['off_base', 'def_base'] as const) for (const x of PACKAGES[p].slots) {
        const to = teamChart(fixed, t).packages[p][x]?.[0], pos = CHART_SLOTS[x].position;
        if (!to || to === teamChart(traded, t).packages[p][x]?.[0]) continue;
        filled++;
        if (fixed.rosters[t]!.active.some((id) => fixed.players[id]!.position === pos && !starts.has(id))) expect(fixed.players[to]!.position, `${t} ${slot} ${x}`).toBe(pos);
      }
    }
    expect(filled).toBeGreaterThan(0);
  });
  it('hands back a lineup with nobody doubled as it is', () => { expect(fillHoles(S, mine)).toBe(S); });
});

describe('the man you trade for, started', () => {
  /** `t` gets another team's best man at `pos` for its kicker. */
  const get = (s: FranchiseState, t: string, pos: string): { him: PlayerId; traded: FranchiseState } => {
    const from = s.league.teams.map((x) => x.id).filter((x) => x !== t).sort((a, b) => overall(s.players[best(s, b, pos)]!) - overall(s.players[best(s, a, pos)]!))[0]!, him = best(s, from, pos);
    return { him, traded: executeTrade(s, { teamId: from, otherTeamId: t, gives: [playerAsset(him)], gets: [playerAsset(best(s, t, 'K'))] }) };
  };
  const at = (s: FranchiseState, t: string, slot: string): string | undefined => { const pkg = PACKAGE_IDS.find((p) => (PACKAGES[p].slots as readonly string[]).includes(slot))!; return teamChart(s, t).packages[pkg][slot as 'X']?.[0]; };
  const hurt = (s: FranchiseState, id: PlayerId): FranchiseState => ({ ...s, players: { ...s.players, [id]: { ...s.players[id]!, injury: { kind: 'ankle', weeksOut: 4 } as unknown as NonNullable<FranchiseState['players'][string]['injury']> } } });

  it('starts at the spot named, on every team, and on no other side of the ball', () => {
    let started = 0;
    for (const t of S.league.teams.map((x) => x.id)) for (const pos of ['WR', 'RB', 'TE', 'CB', 'S', 'LB', 'OT']) {
      const { him, traded } = get(S, t, pos), { next, spot, start } = lineupAfter(S, traded, t, him);
      if (!start) continue;
      started++;
      expect(at(next, t, spot!.slot), `${t} ${pos}`).toBe(him);
      const side = CHART_SLOTS[spot!.slot].side;
      for (const p of PACKAGE_IDS) if (PACKAGES[p].side !== 'special' && PACKAGES[p].side !== side) for (const x of PACKAGES[p].slots) expect(teamChart(next, t).packages[p][x]?.[0], `${t} ${pos} ${p} ${x}`).not.toBe(him);
    }
    expect(started).toBeGreaterThan(50);
  });

  it('left on the bench when you say so; already in when the chart puts him in', () => {
    const { him, traded } = get(S, mine, 'RB');
    expect(at(lineupAfter(S, traded, mine, him, false).next, mine, 'RB')).toBe(old);
    const t = lineupAfter(S, traded, mine, him, true).next;
    expect(lineupAfter(S, t, mine, him, false)).toMatchObject({ start: true, spot: { from: him, to: him } });
  });

  it('hurt, he is first in line and the man there plays until he is back', () => {
    const { him, traded } = get(S, mine, 'RB'), { next, spot, start } = lineupAfter(hurt(S, him), hurt(traded, him), mine, him);
    expect(start).toBe(true);
    expect(teamChart(next, mine).packages.off_base.RB!.slice(0, 2)).toEqual([him, spot!.from]);
  });

  it('a hurt starter keeps his job through a trade that has nothing to do with him', () => {
    for (const t of S.league.teams.slice(0, 12).map((x) => x.id)) {
      const lg = at(S, t, 'LG')!, s = hurt(S, lg), other = t === them ? mine : them;
      const traded = executeTrade(s, { teamId: other, otherTeamId: t, gives: [playerAsset(best(s, other, 'K'))], gets: [playerAsset(best(s, t, 'K'))] });
      expect(teamChart(fillHoles(traded, t, s), t).packages.off_base.LG).toEqual(teamChart(traded, t).packages.off_base.LG);
    }
  });

  it('a man who joins as a backup and starts in a smaller group is said to', () => {
    let some = 0;
    for (const t of S.league.teams.map((x) => x.id)) for (const pos of ['CB', 'RB', 'WR']) {
      const { him, traded } = get(S, t, pos), { next } = lineupAfter(S, traded, t, him, false), groups = startsIn(next, t, him);
      for (const p of PACKAGE_IDS.filter((x) => PACKAGES[x].side !== 'special')) expect(groups.includes(p)).toBe(PACKAGES[p].slots.some((x) => teamChart(next, t).packages[p][x]?.[0] === him));
      some += groups.length ? 1 : 0;
    }
    expect(some).toBeGreaterThan(0);
    expect(TRADE_WORDS.bench([])).toBe('He joins as a backup.');
    expect(TRADE_WORDS.bench(['nickel', 'dime'])).toBe('He joins as a backup, but starts in nickel and dime.');
  });

  it('nobody is left with two spots when one of the pair is hurt and the other is traded', () => {
    for (const t of S.league.teams.map((x) => x.id)) {
      const s = hurt(S, at(S, t, 'LT')!), other = t === them ? mine : them;
      const traded = executeTrade(s, { teamId: other, otherTeamId: t, gives: [playerAsset(best(s, other, 'K'))], gets: [playerAsset(at(s, t, 'RT')!)] }), next = fillHoles(traded, t, s);
      const plays = PACKAGES.off_base.slots.map((x) => teamChart(next, t).packages.off_base[x]!.find((id) => !(next.players[id]!.injury?.weeksOut)));
      expect(new Set(plays).size, t).toBe(plays.length);
    }
  });

  it('a locked spot is never refilled', () => {
    for (const t of S.league.teams.map((x) => x.id)) {
      const s = toggleLock(S, t, 'off_base', 'LG'), other = t === them ? mine : them;
      const traded = executeTrade(s, { teamId: other, otherTeamId: t, gives: [playerAsset(best(s, other, 'K'))], gets: [playerAsset(at(s, t, 'C')!)] });
      expect(at(fillHoles(traded, t, s), t, 'LG')).toBe(at(traded, t, 'LG'));
    }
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
