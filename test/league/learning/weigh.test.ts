/** How hard a defense acts on what it knows (src/league/learning/weigh.ts). */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG } from '../../../engine/src';
import { baseBook } from '../../../src/league/adapt/program';
import { DEFAULT_WEIGH } from '../../../src/league/learning/weigh';
import { callCounter, callKey, counterMemo, playWeights, type TeamStaff } from '../../../src/league/adapt/staff';
import { fullLearning, type LeagueLearning } from '../../../src/league/learning/config';

const sit = { down: 1, distance: 10, yardsToGoal: 60 };
const staff = (defense: TeamStaff['defense'], l?: LeagueLearning): TeamStaff => ({
  teamId: 't', style: { runLean: 0, trust: 1, curiosity: 0, copycat: 0 }, book: [], beliefs: {}, defense,
  ...(l ? { learning: { config: fullLearning({ system: 'new', matrix: { enabled: false }, borrow: { enabled: false }, ...l }), plays: {} } } : {}),
} as TeamStaff);
/** Share of 2,000 calls that are this one. */
const share = (s: TeamStaff, call: string): number => { const memo = counterMemo(); let n = 0; for (let k = 0; k < 2000; k++) if (callKey(callCounter(s, sit, DEFAULT_GAME_CONFIG, {}, { p: 10 }, k * 7919, undefined, memo)) === call) n++; return n / 2000; };
/** Plenty of film: one call holds the play, the others don't. */
const clear = { 'poach+0|p': [500, -100], 'cover3+0|p': [500, 100], 'zone+0|p': [500, 100] } as TeamStaff['defense'];

describe('an offense on the new system', () => {
  const book = baseBook().filter((p) => p.kind === 'pass').slice(0, 3).map((program) => ({ program, mastery: 1, since: 0, origin: 'base' as const })), [best, other] = [book[0]!.program.id, book[1]!.program.id];
  const team = (l?: LeagueLearning): TeamStaff => ({ ...staff({}, l), book, beliefs: { [best]: [500, 100], [other]: [500, 0], [book[2]!.program.id]: [500, 0] } }), runs = (s: TeamStaff): number => playWeights(s, sit, DEFAULT_GAME_CONFIG)[0]!;
  it('weighs its plays as classic does until the switch is on, then leans on the better one harder', () => {
    expect(runs(team({}))).toBe(runs(team()));
    DEFAULT_WEIGH.offense = true;
    try {
      expect(runs(team({}))).toBeGreaterThan(1.3 * runs(team()));
      expect(runs(team({ weigh: { enabled: false } }))).toBe(runs(team()));
    } finally { DEFAULT_WEIGH.offense = false; }
  });
});

describe('a defense on the new system', () => {
  it('makes the call its film likes far more often', () => { expect(share(staff(clear, {}), 'poach+0')).toBeGreaterThan(1.5 * share(staff(clear), 'poach+0')); });
  it('is not turned round by a few snaps in one situation, as classic is', () => {
    const lucky = { ...clear, 'cover3+0@early-long': [30, -24] } as TeamStaff['defense'];
    expect(share(staff(lucky), 'cover3+0')).toBeGreaterThan(share(staff(lucky), 'poach+0'));
    expect(share(staff(lucky, {}), 'poach+0')).toBeGreaterThan(share(staff(lucky, {}), 'cover3+0'));
  });
  it('still tries every call now and then', () => { expect(share(staff(clear, {}), 'zone+0')).toBeGreaterThan(0); });
  it('with this part off, calls as classic does', () => { const off = staff(clear, { weigh: { enabled: false } }); for (const c of ['poach+0', 'cover3+0', 'man+1']) expect(share(off, c)).toBe(share(staff(clear), c)); });
});
