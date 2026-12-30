/**
 * Adjustments made in a game never change snaps already played (J, 2026-12-11: "Mid game adjustments shouldn't impact
 * prior snaps either"). On a run, what the screen can change mid-game is its layers on your snaps (difficulty, auto
 * pace, run realism: each `SnapOverride.layers`); the rules are fixed for the game (a depth chart changed for this game
 * goes in between steps: test/league/relineup.test.ts). After a change: the rows already logged stay as they were, every one replays bit for bit
 * from the finished game's log (each row carries its own layers and lineup), and the finished log starts with them.
 */
import { describe, expect, it } from 'vitest';
import { COL, isKickRow, kickCheck, recomputeKick, replayPlay, startJob, stateCheck, stepSnap, type SnapOverride, type Warehouse } from '../../src/league';
import { standardGames } from './stepper_fixtures';

// The fixture on the league's default config, with the conditions stated off (on by default since 2026-12-27): a row's
// layers are then the override's alone, as the checks below read them (with a sky its layer comes first on every row).
const g0 = standardGames().find((x) => x.name === 'standard full length')!;
const g = { ...g0, ctx: { ...g0.ctx, game: { ...g0.ctx.game, conditions: { enabled: false } } } };
/** Two difficulty-style settings (a layer on your snaps), before and after the change. */
const easy = { yac: { lateral: { aiChancePerTick: 0.0123 } } }, hard = { yac: { lateral: { aiChancePerTick: 0.0456 } } };

/** A log's rows as plain values (dimension keys looked up), so later rows' new dimension entries can't hide a change. */
const resolved = (wh: Warehouse, n: number): string => JSON.stringify(wh.plays.slice(0, n).map((r) => ({ r, layer: wh.layers[r[COL.layer]!], units: [wh.units[r[COL.unitO]!], wh.units[r[COL.unitD]!]] })));

describe('an adjustment mid-game changes only the snaps after it', () => {
  it('earlier rows stay, replay bit for bit, and are the start of the saved game', () => {
    const run = startJob(g.ctx, g.job);
    const mineOv = (layer: object) => (): SnapOverride | undefined => { const p = run.peek(); return p && p.kind === 'snap' && p.snap.offense === 0 ? { team: 0, layers: [layer] } : undefined; };
    const before = mineOv(easy), after = mineOv(hard);
    for (let i = 0; i < 40; i++) stepSnap(run, before());
    const at = run.view().log!, n = at.plays.length, then = resolved(at, n);
    expect(n).toBeGreaterThan(20);
    expect(at.plays.slice(0, n).some((r) => at.layers[r[COL.layer]!] === JSON.stringify([easy]))).toBe(true);
    // The change (the gear sheet's difficulty), then the rest of the game.
    for (let i = 0; i < 100_000 && !run.view().done; i++) stepSnap(run, after());
    const now = run.view().log!;
    expect(resolved(now, n)).toBe(then);
    expect(now.plays.slice(n).some((r) => now.layers[r[COL.layer]!] === JSON.stringify([hard]))).toBe(true);
    expect(now.plays.slice(n).some((r) => now.layers[r[COL.layer]!] === JSON.stringify([easy]))).toBe(false);
    const saved = run.finish().log!;
    expect(resolved(saved, n)).toBe(then);
    for (let i = 0; i < n; i++) {
      const k = isKickRow(saved.plays[i]!) ? recomputeKick(saved, i) : null;
      expect(k ? kickCheck(k.kick, k.after) : stateCheck(replayPlay(saved, i).state), `row ${i}`).toBe(saved.plays[i]![COL.check]);
    }
  });
});
