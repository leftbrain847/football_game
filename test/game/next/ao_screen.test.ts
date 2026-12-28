/** Smarter offense on the game screen itself (test/game/tap_screen_harness.ts: `runGame` for real, headless): your defensive snaps, on and off. */
import { NEXT_FEATURES as ALL_NEXT } from '../../../src/game/next';
import { describe, expect, it } from 'vitest';
import { config, hooks, key, rec, start, stop, wait } from '../tap_screen_harness';
import { NEXT_STORE } from '../../../src/client/game/next/panel';
import { checkPlay, leagueCheck, smartLeaguePlay, smartPlay } from '../../../src/game/next/ao_calls';
import { DEFAULT_GAME_SCREEN } from '../../../src/client/game/screen';
import { theirCall } from '../../../src/game/session';
import type { GameState } from '../../../src/game/session';
import { COL, startJob } from '../../../src/league';
import { standardGames } from '../../league/stepper_fixtures';
import { DEFAULT_GAME_CONFIG } from '../../../engine/src';

/** Every other feature off: what is checked here is this one. */
const OTHERS = ALL_NEXT.map((f) => f.id).filter((id) => id !== 'ao');

const game = (): Record<string, (...a: unknown[]) => unknown> => hooks as unknown as Record<string, (...a: unknown[]) => unknown>;
const stage = (): { kind: string; step?: string } => game()['stage']!() as { kind: string; step?: string };

