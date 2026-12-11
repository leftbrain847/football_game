/**
 * Coaches flip plays (src/league/adapt/flip.ts, docs/decisions/ai_flip.md): an adaptive offense picks the side of its
 * call through the one chooser, its film the snap's EPA by situation (run or pass × where the drawn strength points),
 * logged as the mirror layer so the row replays. Always on (J, 2026-12-11): a standard league's engine caller flips at
 * the prior.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, ballX, type GameConfig } from '../../engine/src';
import { COL, coachingOf, newSeason, newWorld, playJob, replayPlay, simYears, startJob, stateCheck, stepSnap, weekJobs, type GameContext } from '../../src/league';
import { AI_FLIP, DEFAULT_FLIP_CONFIG, FLIP_DECISION, callFlip, callFlipPrior, flipKey, flipShare, flipSituation, strengthSide } from '../../src/league/adapt/flip';
import { compileProgram } from '../../src/league/adapt/program';
import type { TeamStaff } from '../../src/league/adapt/staff';
import { smallFranchise } from './fixtures';
import { TINY, adaptedWorld, fingerprint } from './stepper_fixtures';

const base = DEFAULT_GAME_CONFIG as GameConfig;
const mid = ballX(base.sport), hash = base.sport.field.hashFromCenterYds;

/** A game context of the adaptive fixture league. */
function ctxOf(): { ctx: GameContext; jobs: ReturnType<typeof weekJobs> } {
  const w = adaptedWorld(), c = coachingOf(w)!;
  const s = newSeason(w.franchise, TINY);
  return { ctx: { franchise: w.franchise, game: TINY.game, coaching: c, film: s.tape, log: true }, jobs: weekJobs(w.franchise, s) };
}

describe('always on', () => {
  it('an adaptive league\'s staffs learn from flip film over a season', { timeout: 180_000 }, () => {
    const on = simYears(newWorld(smallFranchise(11), { adaptive: true }), 1, TINY);
    expect(Object.keys(Object.values(on.adapt!.staffs)[0]!.decisions ?? {}).some((k) => k.startsWith(`${FLIP_DECISION}@`))).toBe(true);
  });

  it('a standard league (the engine\'s caller, no staff) flips at the prior, and its flipped rows replay', { timeout: 180_000 }, () => {
    const f = smallFranchise(11), t = f.league.teams.map((x) => x.id);
    const ctx: GameContext = { franchise: f, game: TINY.game, log: true };
    const job = { home: t[0]!, away: t[1]!, seed: 3, injuries: [] };
    const a = playJob(ctx, job);
    expect(fingerprint(playJob(ctx, job))).toBe(fingerprint(a));
    const wh = a.log!, mirror = JSON.stringify(AI_FLIP);
    const snaps = wh.plays.map((_, i) => i).filter((i) => wh.plays[i]![COL.kind] === 0);
    const flipped = snaps.filter((i) => wh.plays[i]![COL.layer]! >= 0 && wh.layers[wh.plays[i]![COL.layer]!]!.includes(mirror));
    expect(flipped.length).toBeGreaterThan(0);
    expect(flipped.length).toBeLessThan(snaps.length);
    for (const i of flipped) expect(stateCheck(replayPlay(wh, i).state)).toBe(wh.plays[i]![COL.check]);
    // No staff: no flip film.
    expect(Object.keys(a.tape.decisions ?? {}).some((k) => k.startsWith(`${FLIP_DECISION}@`))).toBe(false);
  });

  it('the prior draw follows the prior', () => {
    let n = 0;
    for (let s = 1; s <= 4000; s++) if (callFlipPrior(s * 7919)) n++;
    expect(Math.abs(n / 4000 - DEFAULT_FLIP_CONFIG.prior)).toBeLessThan(0.03);
  });
});

describe('where the strength points', () => {
  it('a play drawn strong right is to the field from the left hash, to the boundary from the right, neither in the middle', () => {
    const w = adaptedWorld(), staff = Object.values(w.adapt!.staffs)[0]!;
    const e = staff.book.find((x) => x.program.id.startsWith('base.') && x.program.kind === 'run')!;
    const layer = compileProgram(e.program, 1, 1);
    const left = strengthSide(base, layer, mid - hash, 70), right = strengthSide(base, layer, mid + hash, 70);
    expect(new Set([left, right])).toEqual(new Set(['field', 'bound']));
    expect(strengthSide(base, layer, mid, 70)).toBe('mid');
  });
});

