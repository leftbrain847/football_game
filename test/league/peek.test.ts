/**
 * `GameRun.peek` (docs/decisions/one_game_loop.md): the next step as it would go, the run unchanged. What it shows is
 * what the step then does: the same gap, the same snap (calls, setup, who is on the field), with an override's layers
 * and clock choices in it.
 */
import { describe, expect, it } from 'vitest';
import { COL, playJob, snapOf, replayPlay, startJob, stateCheck, stepSnap, type SnapOverride } from '../../src/league';
import { parityGames } from './stepper_fixtures';

const games = parityGames();
const byName = (n: string) => games.find((g) => g.name === n)!;

describe('peek shows the next step without taking it', () => {
  it('every peek is the step that follows, and peeking changes nothing', () => {
    for (const name of ['standard full length', 'adaptive injuries + rotation']) {
      const g = byName(name), run = startJob(g.ctx, g.job);
      for (;;) {
        const p = run.peek();
        run.peek({ team: 0, timeout: true, layers: [{ yac: { lateral: { aiChancePerTick: 0.02 } } }] });
        const it = run.live();
        let r = it.next();
        if (p && p.kind === 'snap') {
          expect(r.done).toBe(false);
          if (!r.done) expect(JSON.stringify(r.value)).toBe(JSON.stringify(p.snap));
        }
        while (!r.done) r = it.next(undefined);
        if (p) {
          const v = run.view();
          if (p.kind !== 'over') expect(v.n).toBe(p.n);
        } else expect(r.value.done).toBe(true);
        if (r.value.done) break;
      }
      expect(JSON.stringify(run.finish()), name).toBe(JSON.stringify(playJob(g.ctx, g.job)));
    }
  });

  it('an override\'s layers, timeout and hurry-up are in the peek, the step and the log, and the row replays', () => {
    const g = byName('standard full length'), run = startJob(g.ctx, g.job);
    // Team 0's ball with time on the clock and its timeouts.
    for (let i = 0; i < 300; i++) {
      const p = run.peek();
      if (p && p.kind === 'snap' && p.snap.offense === 0 && run.view().clock.running && p.timeouts.length === 0) break;
      stepSnap(run);
    }
    const plain = run.peek()!, layer = { yac: { lateral: { aiChancePerTick: 0.0123 } } };
    const ov: SnapOverride = { team: 0, timeout: true, hurry: true, layers: [layer] };
    const p = run.peek(ov)!;
    expect(p.timeouts).toContain(0);
    expect(p.clock.timeouts[0]).toBe(plain.clock.timeouts[0] - 1);
    if (p.kind !== 'snap' || plain.kind !== 'snap') throw new Error('expected a snap');
    expect(p.snap.config.yac.lateral.aiChancePerTick).toBe(0.0123);
    const r = stepSnap(run, ov);
    expect(r.override).toEqual({ applied: ['timeout', 'hurry', 'layers'], ignored: [] });
    const wh = run.view().log!, i = r.rows[0]!;
    expect(wh.layers[wh.plays[i]![COL.layer]!]).toBe(JSON.stringify([layer]));
    expect(stateCheck(replayPlay(wh, i).state)).toBe(wh.plays[i]![COL.check]);
    expect(() => run.peek({ team: 0, layers: 'x' as never })).toThrow(/layers/);
  });
});

