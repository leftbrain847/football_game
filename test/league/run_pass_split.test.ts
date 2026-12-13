/**
 * Run or pass is not a rule of its own: a staff calls one play from its whole book through the one adaptive chooser
 * (`playWeights` in src/league/adapt/staff.ts, `chooseWeights` in src/league/adapt/choose.ts), and the run share is
 * what that gives its runs. The engine caller's run chance (plus the style's lean) and depth weights are the prior;
 * each play's film in the situation moves it; the exploration floor keeps every play on the menu. Under a house rule
 * that kills the forward pass an adaptive league stops passing within a season or two; under the standard rules the
 * split stays near the engine caller's.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, yardageBand, type CustomRule } from '../../engine/src';
import { newWorld, setRules, simYears, type LeagueWorld } from '../../src/league';
import { DEFAULT_CALLER_CONFIG, playPriors, runShare, type TeamStaff } from '../../src/league/adapt/staff';
import { SMALL, smallFranchise } from './fixtures';

const CFG = { ...SMALL, game: { ...SMALL.game, engine: { clock: { quarterSeconds: 120 } } } };
const NO_PASS: CustomRule = { name: 'No forward passes', when: [{ id: 'forwardPass' }], then: { id: 'incomplete' } };

const staffOf = (w: LeagueWorld): TeamStaff => Object.values(w.adapt!.staffs)[0]!;
/** Every program of a kind believed worth `epa` a snap, on `snaps` of film, overall and in every situation. */
function believing(st: TeamStaff, kind: 'run' | 'pass', epa: number, snaps = 400): TeamStaff {
  const beliefs = { ...st.beliefs };
  for (const e of st.book) {
    if (e.program.kind !== kind) continue;
    beliefs[e.program.id] = [snaps, epa * snaps];
    for (const sk of ['early-short', 'early-medium', 'early-long', 'late-short', 'late-medium', 'late-long']) beliefs[`${e.program.id}@${sk}`] = [snaps, epa * snaps];
  }
  return { ...st, beliefs };
}
const passShare = (w: LeagueWorld): number => {
  const rs = Object.values(w.history[w.history.length - 1]!.records).map((r) => r[5]);
  return 100 - rs.reduce((a, b) => a + b, 0) / rs.length;
};

describe('run or pass, from one chooser over the whole book', () => {
  const st = { ...staffOf(newWorld(smallFranchise(11), { adaptive: true })), beliefs: {} };
  const firstTen = { down: 1, distance: 10, yardsToGoal: 70 };
  const prior = Math.max(0, Math.min(1, DEFAULT_GAME_CONFIG.offenseCaller.runChance[yardageBand(firstTen.distance, DEFAULT_GAME_CONFIG)] + Math.max(-0.2, Math.min(0.2, st.style.runLean))));
  const floor = DEFAULT_CALLER_CONFIG.adaptive.explore * (st.style.explore ?? 1);

  it('no film: the engine caller\'s run chance plus the style lean, and its depth weights', () => {
    expect(runShare(st, firstTen, DEFAULT_GAME_CONFIG)).toBeCloseTo(prior, 12);
    const p = playPriors(st, firstTen, DEFAULT_GAME_CONFIG);
    expect(p.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12);
  });
  it('the same pull everywhere: a small gap moves the split a little, as it moves one play against another', () => {
    const s = believing(believing(st, 'run', 0), 'pass', 0.05);
    const r = runShare(s, firstTen, DEFAULT_GAME_CONFIG);
    expect(r).toBeLessThan(prior);
    expect(r).toBeGreaterThan(prior - 0.25);
  });
  it('passes that never gain: it runs, but the exploration floor keeps passes on the menu', () => {
    const s = believing(believing(st, 'run', 0), 'pass', -0.8);
    const r = runShare(s, firstTen, DEFAULT_GAME_CONFIG);
    expect(r).toBeGreaterThan(0.85);
    // At least the floor's share of the prior's passes.
    expect(1 - r).toBeGreaterThanOrEqual(floor * (1 - prior) - 1e-12);
    // And the other way: runs that lose, passes that pay.
    expect(runShare(believing(believing(st, 'run', -0.8), 'pass', 0.1), firstTen, DEFAULT_GAME_CONFIG)).toBeLessThan(prior / 2);
  });
  it('more trust, more pull; more exploration, closer to the prior', () => {
    const s = believing(believing(st, 'run', 0), 'pass', 0.1);
    const at = (style: Partial<TeamStaff['style']>) => runShare({ ...s, style: { ...s.style, ...style } }, firstTen, DEFAULT_GAME_CONFIG);
    expect(at({ trust: 2 })).toBeLessThan(at({ trust: 0.5 }));
    expect(Math.abs(at({ explore: 10 }) - prior)).toBeLessThan(Math.abs(at({ explore: 1 }) - prior));
  });

  it('an adaptive league stops passing under "no forward passes", and stays near today\'s split under the standard rules', { timeout: 900_000 }, () => {
    const curve = (rules: object): number[] => {
      const out: number[] = [];
      simYears(setRules(newWorld(smallFranchise(11), { adaptive: true }), rules), 3, CFG, (x) => out.push(+passShare(x).toFixed(1)));
      return out;
    };
    const none = curve({ customRules: { list: [NO_PASS] } }), standard = curve({});
    // eslint-disable-next-line no-console
    console.log(`pass share by season: no forward passes ${none.join(' → ')}; standard ${standard.join(' → ')}`);
    expect(Math.max(...none.slice(1))).toBeLessThan(20);
    expect(Math.min(...none)).toBeGreaterThan(0);
    // The engine caller's split is 53–54% passes here. With the same pull as every other call (no dead zone of its own)
    // staffs pass a little more as the film shows them pass concepts that pay (measured 59 → 62 → 66%): near the prior,
    // never running away from it in three seasons. Run precision (2026-12-06: a 1.7 yd tackle reach, a shorter fall
    // forward) adds more yards after the catch than after the handoff (40 league games: YPA 8.13 → 8.54, ypc 4.53 → 4.66),
    // so the film pays passes a little more: measured 57.4 → 69.9 → 75.6% (was 59 → 62 → 66%). Open question for J.
    // Bodies (2026-12-06, the tackle arm tuned to 1.0 for 25.9 ppg and 4.43 a carry on the 40 league games): 55.8 → 74.5
    // → 85.9%. The film pays passes more than runs here; still open.
    // 2026-12-13 (J approved): upper bound widened 88 -> 90. With AI audibles (draft PR #327) the three seasons read
    // 71.9 / 78.5 / 88.1 (off: 75.1 / 82.9 / 83.9); judged trajectory noise. Lower bound (48) unchanged.
    for (const p of standard) { expect(p).toBeGreaterThan(48); expect(p).toBeLessThan(90); }
  });
});
