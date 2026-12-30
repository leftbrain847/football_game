/** What a play is up against and how well it is run (src/league/adapt/know.ts): told with the numbers a snap uses. */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG } from '../../engine/src';
import { coachingOf, franchiseOf, newWorld, startJob } from '../../src/league';
import { executionOf, executionWords, knownWord, learnedNote, pickerTag, reactionShift, reactionWords, standingOf } from '../../src/league/adapt/know';
import { compileProgram } from '../../src/league/adapt/program';
import { DEFAULT_CALLER_CONFIG, familiarityLayerOf } from '../../src/league/adapt/staff';
import { SMALL, smallFranchise } from './fixtures';

describe('what a play is up against', () => {
  it('says how much slower they react, as the snap has it', () => {
    for (const f of [0, 0.1, 0.35, 0.5, 0.8, 1]) {
      const d = familiarityLayerOf(f, DEFAULT_GAME_CONFIG).defense!.reactionDelayMs!;
      expect(d / DEFAULT_GAME_CONFIG.defense.reactionDelayMs - 1).toBeCloseTo(reactionShift(f), 2);
    }
    expect(reactionWords(0)).toBe('Defenders react 35% slower than usual');
    expect(reactionWords(1)).toBe('Defenders react 35% faster than usual');
    expect(reactionWords(0.5)).toBe('Defenders react as usual');
    expect([0, 0.4, 0.5, 0.6, 0.9].map(knownWord)).toEqual(['Surprise', 'New to them', 'Even', 'Known', 'Solved']);
    expect([0, 0.5, 0.6, 0.9].map((f) => pickerTag(f)?.word ?? null)).toEqual(['Surprise', null, null, 'Solved']);
  });

  it('says how a new pass is run, as the routes are laid, and claims nothing for a run', () => {
    const w = newWorld(smallFranchise(11), { adaptive: true }), book = Object.values(w.adapt!.staffs)[0]!.book;
    const pass = book.find((e) => e.program.kind === 'pass')!.program, run = book.find((e) => e.program.kind === 'run')!.program;
    const x = executionOf({ program: pass, mastery: 0.5 }), cfg = DEFAULT_CALLER_CONFIG.mastery;
    const speeds = (m: number): number[] => ((compileProgram(pass, m, 7, cfg).routes as { entries: { id: string; waypoints: { speed?: number }[] }[] }).entries).filter((r) => r.id.startsWith(`${pass.id}#`)).flatMap((r) => r.waypoints.map((p) => p.speed ?? 1));
    const now = speeds(0.5), full = speeds(1);
    now.forEach((v, i) => expect(v / full[i]!).toBeCloseTo(1 - x.pass!.slower, 1));
    expect(x.pass!.slower).toBeCloseTo(0.05, 5);
    expect(executionWords(x)).toContain('Routes run 5% slow and turn about 0.6 yards off');
    expect(learnedNote({ program: pass, mastery: 0.5 })).toBe('50% learned');
    expect(learnedNote({ program: pass, mastery: 1 })).toBe('');
    // A run compiles to the very same layer however new it is.
    expect(compileProgram(run, 0.2, 7, cfg)).toEqual(compileProgram(run, 1, 7, cfg));
    expect(executionOf({ program: run, mastery: 0.2 }).pass).toBeNull();
    expect(learnedNote({ program: run, mastery: 0.2 })).toBe('');
  });

  it('agrees with what a league game reads for its next snap', () => {
    const f0 = smallFranchise(11), me = f0.league.teams[0]!.id, w0 = newWorld({ ...f0, userTeamId: me }, { adaptive: true });
    // Film from a season before, so the numbers aren't all the standard book's.
    const seen = Object.fromEntries(Object.entries(w0.adapt!.staffs).map(([t, s], i) => [t, { ...s, beliefs: { 'base.slants': [100 * (i + 1), 0] as [number, number] } }]));
    const w = { ...w0, adapt: { ...w0.adapt!, staffs: seen } }, state = franchiseOf(w, me);
    const s = standingOf(state, 'base.slants')!, opp = f0.league.teams[3]!.id;
    const run = startJob({ franchise: state, game: SMALL.game, coaching: coachingOf(w)! }, { home: me, away: opp, seed: 5, injuries: [] });
    expect(run.knows(0, 'base.slants')).toBeCloseTo(s.defenses.find((d) => d.team === opp)!.known, 10);
    expect(s.defenses.some((d) => d.team === me)).toBe(false);
    expect(s.mine!.known).toBe(1);
  });
});
