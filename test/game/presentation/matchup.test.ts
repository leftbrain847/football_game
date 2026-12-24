import { describe, expect, it } from 'vitest';
import { generateFranchise, lineupFor, packagedLineupOf, shortName, toEngineRatings, type ChartSlot, type LineupPlayer, type TeamLineup } from '../../../src/franchise';
import type { Position } from '../../../src/franchise/positions';
import { baselineRatings } from '../../../src/franchise/ratings';
import { emptyBox, type GameBox, type StatLine } from '../../../src/franchise/career/stats';
import { DEFAULT_MATCHUP, keyMatchup, type MatchupInput } from '../../../src/game/presentation/matchup';

const F = generateFranchise(11);
const [T0, T1] = [F.league.teams[0]!.id, F.league.teams[1]!.id];
const G0 = packagedLineupOf(F, T0), G1 = packagedLineupOf(F, T1);

const PAIRED: [ChartSlot, Position][] = [['X', 'WR'], ['Z', 'WR'], ['CB1', 'CB'], ['LT', 'OT'], ['RT', 'OT'], ['LE', 'DE'], ['RE', 'DE'], ['RB', 'RB'], ['MLB', 'LB'], ['Y', 'TE'], ['SS', 'S']];

/** A generated lineup with every paired man made a league-average starter (overall 70), then `set` on top. */
function team(base: TeamLineup, set: Partial<Record<ChartSlot, { ratings?: Record<string, number>; overall?: number; lastName?: string }>> = {}): TeamLineup {
  const slots = { ...base.slots };
  for (const [slot, pos] of PAIRED) {
    const s = set[slot], p = base.slots[slot][0]!;
    const one: LineupPlayer = { ...p, overall: s?.overall ?? 70, ratings: toEngineRatings(pos, { ...baselineRatings(pos), ...s?.ratings }), ...(s?.lastName ? { lastName: s.lastName } : {}) };
    slots[slot] = [one];
  }
  return { ...base, slots };
}
const A = team(G0), B = team(G1);
const input = (over: Partial<MatchupInput> = {}): MatchupInput => ({ lineups: [A, B], offense: 0, box: emptyBox(), shown: [], ...over });
const boxOf = (id: string, line: StatLine): GameBox => ({ lines: { [id]: line }, scores: [] });

describe('each kind', () => {
  it('receiver v their top corner: card numbers, no claim he covers him', () => {
    const c = keyMatchup(input({ lineups: [team(G0, { X: { ratings: { speed: 99 } } }), B] }))!;
    expect(c.kind).toBe('receiverCorner');
    expect(c.rating).toBe('speed');
    expect([c.offense.value, c.defense.value, c.edge]).toEqual([99, 91, 'offense']);
    expect(c.offense.name).toBe(shortName(A.slots.X[0]!));
    expect(c.defense.id).toBe(B.slots.CB1[0]!.id);
    expect(c.sentence).toBe(`${A.slots.X[0]!.lastName} has the speed on their top corner: look deep`);
  });

  it('edge v the tackle across from him: LE on LT, RE on RT', () => {
    const c = keyMatchup(input({ lineups: [A, team(G1, { LE: { ratings: { passRush: 96 } } })] }))!;
    expect([c.kind, c.offense.id, c.defense.id]).toEqual(['edgeTackle', A.slots.LT[0]!.id, B.slots.LE[0]!.id]);
    expect([c.offense.value, c.defense.value, c.edge]).toEqual([80, 96, 'defense']);
    expect(c.sentence).toContain('get the ball out fast');
    const r = keyMatchup(input({ lineups: [A, team(G1, { RE: { ratings: { passRush: 96 } } })] }))!;
    expect([r.offense.id, r.defense.id]).toEqual([A.slots.RT[0]!.id, B.slots.RE[0]!.id]);
  });

  it('back v linebacker, on his moves', () => {
    const c = keyMatchup(input({ lineups: [team(G0, { RB: { ratings: { elusiveness: 97 } } }), B] }))!;
    expect([c.kind, c.rating, c.edge, c.offense.value, c.defense.value]).toEqual(['backLinebacker', 'moves', 'offense', 97, 80]);
  });

  it('tight end v strong safety, at the catch', () => {
    const c = keyMatchup(input({ lineups: [team(G0, { Y: { ratings: { hands: 90 } } }), B] }))!;
    expect([c.kind, c.rating, c.edge, c.offense.value, c.defense.value]).toEqual(['tightEndSafety', 'hands', 'offense', 90, 74]);
  });
});

