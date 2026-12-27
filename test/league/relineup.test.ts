/**
 * A depth chart changed for one game, mid-game (J, 2026-12-12: the pause menu's this-game-only depth chart;
 * docs/decisions/in_game_depth_chart.md). `GameRun.relineup` takes it between steps: the rows before it stay as they
 * were, every row (before and after) replays bit for bit from the finished log, the men after it are the new
 * lineup's, and it can't land inside an open live step.
 */
import { describe, expect, it } from 'vitest';
import { COL, isKickRow, kickCheck, recomputeKick, replayPlay, startJob, stateCheck, type GameRun, type Warehouse } from '../../src/league';
import { depthLineup, depthOnLeave, GAME_CHART, InGameDepth, withString } from '../../src/game/game_depth';
import { simRest } from '../../src/client/franchise/league_run';
import { LeagueGame } from '../../src/game/league_game';
import { parityGames, type ParityGame } from './stepper_fixtures';

const games = parityGames();
const std = games.find((x) => x.name === 'standard full length')!;
const adaptive = games.find((x) => x.name === 'adaptive injuries + rotation')!;

const resolved = (wh: Warehouse, n: number): string => JSON.stringify(wh.plays.slice(0, n).map((r) => ({ r, units: [wh.units[r[COL.unitO]!], wh.units[r[COL.unitD]!]] })));
/** The player ids of row i's 22 (offense then defense), -1 for an empty spot. */
const menOf = (wh: Warehouse, i: number): string[] => {
  const r = wh.plays[i]!;
  return [...wh.units[r[COL.unitO]!]!, ...wh.units[r[COL.unitD]!]!].map((k) => (k >= 0 ? wh.players[k]!.id : '-'));
};
function replaysAll(wh: Warehouse): void {
  for (let i = 0; i < wh.plays.length; i++) {
    const k = isKickRow(wh.plays[i]!) ? recomputeKick(wh, i) : null;
    expect(k ? kickCheck(k.kick, k.after) : stateCheck(replayPlay(wh, i).state), `row ${i}`).toBe(wh.plays[i]![COL.check]);
  }
}
const runTo = (run: GameRun, steps: number): void => { for (let i = 0; i < steps && !run.view().done; i++) run.step(); };

/** The home side's men on the field from row `from` to `to` (snaps only: offense when it has the ball, else defense). */
const homeMen = (w: Warehouse, from: number, to: number): string[] => {
  const out: string[] = [];
  for (let i = from; i < to; i++) {
    if (isKickRow(w.plays[i]!)) continue;
    const men = menOf(w, i), off = w.plays[i]![COL.offense] === 0;
    out.push(...(off ? men.slice(0, 11) : men.slice(11)));
  }
  return out;
};

/**
 * `g` played through, and again with the home team's 2nd string put in on offense and defense after 30 steps: the run
 * as it stood then, both logs, and the share of the home side's snaps its starters (who have backups listed) played
 * after the change in each.
 */
function relined(g: ParityGame): { n: number; then: string; ref: Warehouse; wh: Warehouse; refShare: number; relinedShare: number } {
  const plain = startJob(g.ctx, g.job);
  while (!plain.view().done) plain.step();
  const ref = plain.finish().log!;
  const run = startJob(g.ctx, g.job);
  runTo(run, 30);
  const at = run.view().log!, n = at.plays.length, then = resolved(at, n);
  const opening = startJob(g.ctx, g.job).view().lineups[0];
  const second = depthLineup(opening, withString(GAME_CHART, ['offense', 'defense'], 'second'));
  const starters = new Set([...['QB', 'RB', 'X', 'Z', 'LT', 'C'], ...['LE', 'MLB', 'CB1', 'FS']].map((s) => opening.slots[s as 'QB']?.[0]?.id).filter((x): x is string => !!x));
  run.relineup(0, second);
  while (!run.view().done) run.step();
  const wh = run.finish().log!;
  const share = (men: string[]): number => men.filter((id) => starters.has(id)).length / Math.max(1, men.length);
  return { n, then, ref, wh, refShare: share(homeMen(ref, n, ref.plays.length)), relinedShare: share(homeMen(wh, n, wh.plays.length)) };
}

/**
 * The starters' drop is measured over `GAP_SEEDS` seeds (the game's own and the next 7), not one (AW-7, J's OK
 * 2026-12-19: on 'adaptive injuries + rotation', with injuries up and rotation down, one seed's drop runs from 0.05 to
 * 0.26). Starters' share after the change minus with it relined, per seed, 12 seeds measured with the spot rule off | on:
 *   standard full length (seeds 5–16):          mean 0.260 | 0.257, min 0.218 | 0.217, max 0.278 | 0.276
 *   adaptive injuries + rotation (909–920):     mean 0.159 | 0.181, min 0.048 | 0.057, max 0.229 | 0.258
 * and over the 8 the test runs: standard 0.263 | 0.263 (min 0.240 | 0.252), adaptive 0.180 | 0.167 (min 0.134 | 0.057).
 * A relineup that does nothing drops 0 on every seed. So: every seed drops (> 0), and the mean drop is over
 * `GAP_MEAN` (the bound one seed had before, now on the mean: the lowest 8-seed mean, 0.167, is 0.067 above it, about
 * three times the mean's spread across seeds, 0.06 / √8). Runtime: about 13 s (standard) and 8 s (adaptive) for the 8.
 */
const GAP_SEEDS = 8, GAP_MEAN = 0.1;

