/**
 * Run or pass is learned (`runPassSplit` in src/league/adapt/staff.ts): the engine caller's run chance plus the
 * style's lean is the prior, the staff's own film by situation moves it, a floor keeps both on the menu. Under a house
 * rule that kills the forward pass, an adaptive league stops passing within a season or two; under the standard rules
 * the split stays about where the engine caller puts it.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, yardageBand, type CustomRule } from '../../engine/src';
import { newWorld, setRules, simYears, type LeagueWorld } from '../../src/league';
import { DEFAULT_CALLER_CONFIG, runPassSplit, type TeamStaff } from '../../src/league/adapt/staff';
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

describe('the run/pass split, from the film', () => {
  const st = { ...staffOf(newWorld(smallFranchise(11), { adaptive: true })), beliefs: {} };
  const firstTen = { down: 1, distance: 10, yardsToGoal: 70 };
  const prior = Math.max(0, Math.min(1, DEFAULT_GAME_CONFIG.offenseCaller.runChance[yardageBand(firstTen.distance, DEFAULT_GAME_CONFIG)] + Math.max(-0.2, Math.min(0.2, st.style.runLean))));

  it('no film: the engine caller\'s run chance plus the style lean, exactly as before', () => {
    expect(runPassSplit(st, firstTen, DEFAULT_GAME_CONFIG)).toBe(prior);
  });
  it('a small gap is a habit, not a lesson (the dead zone)', () => {
    const s = believing(believing(st, 'run', 0), 'pass', 0.2);
    expect(runPassSplit(s, firstTen, DEFAULT_GAME_CONFIG)).toBe(prior);
  });
  it('passes that never gain: it runs, but never every snap (the floor)', () => {
    const s = believing(believing(st, 'run', 0), 'pass', -0.8);
    const r = runPassSplit(s, firstTen, DEFAULT_GAME_CONFIG);
    expect(r).toBeGreaterThan(0.9);
    expect(r).toBeLessThanOrEqual(1 - DEFAULT_CALLER_CONFIG.split.floor);
    // And the other way: runs that lose, passes that pay.
    expect(runPassSplit(believing(believing(st, 'run', -0.8), 'pass', 0.1), firstTen, DEFAULT_GAME_CONFIG)).toBeLessThan(prior / 2);
  });

  it('an adaptive league stops passing under "no forward passes", and keeps today\'s split under the standard rules', { timeout: 900_000 }, () => {
    const curve = (rules: object): number[] => {
      const out: number[] = [];
      simYears(setRules(newWorld(smallFranchise(11), { adaptive: true }), rules), 3, CFG, (x) => out.push(+passShare(x).toFixed(1)));
      return out;
    };
    const none = curve({ customRules: { list: [NO_PASS] } }), standard = curve({});
    // eslint-disable-next-line no-console
    console.log(`pass share by season: no forward passes ${none.join(' → ')}; standard ${standard.join(' → ')}`);
    // Before the split was learned, the run chance could move only ±0.2 from the engine's: about 60% passes here.
    expect(Math.max(...none.slice(1))).toBeLessThan(20);
    expect(Math.min(...none)).toBeGreaterThan(0);
    // Measured 53–54% before (the engine caller's split); learned, 54–56%. Rosters held at full size (the rookie scale
    // by league size, roster_size.test.ts) give seed 11 56 → 56 → 63; seeds 12 and 13 already gave 56–62 before that
    // change and 56–64 after, so a season may sit up to 10 off and the three seasons' mean within 8.
    for (const p of standard) expect(Math.abs(p - 54)).toBeLessThan(10);
    expect(Math.abs(standard.reduce((a, b) => a + b, 0) / standard.length - 54)).toBeLessThan(8);
  });
});