describe('the side is learned', () => {
  const staffWith = (film: TeamStaff['decisions']): TeamStaff => ({ ...Object.values(adaptedWorld().adapt!.staffs)[0]!, decisions: film });

  it('with no film the flip share is the prior; film that says flipping pays raises it, and the draws follow the share', () => {
    const sit = flipSituation('run', 'bound');
    const none = staffWith({});
    expect(flipShare(none, sit)).toBeCloseTo(DEFAULT_FLIP_CONFIG.prior, 10);
    const pays = staffWith({ [flipKey(sit, 'flip')]: [200, 200 * 0.4], [flipKey(sit, 'keep')]: [200, 200 * -0.1] });
    const share = flipShare(pays, sit);
    expect(share).toBeGreaterThan(DEFAULT_FLIP_CONFIG.prior + 0.2);
    // Another situation's film doesn't move this one.
    expect(flipShare(pays, flipSituation('pass', 'bound'))).toBeCloseTo(DEFAULT_FLIP_CONFIG.prior, 10);
    // The draws: callFlip in that situation (a base run from the right hash: strength to the boundary).
    const e = pays.book.find((x) => x.program.id.startsWith('base.') && x.program.kind === 'run')!;
    const layer = compileProgram(e.program, 1, 1);
    const spot = strengthSide(base, layer, mid + hash, 70) === 'bound' ? mid + hash : mid - hash;
    let flips = 0;
    const N = 2000;
    for (let s = 1; s <= N; s++) {
      const f = callFlip(pays, 'run', base, layer, spot, 70, s * 7919);
      expect(f.sit).toBe(sit);
      if (f.option === 'flip') { flips++; expect(f.layer).toEqual(AI_FLIP); } else expect(f.layer).toBeNull();
    }
    expect(Math.abs(flips / N - share)).toBeLessThan(0.04);
  });
});

describe('a game with the rule on', () => {
  it('flips some snaps, logs each as the mirror layer, every flipped row replays bit for bit, and the game replays exactly', () => {
    const { ctx, jobs } = ctxOf(), j = jobs[0]!;
    const a = playJob(ctx, j);
    expect(fingerprint(playJob(ctx, j))).toBe(fingerprint(a));
    const wh = a.log!;
    const mirror = JSON.stringify(AI_FLIP);
    const flipped = wh.plays.map((_, i) => i).filter((i) => wh.plays[i]![COL.kind] === 0 && wh.plays[i]![COL.layer]! >= 0 && wh.layers[wh.plays[i]![COL.layer]!]!.includes(mirror));
    expect(flipped.length).toBeGreaterThan(0);
    for (const i of flipped) expect(stateCheck(replayPlay(wh, i).state)).toBe(wh.plays[i]![COL.check]);
    // Every staff-called snap has one flip line (keep or flip) on the film.
    const lines = Object.entries(a.tape.decisions ?? {}).filter(([k]) => k.startsWith(`${FLIP_DECISION}@`));
    const flipLines = lines.filter(([k]) => k.endsWith('|flip')).reduce((x, [, l]) => x + l[0]!, 0);
    expect(flipLines).toBe(flipped.length);
  });

  it('watched (peek + live) and simmed play the same game; a play the player picks keeps his side', () => {
    const { ctx, jobs } = ctxOf(), j = jobs[1]!;
    const run = startJob(ctx, j);
    for (;;) {
      const p = run.peek();
      const it = run.live();
      let r = it.next();
      if (p && p.kind === 'snap' && !r.done) expect(JSON.stringify(r.value)).toBe(JSON.stringify(p.snap));
      while (!r.done) r = it.next(undefined);
      if (r.value.done) break;
    }
    expect(fingerprint(run.finish())).toBe(fingerprint(playJob(ctx, j)));
    // The player's own play: never flipped by his staff (his Flip would be in his layers).
    const mine = startJob(ctx, j);
    let checked = 0;
    for (let i = 0; i < 400 && checked < 20; i++) {
      const p = mine.peek();
      if (!p) break;
      if (p.kind !== 'snap') { stepSnap(mine); continue; }
      const ov = { team: p.snap.offense, play: p.snap.playId };
      const q = mine.peek(ov)!;
      if (q.kind === 'snap') expect(q.snap.config.formation.mirror).toBe(false);
      if (stepSnap(mine, ov).done) break;
      checked++;
    }
    expect(checked).toBeGreaterThan(0);
  });
});
