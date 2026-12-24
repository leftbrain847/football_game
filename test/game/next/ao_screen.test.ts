/** Smarter offense on the game screen itself (test/game/tap_screen_harness.ts: `runGame` for real, headless): your defensive snaps, on and off. */
import { describe, expect, it } from 'vitest';
import { config, hooks, key, rec, start, stop, wait } from '../tap_screen_harness';
import { NEXT_STORE } from '../../../src/client/game/next/panel';
import { theirCall } from '../../../src/game/session';
import type { GameState } from '../../../src/game/session';
import { COL, startJob } from '../../../src/league';
import { parityGames } from '../../league/stepper_fixtures';
import { DEFAULT_GAME_CONFIG } from '../../../engine/src';

const game = (): Record<string, (...a: unknown[]) => unknown> => hooks as unknown as Record<string, (...a: unknown[]) => unknown>;
const stage = (): { kind: string; step?: string } => game()['stage']!() as { kind: string; step?: string };

/** Their ball: call your first defense `n` times, play each snap out; what they called, the usual call, and whether the snap carries the feature. */
async function defend(on: boolean, n: number): Promise<{ called: string[]; usual: string[]; ao: boolean[] }> {
  (window as unknown as { localStorage: Storage }).localStorage = localStorage;
  localStorage.setItem(NEXT_STORE.key, JSON.stringify({ on, off: [] }));
  stop();
  await start({ clocked: true });
  const out = { called: [] as string[], usual: [] as string[], ao: [] as boolean[] };
  for (let i = 0; i < n; i++) {
    if (stage().kind !== 'theirs') game()['theirBall']!();
    await wait(2500);
    if (stage().kind !== 'theirs' || stage().step !== 'call') { await wait(4000); continue; }
    const g = game()['game']!() as GameState;
    rec.steps.length = 0;
    key('1');
    await wait(300);
    out.usual.push(theirCall(g, DEFAULT_GAME_CONFIG));
    out.called.push(hooks.play().playId ?? '');
    out.ao.push(config().next.ao.enabled);
    for (let t = 0; t < 40 && stage().step !== 'result' && stage().kind === 'theirs'; t++) await wait(500);
    await wait(3000);
  }
  return out;
}

describe('smarter offense on the game screen itself', () => {
  it('off, their calls are the usual ones; on, they are its own', async () => {
    const off = await defend(false, 6), on = await defend(true, 6);
    expect(off.called.length).toBeGreaterThan(3);
    expect(off.called).toEqual(off.usual);
    expect(off.ao.some(Boolean)).toBe(false);
    expect(on.called.length).toBeGreaterThan(3);
    expect(on.called).not.toEqual(on.usual);
    expect(on.ao.every(Boolean)).toBe(true);
  }, 60000);
  it('their fake carries the bite their runs have earned: none shown, a cold one; switched off, the usual', async () => {
    const usual = DEFAULT_GAME_CONFIG.plays.biteMs, bite = async (on: boolean): Promise<number> => {
      (window as unknown as { localStorage: Storage }).localStorage = localStorage;
      localStorage.setItem(NEXT_STORE.key, JSON.stringify({ on, off: [] }));
      stop();
      await start({ clocked: true });
      game()['force']!('paBoot');
      game()['theirBall']!();
      await wait(2500);
      key('1');
      await wait(300);
      expect(hooks.play().playId).toBe('paBoot');
      return config().plays.biteMs;
    };
    expect(await bite(false)).toBe(usual);
    expect(await bite(true)).toBeLessThan(usual);
  }, 60000);
  it('in a season game, away: their snaps are its calls, carry its settings and are the rows of the log', async () => {
    (window as unknown as { localStorage: Storage }).localStorage = localStorage;
    localStorage.setItem(NEXT_STORE.key, JSON.stringify({ on: true, off: [] }));
    const g = parityGames().find((x) => x.name === 'standard full length')!, entries = DEFAULT_GAME_CONFIG.plays.entries.filter((p) => ['outsideZone', 'paBoot'].includes(p.id));
    // A two-play book, so a fake is sure to come up.
    const run = startJob({ ...g.ctx, game: { ...g.ctx.game!, engine: { ...g.ctx.game!.engine, plays: { entries } } } }, g.job);
    stop();
    await start({ run, seat: 1 });
    let mine = 0, fakes = 0;
    for (let i = 0; i < 8 && stage().kind === 'theirs' && stage().step === 'call'; i++) {
      key('1');
      await wait(300);
      expect(config().next.ao.enabled).toBe(true);
      const id = hooks.play().playId, n = run.view().log!.plays.length;
      for (let t = 0; t < 40 && run.view().log!.plays.length === n; t++) await wait(500);
      const wh = run.view().log!, row = wh.plays[n]!, prog = wh.programs[row[COL.program]!]!;
      expect(prog.kind === 'engine' ? prog.id : prog.program.id).toBe(id);
      expect(wh.layers[row[COL.layer]!]).toContain('"ao"');
      // A fake (and nothing else) carries its bite.
      const p = run.view().base.plays.entries.find((x) => x.id === id)!;
      expect(wh.layers[row[COL.layer]!]!.includes('biteMs')).toBe(p.type === 'pass' && !!p.fake);
      if (p.type === 'pass' && p.fake) fakes++;
      mine++;
      await wait(6000);
    }
    expect(mine).toBeGreaterThan(1);
    expect(fakes).toBeGreaterThan(0);
  }, 60000);
});
