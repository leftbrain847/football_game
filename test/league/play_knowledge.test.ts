/** What a play is up against and how well it is run (src/league/adapt/know.ts): told with the numbers a snap uses. */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG } from '../../engine/src';
import { coachingOf, franchiseOf, newWorld, startJob } from '../../src/league';
import { executionOf, executionWords, knownWord, learnedNote, pickerTag, reactionShift, reactionWords, standingOf } from '../../src/league/adapt/know';
import { emptyTape } from '../../src/league/match';
import { DEFAULT_DIFFICULTY, edgeOf } from '../../src/game/difficulty';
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
    expect([0, 0.35, 0.5, 0.65, 0.9].map(knownWord)).toEqual(['Surprise', 'New to them', 'Even', 'Known', 'Solved']);
    expect([0, 0.5, 0.6, 0.9].map((f) => pickerTag(f)?.word ?? null)).toEqual(['Surprise', null, null, 'Solved']);
    // A level that sets their reactions itself: nothing is claimed.
    for (const l of DEFAULT_DIFFICULTY.levels) expect(pickerTag(0, edgeOf({ run: l.id, pass: l.id }, 'pass', 'offense'))?.word ?? null).toBe(l.id === 'allPro' ? 'Surprise' : null);
  });

  it('says how a new pass is run, as the routes are laid, and claims nothing for a run', () => {
    const w = newWorld(smallFranchise(11), { adaptive: true }), book = Object.values(w.adapt!.staffs)[0]!.book;
    const pass = book.find((e) => e.program.kind === 'pass')!.program, run = book.find((e) => e.program.kind === 'run')!.program;
    const x = executionOf({ program: pass, mastery: 0.5 }), cfg = DEFAULT_CALLER_CONFIG.mastery;
    const speeds = (m: number): number[] => ((compileProgram(pass, m, 7, cfg).routes as { entries: { id: string; waypoints: { speed?: number }[] }[] }).entries).filter((r) => r.id.startsWith(`${pass.id}#`)).flatMap((r) => r.waypoints.map((p) => p.speed ?? 1));
    const now = speeds(0.5), full = speeds(1);
    // Speeds are kept to a hundredth.
    now.forEach((v, i) => expect(Math.abs(v - full[i]! * (1 - x.pass!.slower))).toBeLessThan(0.0051));
    // The turns' average miss, over many snaps.
    const points = (m: number, seed: number): { dx: number; dy: number }[] => (compileProgram(pass, m, seed, cfg).routes as { entries: { id: string; waypoints: { dx: number; dy: number }[] }[] }).entries.filter((r) => r.id.startsWith(`${pass.id}#`)).flatMap((r) => r.waypoints);
    let miss = 0, n = 0;
    for (let seed = 0; seed < 400; seed++) { const a = points(0.5, seed), b = points(1, seed); a.forEach((p, i) => { miss += Math.hypot(p.dx - b[i]!.dx, p.dy - b[i]!.dy); n++; }); }
    expect(Math.abs(miss / n / x.pass!.offYds - 1)).toBeLessThan(0.05);
    expect(x.pass!.slower).toBeCloseTo(0.05, 5);
    expect(executionWords(x)).toContain('Routes run 5% slow and turn about 0.8 yards off');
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
    // The same from the away side, and with this season's film on top.
    const away = startJob({ franchise: state, game: SMALL.game, coaching: coachingOf(w)! }, { home: opp, away: me, seed: 5, injuries: [] });
    expect(away.knows(1, 'base.slants')).toBe(run.knows(0, 'base.slants'));
    const line = [240, 0, 0, 0, 0, 0] as never, film = { ...emptyTape(), plays: { 'base.slants': line } };
    const later = startJob({ franchise: state, game: SMALL.game, coaching: coachingOf(w)!, film }, { home: me, away: opp, seed: 5, injuries: [] });
    expect(later.knows(0, 'base.slants')).toBeCloseTo(standingOf(state, 'base.slants', film)!.defenses.find((d) => d.team === opp)!.known, 10);
    expect(later.knows(0, 'base.slants')).toBeGreaterThan(run.knows(0, 'base.slants')!);
    expect(s.defenses.some((d) => d.team === me)).toBe(false);
    expect(s.mine!.known).toBe(1);
  });

  it('says nothing in a league without staffs', () => {
    const f = smallFranchise(11), w = newWorld(f), me = f.league.teams[0]!.id;
    expect(standingOf(franchiseOf(w, me), 'base.slants')).toBeNull();
    expect(startJob({ franchise: f, game: SMALL.game }, { home: me, away: f.league.teams[1]!.id, seed: 5, injuries: [] }).knows(0, 'base.slants')).toBeNull();
    expect(standingOf(franchiseOf(newWorld(f, { adaptive: true }), null), 'base.slants')!.mine).toBeNull();
  });
});