/** Their ball: call your first defense `n` times, play each snap out; what they called, the usual call, and whether the snap carries the feature. */
async function defend(on: boolean, n: number): Promise<{ called: string[]; usual: string[]; ao: boolean[] }> {
  (window as unknown as { localStorage: Storage }).localStorage = localStorage;
  localStorage.setItem(NEXT_STORE.key, JSON.stringify({ on, off: OTHERS }));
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
      localStorage.setItem(NEXT_STORE.key, JSON.stringify({ on, off: OTHERS }));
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
  // One game a test: the harness's key listeners outlive a game that was left.
  const own = { checked: 0, stood: 0, changed: 0 };
  it.each([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])('they check the play against a run blitz, and say so until the snap (game %i)', async (seed) => {
    (window as unknown as { localStorage: Storage }).localStorage = localStorage;
    localStorage.setItem(NEXT_STORE.key, JSON.stringify({ on: true, off: OTHERS }));
    // The run blitz as the first card, which the harness's key 1 picks.
    const D = DEFAULT_GAME_SCREEN.defense, plays = [...D.plays].sort((a, b) => Number(b.id === 'runBlitz') - Number(a.id === 'runBlitz'));
    await start({ clocked: true, seed, config: { ...DEFAULT_GAME_SCREEN, realPlayers: false, defense: { ...D, plays } } });
    game()['theirBall']!();
    await wait(2500);
    const g = game()['game']!() as GameState, first = smartPlay(g, DEFAULT_GAME_CONFIG, null, null).playId, run = (id: string): boolean => DEFAULT_GAME_CONFIG.plays.entries.find((p) => p.id === id)!.type === 'run';
    rec.hints.length = 0;
    key('1');
    game()['holdSnap']!();
    await wait(300);
    const now = hooks.play().playId!, said = rec.hints.includes('They check the play');
    expect(said).toBe(now !== first);
    if (!said) own.stood++; else own.checked++;
    if (!said || own.checked % 2 === 0) {
      // Changed after they have looked, words or none: their second call of the snap, by its own draw.
      key('Escape');
      await wait(2500);
      rec.hints.length = 0;
      key('1');
      game()['holdSnap']!();
      await wait(300);
      const second = smartPlay(g, DEFAULT_GAME_CONFIG, null, null, null, 1), look = checkPlay(g, DEFAULT_GAME_CONFIG, null, null, null, second, hooks.play(), 1).play;
      expect(hooks.play().playId).toBe((look ?? second).playId);
      expect(rec.hints.includes('They check the play')).toBe(!!look);
      if (second.playId !== first) own.changed++;
      return;
    }
    expect(run(first)).toBe(true);
    expect(run(now)).toBe(false);
    expect(config().defense.coverage).toBe('runBlitz');
    // Held a while: still up. Snapped: gone.
    await wait(6000);
    expect(rec.hints.at(-1)).toBe('They check the play');
    game()['snap']!();
    await wait(200);
    expect(rec.hints.at(-1)).not.toBe('They check the play');
  }, 60000);
  it('… some of them, not all, and a changed defense is mostly another play', () => {
    for (const n of Object.values(own)) expect(n).toBeGreaterThan(0);
  });
  const league = { checked: 0, stood: 0, fresh: 0 };
  it.each([1, 2, 3, 4, 5, 6, 7, 8])('in a season game: they check against a run blitz and say so, and a changed defense gets their second call (game %i)', async (seed) => {
    (window as unknown as { localStorage: Storage }).localStorage = localStorage;
    localStorage.setItem(NEXT_STORE.key, JSON.stringify({ on: true, off: OTHERS }));
    const D = DEFAULT_GAME_SCREEN.defense, plays = [...D.plays].sort((a, b) => Number(b.id === 'runBlitz') - Number(a.id === 'runBlitz'));
    const g = standardGames().find((x) => x.name === 'standard full length')!;
    const run = startJob(g.ctx, { ...g.job, seed });
    await start({ run, seat: 1, config: { ...DEFAULT_GAME_SCREEN, realPlayers: false, defense: { ...D, plays } } });
    if (stage().kind !== 'theirs' || stage().step !== 'call') return;
    const v = run.view(), peek = run.peek({ team: 1 })!;
    if (peek.kind !== 'snap') return;
    /** Their play for the snap at look `again`, and what they check to, from the same functions, worked out outside the screen. */
    const expected = (again: number): { play: string; check: string | null } => {
      const play = smartLeaguePlay(v, peek, again)!, d = config().defense;
      return { play, check: leagueCheck(v, run.peek({ team: 1, theirPlay: play, defense: { packageId: config().formation.defensePackageId!, coverage: d.coverage, blitzers: d.rush.blitzers } })!, again).play };
    };
    for (const again of [0, 1]) {
      rec.hints.length = 0;
      key('1');
      game()['holdSnap']!();
      await wait(300);
      expect(config().defense.coverage).toBe('runBlitz');
      const want = expected(again);
      expect(hooks.play().playId).toBe(want.check ?? want.play);
      expect(rec.hints.includes('They check the play')).toBe(want.check !== null);
      if (want.check) league.checked++; else league.stood++;
      if (again && want.play !== expected(0).play) league.fresh++;
      key('Escape');
      await wait(2500);
    }
  }, 60000);
  it('… some of them, not all, and the second call is mostly another play', () => {
    for (const n of Object.values(league)) expect(n).toBeGreaterThan(0);
  });
  it('in a season game with the switch off, a run blitz never moves them: the staff\'s call, and no words', async () => {
    (window as unknown as { localStorage: Storage }).localStorage = localStorage;
    localStorage.setItem(NEXT_STORE.key, JSON.stringify({ on: true, off: [...OTHERS, 'ao'] }));
    const D = DEFAULT_GAME_SCREEN.defense, plays = [...D.plays].sort((a, b) => Number(b.id === 'runBlitz') - Number(a.id === 'runBlitz'));
    const g = standardGames().find((x) => x.name === 'standard full length')!;
    let n = 0, wouldCheck = 0;
    for (let seed = 1; seed < 13; seed++) {
      const run = startJob(g.ctx, { ...g.job, seed });
      stop();
      await start({ run, seat: 1, config: { ...DEFAULT_GAME_SCREEN, realPlayers: false, defense: { ...D, plays } } });
      if (stage().kind !== 'theirs' || stage().step !== 'call') continue;
      const v = run.view(), usual = run.peek({ team: 1 })!;
      if (usual.kind !== 'snap') continue;
      rec.hints.length = 0;
      key('1');
      game()['holdSnap']!();
      await wait(300);
      const d = config().defense;
      expect(d.coverage).toBe('runBlitz');
      expect(hooks.play().playId).toBe(usual.snap.playId);
      expect(rec.hints).not.toContain('They check the play');
      n++;
      if (leagueCheck(v, run.peek({ team: 1, defense: { packageId: config().formation.defensePackageId!, coverage: d.coverage, blitzers: d.rush.blitzers } })!).play) wouldCheck++;
    }
    expect(n).toBeGreaterThan(3);
    // Switched on, some of these would have been checked.
    expect(wouldCheck).toBeGreaterThan(0);
  }, 60000);
  it('in a season game, away: their snaps are its calls, carry its settings and are the rows of the log', async () => {
    (window as unknown as { localStorage: Storage }).localStorage = localStorage;
    localStorage.setItem(NEXT_STORE.key, JSON.stringify({ on: true, off: OTHERS }));
    const g = standardGames().find((x) => x.name === 'standard full length')!, entries = DEFAULT_GAME_CONFIG.plays.entries.filter((p) => ['outsideZone', 'paBoot'].includes(p.id));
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