describe('GameRun.relineup: a depth chart for this game only', () => {
  for (const g of [std, adaptive]) {
    it(`${g.name}: earlier rows stay, later rows play the new men, every row replays`, () => {
      const first = relined(g), { n, then, ref, wh } = first;
      expect(resolved(ref, n)).toBe(then);
      expect(resolved(wh, n)).toBe(then);
      replaysAll(wh);
      // After the change, the home side's starters (who have backups listed) are on the field far less than before.
      const drops = [first, ...Array.from({ length: GAP_SEEDS - 1 }, (_, k) => relined({ ...g, job: { ...g.job, seed: g.job.seed + 1 + k } }))]
        .map((r) => r.refShare - r.relinedShare);
      for (const [k, d] of drops.entries()) expect(d, `seed ${g.job.seed + k}`).toBeGreaterThan(0);
      expect(drops.reduce((a, d) => a + d, 0) / drops.length).toBeGreaterThan(GAP_MEAN);
    }, 120_000);
  }

  it('a peek after it lines up the new men; it never lands inside an open live step', () => {
    const run = startJob(std.ctx, std.job);
    runTo(run, 10);
    // This needs a step with a snap in it, for a live step to open on: as shipped (the conditions on since 2026-12-27) the
    // fixture's step after the tenth is a fourth-down kick, so any kick is taken first and the next real snap is the one.
    while (run.peek()?.kind === 'kick') run.step();
    expect(run.peek()?.kind).toBe('snap');
    const opening = startJob(std.ctx, std.job).view().lineups[0];
    run.relineup(0, depthLineup(opening, withString(GAME_CHART, ['offense', 'defense'], 'third')));
    expect(run.view().lineups[0].slots.QB[0]!.id).not.toBe(opening.slots.QB[0]!.id);
    const live = run.live();
    const first = live.next();
    expect(first.done).toBe(false);
    expect(() => run.relineup(0, opening)).toThrow(/live step is still open/);
    let r = live.next(undefined);
    while (!r.done) r = live.next(undefined);
    run.relineup(0, opening);
    expect(run.view().lineups[0].slots.QB[0]!.id).toBe(opening.slots.QB[0]!.id);
  });

  it('the screen\'s LeagueGame relines your side: the run\'s away team when you are seated there', () => {
    const run = startJob(std.ctx, std.job), lg = new LeagueGame(run, ['YOU', 'THEM'], 1);
    const yours = lg.seated(lg.view().lineups)[0];
    lg.relineup(depthLineup(yours, withString(GAME_CHART, ['offense'], 'second')));
    expect(run.view().lineups[1].slots.QB[0]!.id).not.toBe(yours.slots.QB[0]!.id);
    expect(run.view().lineups[0].slots.QB[0]!.id).toBe(startJob(std.ctx, std.job).view().lineups[0].slots.QB[0]!.id);
  });

  it('a man hurt before the change stays out after it', () => {
    const run = startJob(adaptive.ctx, adaptive.job);
    const home = run.view().home;
    while (!run.view().done && !run.view().injuries.some((x) => x.team === home)) run.step();
    const hurt = run.view().injuries.find((x) => x.team === home);
    expect(hurt).toBeTruthy();
    const n = run.view().log!.plays.length;
    const opening = startJob(adaptive.ctx, adaptive.job).view().lineups[0];
    run.relineup(0, opening);
    const inLineup = (l: typeof opening): boolean => Object.values(l.slots).some((xs) => xs.some((p) => p.id === hurt!.id)) || l.pool.some((p) => p.id === hurt!.id);
    expect(inLineup(run.view().lineups[0])).toBe(false);
    while (!run.view().done) run.step();
    const wh = run.finish().log!;
    const later = Array.from({ length: wh.plays.length - n }, (_, k) => n + k).filter((i) => !isKickRow(wh.plays[i]!));
    expect(later.length).toBeGreaterThan(10);
    for (const i of later) expect(menOf(wh, i), `row ${i}`).not.toContain(hurt!.id);
  });

  it('left part-way with a change not yet in: depthOnLeave puts it in before the rest is simmed (the screen\'s quit)', () => {
    const run = startJob(std.ctx, std.job), lg = new LeagueGame(run);
    runTo(run, 12);
    const n = run.view().log!.plays.length, opening = lg.seated(lg.view().lineups)[0];
    const gd = new InGameDepth(opening, () => null);
    gd.set(withString(GAME_CHART, ['offense'], 'third'));
    // What the screen's quit runs before it hands over to the caller's sim (`depthOnLeave`).
    expect(depthOnLeave(gd, () => new Set(), (l) => lg.relineup(l))).toBeNull();
    const wh = simRest(run).log!;
    const qbs = new Set<string>();
    for (let i = n; i < wh.plays.length; i++) {
      const r = wh.plays[i]!;
      if (!isKickRow(r) && r[COL.offense] === 0) qbs.add(menOf(wh, i)[0]!);
    }
    expect(qbs.size).toBeGreaterThan(0);
    expect(qbs.has(opening.slots.QB[0]!.id)).toBe(false);
    expect(qbs.has(opening.slots.QB[2]!.id)).toBe(true);
  });

  it('leaving never throws: a broken run keeps its lineup and the error comes back', () => {
    const run = startJob(std.ctx, std.job), lg = new LeagueGame(run);
    runTo(run, 5);
    const g = run.live();
    expect(g.next().done).toBe(false);
    g.return(undefined as never);
    expect(() => run.step()).toThrow(/broken/);
    const gd = new InGameDepth(lg.seated(lg.view().lineups)[0], () => null);
    gd.set(withString(GAME_CHART, ['offense'], 'second'));
    let out: Error | null = null;
    expect(() => { out = depthOnLeave(gd, () => new Set(), (l) => lg.relineup(l)); }).not.toThrow();
    expect(out).toBeInstanceOf(Error);
    expect(depthOnLeave(null, () => new Set(), (l) => lg.relineup(l))).toBeNull();
  });
});
