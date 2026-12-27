/**
 * `GameRun.peek` (docs/decisions/one_game_loop.md): the next step as it would go, the run unchanged. What it shows is
 * what the step then does: the same gap, the same snap (calls, setup, who is on the field), with an override's layers
 * and clock choices in it.
 */
import { describe, expect, it } from 'vitest';
import { COL, playJob, snapOf, replayPlay, startJob, stateCheck, stepSnap, type SnapOverride } from '../../src/league';
import { parityGames } from './stepper_fixtures';
import { AI_FLIP } from '../../src/league/adapt/flip';

const games = parityGames();
const byName = (n: string) => games.find((g) => g.name === n)!;
/** A fixture with the conditions stated off (on by default since 2026-12-27): a row's layers are then the override's alone (with a sky its layer comes first on every row). */
const noSky = (n: string) => { const g = byName(n); return { ...g, ctx: { ...g.ctx, game: { ...g.ctx.game, conditions: { enabled: false } } } }; };

describe('peek shows the next step without taking it', () => {
  it('every peek is the step that follows, and peeking changes nothing', () => {
    for (const name of ['standard full length', 'adaptive injuries + rotation', 'standard overtime', 'standard xfl + house rule']) {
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
    const g = noSky('standard full length'), run = startJob(g.ctx, g.job);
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

describe('review of #248: layers that replay, timeouts and hurry-up that decide something, a peek that can\'t be changed', () => {
  type Run = ReturnType<typeof startJob>;
  type Peeked = NonNullable<ReturnType<Run['peek']>>;
  const stepTo = (run: Run, want: (p: Peeked) => boolean, ov?: (p: Peeked) => SnapOverride | undefined): Peeked => {
    for (let i = 0; i < 400; i++) {
      const p = run.peek();
      if (!p) break;
      if (want(p)) return p;
      stepSnap(run, ov?.(p));
    }
    throw new Error('no such step');
  };

  it('layers JSON can\'t carry exactly are refused before the step, and the run goes on as the sim', () => {
    const g = byName('standard 1'), run = startJob(g.ctx, g.job);
    const bad: SnapOverride[] = [
      { team: 0, layers: [{ yac: { lateral: { aiChancePerTick: Infinity } } }] },
      { team: 0, layers: [{ yac: { lateral: { aiChancePerTick: NaN } } }] },
      { team: 1, layers: [{ yac: { lateral: { aiChancePerTick: undefined } } }] },
      { team: 1, layers: [{ yac: { lateral: { aiChancePerTick: -0 } } }] },
    ];
    let i = 0;
    for (;;) {
      const b = bad[i++ % bad.length]!;
      expect(() => run.peek(b)).toThrow(/plain JSON/);
      expect(() => stepSnap(run, b)).toThrow(/plain JSON/);
      if (stepSnap(run).done) break;
    }
    expect(JSON.stringify(run.finish())).toBe(JSON.stringify(playJob(g.ctx, g.job)));
  });

  it('a layer changed while its live step waits does not change the row, and the row replays', () => {
    const g = noSky('standard full length'), run = startJob(g.ctx, g.job);
    stepTo(run, (p) => p.kind === 'snap');
    const layer = { yac: { lateral: { aiChancePerTick: 0.0123 } } };
    const it = run.live({ team: 0, layers: [layer] });
    let r = it.next();
    layer.yac.lateral.aiChancePerTick = 0.9;
    while (!r.done) r = it.next(undefined);
    const wh = run.view().log!, row = r.value.rows[0]!;
    expect(JSON.parse(wh.layers[wh.plays[row]![COL.layer]!]!)).toEqual([{ yac: { lateral: { aiChancePerTick: 0.0123 } } }]);
    expect(stateCheck(replayPlay(wh, row).state)).toBe(wh.plays[row]![COL.check]);
  });

  it('a timeout with none left, and timeout: false when the rule calls none, are ignored', () => {
    const g = byName('standard full length'), run = startJob(g.ctx, g.job);
    // Team 0 spends its timeouts.
    stepTo(run, (p) => p.clock.timeouts[0] === 0 && run.view().clock.timeouts[0] === 0, () => ({ team: 0, timeout: true }));
    const p = run.peek({ team: 0, timeout: true })!;
    expect(p.timeouts).not.toContain(0);
    expect(p.clock.timeouts[0]).toBe(0);
    expect(stepSnap(run, { team: 0, timeout: true }).override).toEqual({ applied: [], ignored: ['timeout'] });
    const run2 = startJob(g.ctx, g.job);
    expect(run2.peek()!.timeouts).toEqual([]);
    expect(stepSnap(run2, { team: 1, timeout: false }).override).toEqual({ applied: [], ignored: ['timeout'] });
  });

  it('the defending team calls its own timeout', () => {
    const g = byName('standard full length'), run = startJob(g.ctx, g.job);
    const p = stepTo(run, (q) => q.kind === 'snap' && q.timeouts.length === 0 && q.clock.timeouts[q.snap.offense === 0 ? 1 : 0] > 0);
    if (p.kind !== 'snap') throw new Error('expected a snap');
    const def = (p.snap.offense === 0 ? 1 : 0) as 0 | 1;
    const q = run.peek({ team: def, timeout: true })!;
    expect(q.timeouts).toEqual([def]);
    expect(q.clock.timeouts[def]).toBe(p.clock.timeouts[def] - 1);
    expect(stepSnap(run, { team: def, timeout: true }).override).toEqual({ applied: ['timeout'], ignored: [] });
  });

  it('the hurry-up with the clock stopped runs no game clock; hurry: false is ignored', () => {
    const g = byName('standard full length'), run = startJob(g.ctx, g.job);
    const p = stepTo(run, (q) => q.kind === 'snap' && !run.view().clock.running && q.timeouts.length === 0);
    if (p.kind !== 'snap') throw new Error('expected a snap');
    const off = p.snap.offense;
    const q = run.peek({ team: off, hurry: true })!;
    expect(q.clock.quarter).toBe(p.clock.quarter);
    expect(q.clock.secondsLeft).toBe(p.clock.secondsLeft);
    expect(stepSnap(run, { team: off, hurry: false }).override).toEqual({ applied: [], ignored: ['hurry'] });
  });

  it('a peek is a frozen copy: changing it can\'t change the game', () => {
    const g = byName('standard 2'), run = startJob(g.ctx, g.job), p = run.peek()!;
    expect(Object.isFrozen(p.series) && Object.isFrozen(p.clock) && Object.isFrozen(p.clock.timeouts)).toBe(true);
    expect(() => { (p.clock.timeouts as number[])[0] = 0; }).toThrow();
    for (;;) if (stepSnap(run).done) break;
    expect(JSON.stringify(run.finish())).toBe(JSON.stringify(playJob(g.ctx, g.job)));
  });

  it('a peek of the end of the game, and null after it', () => {
    let seen = 0;
    for (const g of games) {
      const run = startJob(g.ctx, g.job);
      for (;;) {
        const p = run.peek();
        if (!p) break;
        if (p.kind === 'over') {
          seen++;
          const r = stepSnap(run);
          expect(r.done).toBe(true);
          expect(run.peek()).toBeNull();
          break;
        }
        if (stepSnap(run).done) { expect(run.peek()).toBeNull(); break; }
      }
    }
    expect(seen).toBeGreaterThan(0);
  });

  it('peek refuses while a live step is open, and on a broken run', () => {
    const g = byName('standard 1'), a = startJob(g.ctx, g.job), it1 = a.live();
    it1.next();
    expect(() => a.peek()).toThrow(/live step is still open/);
    it1.return(undefined as never);
    expect(() => a.peek()).toThrow(/broken/);
  });

  it('two override layers after the lateral layer: the whole list is logged in order and replays', () => {
    const g = byName('adaptive injuries + rotation'), run = startJob(g.ctx, g.job);
    const A = { yac: { carrier: { control: 'player' as const } } }, B = { qb: { policy: 'player' as const } };
    let found = false;
    for (let i = 0; i < 400 && !found; i++) {
      const p = run.peek();
      if (!p) break;
      if (p.kind !== 'snap') { stepSnap(run); continue; }
      const r = stepSnap(run, { team: p.snap.offense, layers: [A, B] });
      const wh = run.view().log!, row = r.rows.find((k) => wh.plays[k]![COL.kind] === 0)!;
      const logged = JSON.parse(wh.layers[wh.plays[row]![COL.layer]!]!) as unknown[];
      expect(logged.slice(-2)).toEqual([A, B]);
      expect(stateCheck(replayPlay(wh, row).state)).toBe(wh.plays[row]![COL.check]);
      // The sim's own layers come first, in order: the lateral layer, then the side of the call (AI_FLIP) when flipped.
      const own = logged.slice(0, -2), flipAt = own.findIndex((l) => JSON.stringify(l) === JSON.stringify(AI_FLIP));
      if (flipAt >= 0) expect(flipAt).toBe(own.length - 1);
      const sim = own.filter((_, k) => k !== flipAt);
      if (sim.length === 1) {
        expect(sim[0]).toHaveProperty('yac.lateral.aiChancePerTick');
        found = true;
      }
      if (r.done) break;
    }
    expect(found).toBe(true);
  });
});
