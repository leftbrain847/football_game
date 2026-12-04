import { describe, expect, it } from 'vitest';
import {
  ageOf, autoDepthChart, cutsFor, overall, autoFill, dropPins, matchLineups, pinOf, pinPlayer, pinsOf, placePinned, placePlayer, releasePlayer, removeFromSlot, teamChart, unpinPlayer, withoutPlayers,
  type FranchiseState, type PlayerId, type TeamId,
} from '../../src/franchise';
import { DEFAULT_ROSTER_CONFIG } from '../../src/franchise/config';
import { newWorld, rebuildDepthCharts, simYear, weekState } from '../../src/league';
import { SMALL, smallFranchise } from '../league/fixtures';

/** The youngest tight end on a team: the man J moved to running back. */
function youngTE(f: FranchiseState, t: TeamId): PlayerId {
  return f.rosters[t]!.active.filter((id) => f.players[id]!.position === 'TE').sort((a, b) => ageOf(f.players[a]!, f.clock.year) - ageOf(f.players[b]!, f.clock.year) || (a < b ? -1 : 1))[0]!;
}

const rbStarter = (f: FranchiseState, t: TeamId): PlayerId | undefined => f.depthCharts[t]!.slots.RB[0];

describe('pinned players', () => {
  const f0 = smallFranchise(31), t = f0.league.teams[0]!.id, te = youngTE(f0, t);
  const pinned = pinPlayer(f0, t, te, 'RB', 0);

  it('placePinned puts him at his place, clamped to the list and its length', () => {
    expect(placePinned(['a', 'b', 'c'], 'x', 1)).toEqual(['a', 'x', 'b', 'c']);
    expect(placePinned(['a', 'x', 'b'], 'x', 0)).toEqual(['x', 'a', 'b']);
    expect(placePinned(['a', 'b', 'c'], 'x', 9, 3)).toEqual(['a', 'b', 'x']);
  });

  it('a TE pinned at RB starts there through every rebuild, and not at TE', () => {
    expect(rbStarter(f0, t)).not.toBe(te);
    const chart = autoDepthChart(pinned, t);
    expect(chart.slots.RB[0]).toBe(te);
    expect(chart.slots.Y[0]).not.toBe(te);
    const rebuilt = rebuildDepthCharts(pinned);
    expect(rbStarter(rebuilt, t)).toBe(te);
    // The package charts (derived after a rebuild, and auto-fill by hand) keep him too.
    expect(teamChart(rebuilt, t).packages.off_base.RB?.[0]).toBe(te);
    expect(teamChart(rebuilt, t).packages.off_goal.RB?.[0]).toBe(te);
    expect(teamChart(autoFill(rebuilt, t), t).packages.off_base.RB?.[0]).toBe(te);
  });

  it('roster cuts after a trade take a pinned player only when nobody else is left', () => {
    // Pin the lowest-rated man: he'd be the first cut without the pin.
    const worst = [...f0.rosters[t]!.active].sort((a, b) => overall(f0.players[a]!) - overall(f0.players[b]!) || (a < b ? -1 : 1))[0]!;
    const s = pinPlayer(f0, t, worst, f0.players[worst]!.position === 'QB' ? 'QB' : 'RB', 2);
    const limit = { ...DEFAULT_ROSTER_CONFIG, activeMax: f0.rosters[t]!.active.length - 1 };
    expect(cutsFor(f0, t, [], [], limit)).toEqual([worst]);
    expect(cutsFor(s, t, [], [], limit)).not.toContain(worst);
  });

  it('a pin at a backup place keeps that place', () => {
    const s = rebuildDepthCharts(pinPlayer(f0, t, te, 'RB', 1));
    expect(s.depthCharts[t]!.slots.RB[1]).toBe(te);
  });

  it('teams without pins rebuild exactly as before', () => {
    const other = f0.league.teams[1]!.id;
    expect(autoDepthChart(pinned, other)).toEqual(autoDepthChart(f0, other));
    expect(pinsOf(f0, t)).toEqual([]);
  });

  it('a hand move in his slot moves the pin; taking him out of the slot drops it', () => {
    const s = rebuildDepthCharts(pinned);
    const moved = placePlayer(s, t, 'off_base', 'RB', te, 1);
    expect(pinOf(moved, t, te)?.index).toBe(1);
    expect(pinOf(removeFromSlot(s, t, 'off_base', 'RB', te), t, te)).toBeUndefined();
    expect(pinOf(unpinPlayer(s, t, te), t, te)).toBeUndefined();
  });

  it('release, a move off the team or retirement clears the pin', () => {
    expect(pinOf(releasePlayer(pinned, te), t, te)).toBeUndefined();
    expect(pinsOf(dropPins(pinned, new Set([te])), t)).toEqual([]);
  });

  it('hurt, he keeps the spot but sits out the game; healed, he plays from it again', () => {
    const s = rebuildDepthCharts(pinned);
    const hurt: FranchiseState = { ...s, players: { ...s.players, [te]: { ...s.players[te]!, injury: { kind: 'knee', weeksOut: 3, severity: 'moderate' } as never } } };
    expect(rbStarter(rebuildDepthCharts(hurt), t)).toBe(te);
    // The game's lineup leaves the hurt man out (the next man up runs), and the match takes out anyone hurt in it.
    const other = f0.league.teams[1]!.id, lineup = matchLineups(hurt, t, other)![0];
    expect(lineup.slots.RB.some((p) => p.id === te)).toBe(false);
    expect(lineup.slots.RB.length).toBeGreaterThan(0);
    expect(withoutPlayers(matchLineups(s, t, other)![0], new Set([te])).slots.RB.some((p) => p.id === te)).toBe(false);
    expect(matchLineups(rebuildDepthCharts(s), t, other)![0].slots.RB[0]!.id).toBe(te);
  });

  it('survives a simmed season, its offseason and draft while the AI runs his team', { timeout: 300_000 }, () => {
    const w0 = newWorld(pinned);
    expect(rbStarter(w0.franchise, t)).toBe(te);
    let checked = 0;
    const w1 = simYear(w0, SMALL, (season) => {
      const f = weekState(w0.franchise, season);
      if (rbStarter(f, t) === te) checked++;
    });
    expect(checked).toBeGreaterThan(0);
    const f = w1.franchise;
    if (f.players[te] && f.rosters[t]!.active.includes(te)) {
      expect(pinOf(f, t, te)?.slot).toBe('RB');
      expect(rbStarter(f, t)).toBe(te);
    } else {
      // Retired or gone: his pin went with him.
      expect(pinOf(f, t, te)).toBeUndefined();
    }
  });
});
