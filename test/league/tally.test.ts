import { describe, expect, it } from 'vitest';
import type { CustomRule, SimEvent } from '../../engine/src';
import { emptyBox, tallyPlay, type LineupPlayer, type StatKey } from '../../src/franchise';
import { playGame } from '../../src/league';
import { playerInfoOf } from '../../src/league/runner';
import { simPlays } from '../../src/league/nfldata/plays';
import { playerWeeksOf } from '../../src/league/warehouse/lines';
import { smallFranchise } from './fixtures';
import { beforeEv } from '../../engine/test/before_ev';

const lp = (id: string): LineupPlayer => ({ id } as LineupPlayer);
const play = (type: 'run' | 'pass') => ({ disks: [{ id: 'o0', role: 'QB' }], call: { type } } as never);
const onField = { o0: lp('qb'), o1: lp('rb'), d1: lp('lb') };

describe('tallyPlay: scrambles, direct snaps, broken tackles', () => {
  it('a scramble is a QB carry, not a pass', () => {
    const ev = [{ type: 'scramble', qbId: 'o0', timeMs: 4000 }] as SimEvent[];
    const b = tallyPlay(emptyBox(), play('pass'), ev, onField, 'continue', 7);
    expect(b.lines['qb']).toEqual({ ra: 1, ry: 7 });
  });
  it('a direct snap is a carry by the back who took it', () => {
    const ev = [{ type: 'directSnap', toId: 'o1', timeMs: 0 }] as SimEvent[];
    const b = tallyPlay(emptyBox(), play('run'), ev, onField, 'touchdown', 3);
    expect(b.lines['rb']).toEqual({ ra: 1, ry: 3, rt: 1 });
    expect(b.lines['qb']).toBeUndefined();
  });
  it('a defender who whiffs twice is one broken tackle', () => {
    const ev = [{ type: 'handoff', toId: 'o1', timeMs: 0 }, { type: 'brokenTackle', defenderId: 'd1', timeMs: 100 }, { type: 'brokenTackle', defenderId: 'd1', timeMs: 400 }, { type: 'brokenTackle', defenderId: 'd2', timeMs: 500 }] as SimEvent[];
    expect(tallyPlay(emptyBox(), play('run'), ev, onField, 'continue', 5).lines['rb']!.bt).toBe(2);
  });
});

describe('a house rule that rules the pass incomplete (box score, play log and player lines agree)', () => {
  it('tallyPlay with the ruling: the attempt counts, nothing after the throw does', () => {
    const p = { disks: [{ id: 'o0', role: 'QB' }, { id: 'o1', role: 'WR' }], call: { type: 'pass' } } as never;
    const of = { o0: lp('qb'), o1: lp('wr'), d1: lp('cb') };
    const ev = [
      { type: 'throw', receiverId: 'o1', timeMs: 900, target: { x: 0, y: 5 }, arriveMs: 1300, style: 'touch' },
      { type: 'catch', receiverId: 'o1', timeMs: 1300, yards: 6 },
      { type: 'brokenTackle', defenderId: 'd1', timeMs: 1500 },
      { type: 'tackle', tacklerId: 'd1', carrierId: 'o1', timeMs: 1900 },
    ] as SimEvent[];
    expect(tallyPlay(emptyBox(), p, ev, of, 'firstDown', 12).lines['qb']).toEqual({ pa: 1, pc: 1, py: 12 });
    const b = tallyPlay(emptyBox(), p, ev, of, 'continue', 0, 'incomplete');
    expect(b.lines).toEqual({ qb: { pa: 1 } });
    // An interception ruled incomplete is no interception.
    const pick = [ev[0]!, { type: 'interception', defenderId: 'd1', timeMs: 1300 }] as SimEvent[];
    expect(tallyPlay(emptyBox(), p, pick, of, 'continue', 0, 'incomplete').lines).toEqual({ qb: { pa: 1 } });
  });

  // States its config (docs/decisions/switch_on_3.md): written against the engine before carriers chose by expected points and the move and tackle physics that came with it.
  it('a league game under "a forward pass: incomplete pass": no completions, receptions, yards or picks anywhere', { timeout: 120_000 }, () => beforeEv(() => {
    const f = smallFranchise();
    const [home, away] = [f.league.teams[0]!.id, f.league.teams[1]!.id];
    const rule: CustomRule = { when: [{ id: 'forwardPass' }], then: { id: 'incomplete' } };
    const r = playGame(f, home, away, 7, { engine: { customRules: { list: [rule] } }, log: true });
    const sum = (k: StatKey): number => Object.values(r.box.lines).reduce((a, l) => a + (l[k] ?? 0), 0);
    expect(sum('pa')).toBeGreaterThan(10);
    for (const k of ['pc', 'py', 'pt', 'pi', 'rc', 'cy', 'ct', 'ik'] as const) expect(sum(k)).toBe(0);
    // The play log: every thrown ball has no carrier after it (so the data app counts no completion or pick).
    const passes = simPlays(r.log!).filter((x) => x.pass && x.target !== null);
    expect(passes.length).toBeGreaterThan(10);
    expect(passes.filter((x) => x.complete || x.interception || x.carrier !== null).length).toBe(0);
    // Player lines (from the box) agree.
    const lines = playerWeeksOf({ season: 1, week: 1, home, away, box: r.box }, r.log!, playerInfoOf(f));
    expect(lines.reduce((a, l) => a + l.completions + l.receptions + l.passing_yards + l.receiving_yards, 0)).toBe(0);
    expect(lines.reduce((a, l) => a + l.attempts, 0)).toBe(sum('pa'));
  }));
});
