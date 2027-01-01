/** A defense leans harder on what its calls are worth once they have been tried (src/league/learning/trust.ts). */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, deepMerge } from '../../../engine/src';
import { DEFAULT_ADAPTIVE_CONFIG as A, type Belief } from '../../../src/league/adapt/choose';
import { callCounter, counterMemo, type TeamStaff } from '../../../src/league/adapt/staff';
import { fullLearning, type LeagueLearning } from '../../../src/league/learning/config';
import type { LearningNow } from '../../../src/league/learning/state';
import { DEFAULT_TRUST, callTrust } from '../../../src/league/learning/trust';

const now = (l: LeagueLearning, tried = true): LearningNow => ({
  config: fullLearning({ system: 'new', ...l }), plays: { p: { kind: 'dropback', group: '1-1-3' } },
  ...(tried ? { matrix: { v: 1, table: { rules: '', year: 1, calls: ['poach+0', 'zone+0'], plays: { p: [0, 0] }, findings: [], made: { snaps: 0, weighed: 0, lineups: '', mastery: 0, familiarity: 0 } } } } : {}),
});
const on = { trust: { enabled: true } };

describe('how hard a defense goes by what it knows', () => {
  it('harder once its calls were tried', () => {
    expect(callTrust(now(on), A)).toEqual({ ...A, ...DEFAULT_TRUST });
    expect(DEFAULT_TRUST.perEpa).toBeGreaterThan(A.perEpa);
  });
  it('as ever on classic, with the part off, and with nothing tried', () => {
    for (const n of [undefined, now({}), now(on, false), now({ ...on, matrix: { enabled: false } })]) expect(callTrust(n, A)).toBe(A);
  });
  it('so it makes its best call more often, and still not always', () => {
    const film: Record<string, Belief> = { 'poach+0|p': [400, 40], 'zone+0|p': [400, 120], 'cover3+0|p': [400, 120] }, base = deepMerge(DEFAULT_GAME_CONFIG, {});
    const poach = (learning: LearningNow): number => {
      const st: TeamStaff = { teamId: 't', style: { runLean: 0, trust: 1, curiosity: 0, copycat: 0 }, book: [], beliefs: { p: [400, 90] }, defense: film, learning }, memo = counterMemo();
      let n = 0; for (let s = 0; s < 800; s++) if (callCounter(st, { down: 1, distance: 10, yardsToGoal: 60 }, base, {}, { p: 50 }, s * 7919, undefined, memo).coverage === 'poach') n++; return n / 800;
    };
    expect(poach(now(on))).toBeGreaterThan(1.3 * poach(now({})));
    expect(poach(now(on))).toBeLessThan(0.95);
  });
});