describe('both sides of the ball', () => {
  const fast = team(G1, { X: { ratings: { speed: 99 } } });

  it('their man with the edge reads as defending', () => {
    const c = keyMatchup(input({ lineups: [A, fast], offense: 1 }))!;
    expect([c.offense.team, c.defense.team]).toEqual([1, 0]);
    expect(c.sentence).toBe(`${fast.slots.X[0]!.lastName} has the speed on your top corner: keep help deep`);
  });

  it('your corner with the edge reads right from each side', () => {
    const corner = team(G0, { CB1: { ratings: { speed: 99 } } }), slow = { X: { ratings: { speed: 80 } }, Z: { ratings: { speed: 85 } } };
    const d = keyMatchup(input({ lineups: [corner, team(G1, slow)], offense: 1 }))!;
    expect(d.sentence).toMatch(/^Your top corner has the speed on .*: less need for deep help$/);
    const a = keyMatchup(input({ lineups: [team(G0, slow), team(G1, { CB1: { ratings: { speed: 99 } } })] }))!;
    expect(a.sentence).toMatch(/^Their top corner has the speed on .*: don't count on deep balls$/);
  });
});

describe('what counts', () => {
  it('is null for average men, and under the bar', () => {
    expect(keyMatchup(input())).toBeNull();
    expect(keyMatchup(input({ lineups: [team(G0, { X: { ratings: { speed: 98 } } }), B] }))).toBeNull();
    const strict = { ...DEFAULT_MATCHUP, minScore: 50 };
    expect(keyMatchup(input({ lineups: [team(G0, { X: { ratings: { speed: 99 } } }), B] }), strict)).toBeNull();
  });

  it('never claims an edge the engine does not give', () => {
    // The corner's card speed is 9 higher than the receiver's, but he is only just over his position's average:
    // a WR's role is faster on the field (10 v 9.8 yds/s), so the sim would have the receiver ahead.
    const c = keyMatchup(input({ lineups: [team(G0, { X: { ratings: { speed: 83 } }, Z: { ratings: { speed: 89 } } }), team(G1, { CB1: { ratings: { speed: 92 } } })] }));
    expect(c?.sentence ?? '').not.toContain('speed');
    const average = keyMatchup(input({ lineups: [A, team(G1, { CB1: { ratings: { speed: 97 } } })] }));
    expect(average).toBeNull();
  });

  it('two stars meeting show with no edge, and say so', () => {
    const c = keyMatchup(input({ lineups: [team(G0, { Z: { overall: 90, lastName: 'Quillfeather' } }), team(G1, { CB1: { overall: 92 } })] }))!;
    expect([c.kind, c.edge]).toEqual(['receiverCorner', null]);
    expect(c.sentence).toContain('Quillfeather meets');
    expect(c.sentence).toContain('two stars');
    expect(keyMatchup(input({ lineups: [team(G0, { Z: { overall: 90 } }), B] }))).toBeNull();
  });

  it('a big day by the box shows, with his line', () => {
    const rb = A.slots.RB[0]!;
    const c = keyMatchup(input({ box: boxOf(rb.id, { ra: 12, ry: 88 }) }))!;
    expect([c.kind, c.offense.today, c.defense.today]).toEqual(['backLinebacker', '12 car 88 yds', null]);
    expect(c.sentence).toBe(`${rb.lastName} is having a big day: keep going to him`);
    const e = B.slots.RE[0]!;
    const d = keyMatchup(input({ box: boxOf(e.id, { sk: 2, tk: 3 }) }))!;
    expect(d.defense.today).toBe('3 tkl 2 sk');
    expect(d.sentence).toBe(`${e.lastName} is having a big day: attack somewhere else`);
  });

  it('the bigger gap wins', () => {
    const c = keyMatchup(input({ lineups: [team(G0, { X: { ratings: { speed: 99 } }, RB: { ratings: { elusiveness: 98 } } }), B] }))!;
    expect(c.kind).toBe('backLinebacker');
  });
});

describe('repeats, gaps in the roster, ties', () => {
  const two = team(G0, { X: { ratings: { speed: 99 } }, Y: { ratings: { hands: 90 } } });

  it('never shows the same two again, then runs out', () => {
    const shown: string[] = [];
    for (;;) {
      const c = keyMatchup(input({ lineups: [two, B], shown }));
      if (!c) break;
      expect(shown).not.toContain(c.key);
      shown.push(c.key);
    }
    expect(shown.map((k) => k.split(':')[0])).toEqual(['tightEndSafety', 'receiverCorner']);
  });

  it('skips a pairing with a man missing; an empty team gives null', () => {
    const noSafety = { ...B, slots: { ...B.slots, SS: [] } };
    expect(keyMatchup(input({ lineups: [two, noSafety] }))!.kind).toBe('receiverCorner');
    const none = { ...B, slots: Object.fromEntries(Object.keys(B.slots).map((s) => [s, []])) as unknown as TeamLineup['slots'] };
    expect(keyMatchup(input({ lineups: [two, none] }))).toBeNull();
    expect(keyMatchup(input({ lineups: [none, B] }))).toBeNull();
  });

  it('breaks ties by kind order, then id, whatever order the pairings come in', () => {
    const tied = team(G0, { X: { ratings: { speed: 99 } }, Z: { ratings: { speed: 99 } }, RB: { ratings: { elusiveness: 88 } } });
    const c = keyMatchup(input({ lineups: [tied, B] }))!;
    expect(c.offense.id).toBe([tied.slots.X[0]!.id, tied.slots.Z[0]!.id].sort()[0]);
    const flipped = { ...DEFAULT_MATCHUP, pairings: [...DEFAULT_MATCHUP.pairings].reverse() };
    expect(keyMatchup(input({ lineups: [tied, B] }), flipped)).toEqual(c);
  });

  it('is deterministic and changes nothing, for generated lineups on either side', () => {
    const sit = { down: 1, distance: 10, yardsToGoal: 70 };
    for (const offense of [0, 1] as const) {
      const lineups = [lineupFor(G0, offense === 0 ? 'offense' : 'defense', sit, 'nickel'), lineupFor(G1, offense === 1 ? 'offense' : 'defense', sit, 'nickel')] as const;
      const i = input({ lineups, offense }), before = JSON.stringify(i);
      expect(keyMatchup(i)).toEqual(keyMatchup(i));
      expect(JSON.stringify(i)).toBe(before);
    }
  });
});