describe('layers, timeout and hurry-up: applied, ignored, replayed', () => {
  /** Steps `run` until `want` holds for the next step's peek (at most 400 steps). */
  const stepTo = (run: ReturnType<typeof startJob>, want: (p: NonNullable<ReturnType<ReturnType<typeof startJob>['peek']>>) => boolean) => {
    for (let i = 0; i < 400; i++) {
      const p = run.peek();
      if (!p) break;
      if (want(p)) return p;
      stepSnap(run);
    }
    throw new Error('no such step');
  };

  it('timeout: false keeps a team from the timeout its clock rule would call', () => {
    const g = byName('standard full length'), run = startJob(g.ctx, g.job);
    const p = stepTo(run, (q) => q.timeouts.length > 0), team = p.timeouts[0]!;
    const q = run.peek({ team, timeout: false })!;
    expect(q.timeouts).not.toContain(team);
    expect(q.clock.timeouts[team]).toBe(p.clock.timeouts[team] + 1);
    const r = stepSnap(run, { team, timeout: false });
    expect(r.override).toEqual({ applied: ['timeout'], ignored: [] });
    expect(run.view().clock.timeouts[team]).toBe(q.clock.timeouts[team]);
  });

  it('the hurry-up is the offense\'s: the defense\'s is ignored, the offense\'s runs less clock', () => {
    const g = byName('standard full length'), run = startJob(g.ctx, g.job);
    // A running clock, where the tempo rule would take its time.
    const p = stepTo(run, (q) => q.kind === 'snap' && q.clock.secondsLeft < run.peek({ team: q.snap.offense, hurry: true })!.clock.secondsLeft);
    if (p.kind !== 'snap') throw new Error('expected a snap');
    const off = p.snap.offense, def = off === 0 ? 1 : 0;
    const fast = run.peek({ team: off, hurry: true })!;
    expect(fast.clock.quarter).toBe(p.clock.quarter);
    expect(fast.clock.secondsLeft).toBeGreaterThan(p.clock.secondsLeft);
    expect(JSON.stringify(run.peek({ team: def, hurry: true }))).toBe(JSON.stringify(p));
    expect(stepSnap(run, { team: def, hurry: true }).override).toEqual({ applied: [], ignored: ['hurry'] });
    const run2 = startJob(g.ctx, g.job);
    for (let k = 1; k < p.n; k++) stepSnap(run2);
    expect(stepSnap(run2, { team: off, hurry: true }).override).toEqual({ applied: ['hurry'], ignored: [] });
    expect(run2.view().clock.secondsLeft).toBeLessThanOrEqual(fast.clock.secondsLeft);
  });

  it('layers are ignored on a fourth-down kick, and the game goes on as the sim', () => {
    const g = byName('standard full length'), run = startJob(g.ctx, g.job);
    const p = stepTo(run, (q) => q.kind === 'kick');
    if (p.kind !== 'kick') throw new Error('expected a kick');
    const r = stepSnap(run, { team: p.team, layers: [{ yac: { lateral: { aiChancePerTick: 0.5 } } }] });
    expect(r.override).toEqual({ applied: [], ignored: ['layers'] });
    for (;;) if (stepSnap(run).done) break;
    expect(JSON.stringify(run.finish())).toBe(JSON.stringify(playJob(g.ctx, g.job)));
  });

  it('a defense\'s layers and a live snap\'s inputs with layers (after the lateral layer) replay bit for bit', () => {
    const g = byName('adaptive injuries + rotation'), run = startJob(g.ctx, g.job);
    const layer = { qb: { policy: 'player' as const }, yac: { carrier: { control: 'player' as const } } };
    let checked = 0;
    for (let i = 0; i < 400 && checked < 6; i++) {
      const p = run.peek();
      if (!p) break;
      if (p.kind !== 'snap') { stepSnap(run); continue; }
      const team = (i % 2 === 0 ? p.snap.offense : 1 - p.snap.offense) as 0 | 1;
      const ov: SnapOverride = { team, layers: [layer] };
      const it = run.live(ov);
      let r = it.next();
      if (!r.done) {
        expect(r.value.config.qb.policy).toBe('player');
        r = it.next(undefined);
        while (!r.done) r = it.next(undefined);
      }
      expect(r.value.override?.applied).toContain('layers');
      const wh = run.view().log!, row = r.value.rows.find((k) => wh.plays[k]![COL.kind] === 0)!;
      const logged = JSON.parse(wh.layers[wh.plays[row]![COL.layer]!]!) as unknown[];
      expect(logged[logged.length - 1]).toEqual(layer);
      expect(snapOf(wh, row).config.qb.policy).toBe('player');
      expect(stateCheck(replayPlay(wh, row).state)).toBe(wh.plays[row]![COL.check]);
      checked++;
      if (r.value.done) break;
    }
    expect(checked).toBe(6);
  });
});
