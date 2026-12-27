/**
 * The d-pad after the whistle (J, 2026-12-21; docs/decisions/after_whistle_pad.md): up twice the hurry-up with your last
 * play lined up, down twice a spike. The pure rules, then the game screen run headless (./tap_screen_harness.ts).
 */
import { describe, expect, it } from 'vitest';
import { hooks, key, lineUp, places, press, rec, stop, wait } from './tap_screen_harness';
import { carryOn, controlsHelp, countRush, DEFAULT_AFTER_WHISTLE as C, inTail, rushCounting, rushKey, rushOffer, rushWay, stillCarrying, type GameState, type RushCount } from '../../src/game';
import type { PlayerInput, PlayState } from '../../engine/src';
import { COL, DEFAULT_LEAGUE_SIM_CONFIG, replayPlay, startJob, stateCheck } from '../../src/league';
import { smallFranchise } from '../league/fixtures';

describe('the rules', () => {
  const T = 1000, ok = T + C.graceMs;
  const run = (presses: ['hurry' | 'spike', number][]) => {
    let count: RushCount | null = null;
    return presses.map(([k, at]) => { const r = countRush(count, k, at, T); count = r.count; return r.fired; });
  };

  it('two presses one way fire it; once fired the count starts over', () => {
    expect(run([['hurry', ok], ['hurry', ok + 200]])).toEqual([null, 'hurry']);
    expect(run([['spike', ok], ['spike', ok + C.windowMs], ['spike', ok + C.windowMs + 1]])).toEqual([null, 'spike', null]);
  });
  it('too slow, mixed ways and presses in the grace do not', () => {
    expect(run([['hurry', ok], ['hurry', ok + C.windowMs + 1]])).toEqual([null, null]);
    expect(run([['hurry', ok], ['spike', ok + 100], ['hurry', ok + 200]])).toEqual([null, null, null]);
    expect(run([['hurry', T - 50], ['hurry', ok - 1], ['hurry', ok], ['hurry', ok + 1]])).toEqual([null, null, null, 'hurry']);
  });
  it('a carry move’s mashing holds until it pauses; the hurry-up’s own runs on', () => {
    const one = carryOn(null, T - 200), run = carryOn(one, T);
    expect([one.n, run.n, carryOn(run, T + C.carryPauseMs).n]).toEqual([1, 2, 1]);
    expect([stillCarrying(null, T), stillCarrying(one, T), stillCarrying(run, T + C.carryPauseMs - 1), stillCarrying(run, T + C.carryPauseMs)]).toEqual([false, false, true, false]);
    const tail = { kind: 'hurry', at: T } as const;
    expect([inTail(null, 'hurry', T), inTail(tail, 'hurry', T + C.tailMs - 1), inTail(tail, 'hurry', T + C.tailMs), inTail(tail, 'spike', T + 1), inTail(tail, null, T + 1)]).toEqual([false, true, false, false, false]);
  });
  it('a count waits for its next press only as long as the window', () => {
    const count: RushCount = { kind: 'hurry', n: 1, at: ok };
    expect([rushCounting(null, ok), rushCounting(count, ok + C.windowMs), rushCounting(count, ok + C.windowMs + 1)]).toEqual([false, true, false]);
  });
  it('the diagonals go with up and down; the sides ask for nothing', () => {
    expect((['up', 'upLeft', 'upRight', 'down', 'downLeft', 'downRight', 'left', 'right'] as const).map(rushWay)).toEqual(['hurry', 'hurry', 'hurry', 'spike', 'spike', 'spike', null, null]);
    expect(['arrowup', 'arrowdown', 'arrowleft'].map((k) => rushKey(k))).toEqual(['hurry', 'spike', null]);
  });
  it('the offer: only your ball again; no spike on the last down or a stopped clock', () => {
    const f = { over: true, canHurry: true, clockRuns: true, lastDown: false };
    expect(rushOffer(f)).toEqual({ hurry: true, spike: true, noSpike: null });
    expect(rushOffer({ ...f, over: false }).hurry).toBe(false);
    expect(rushOffer({ ...f, canHurry: false })).toEqual({ hurry: false, spike: false, noSpike: null });
    expect(rushOffer({ ...f, lastDown: true })).toEqual({ hurry: true, spike: false, noSpike: C.words.lastDown });
    expect(rushOffer({ ...f, clockRuns: false })).toEqual({ hurry: true, spike: false, noSpike: C.words.stopped });
  });
  it('Controls says so in a clocked game only', () => {
    const rows = (mode: 'touch' | 'keys', clocked: boolean) => controlsHelp(mode, undefined, undefined, undefined, { clocked }).flatMap((s) => s.rows).filter((r) => r.action.includes('after the whistle')).map((r) => r.how);
    expect(rows('touch', true).map((h) => h.split(',')[0])).toEqual(['D-pad up', 'D-pad down']);
    expect(rows('keys', true).map((h) => h.split(',')[0])).toEqual(['↑', '↓']);
    expect(rows('touch', false)).toEqual([]);
  });
});

type H = { play: () => PlayState; game: () => GameState; stage: () => { kind: string }; padOffer: () => { playId: string; flip: boolean } };
const h = () => hooks as unknown as H;
const sent = () => rec.sent as PlayerInput[];
const drive = () => h().game().series.drive;
/** A tap out on the d-pad's arm. */
async function tap(dy: number): Promise<void> {
  const p = places().moves;
  press({ x: p.x, y: p.y + dy }).up();
  await wait(120);
}
const twice = async (dy: number) => { await tap(dy); await tap(dy); };
const UP = -42, DOWN = 42;
/** Hike and let the play run to its whistle, past the grace. */
async function toWhistle(during?: () => Promise<void>): Promise<void> {
  key(' ');
  await during?.();
  for (let i = 0; i < 400 && h().play().phase !== 'resolved'; i++) await wait(50);
  expect(h().play().phase).toBe('resolved');
  await wait(C.graceMs + 20);
}
/** A run to its whistle, your ball again with the clock running and downs left (the first seed that gives one). */
async function ranOne(w = 390, hgt = 844, opts: Record<string, unknown> = { clocked: true }): Promise<string> {
  for (let seed = 1; seed < 12; seed++) {
    await lineUp(w, hgt, 'run', { ...opts, seed });
    const id = h().padOffer().playId;
    await toWhistle();
    const g = h().game();
    if (h().stage().kind === 'result' && drive().offense === 0 && g.clock?.running !== false && !g.try && drive().down < 4) return id;
    stop();
  }
  throw new Error('no seed gives a run in bounds');
}

for (const [w, hgt] of [[390, 844], [844, 390]] as const) {
  describe(`on the screen (${w} x ${hgt})`, () => {
    it('up twice: hurry-up on, the last play lined up, nothing snapped; the d-pad still changes it', async () => {
      const id = await ranOne(w, hgt);
      const left = h().game().clock!.secondsLeft;
      await twice(UP);
      expect(h().stage().kind).toBe('presnap');
      expect([h().padOffer().playId, h().game().hurry, h().play().phase]).toEqual([id, true, 'presnap']);
      // Fewer seconds run off than at your coach's tempo.
      expect(h().game().clock!.secondsLeft).toBeGreaterThan(left);
      // Mashed on past two: the play stays. A pause, and up calls a play again.
      for (let i = 0; i < 4; i++) await tap(UP);
      expect([h().stage().kind, h().padOffer().playId]).toEqual(['presnap', id]);
      await wait(C.tailMs);
      await tap(UP);
      expect(h().play().call.type).toBe('pass');
      expect(h().play().phase).toBe('presnap');
    });

    it('down twice: a spike: incomplete, a down used, the clock stopped; then up twice is the play before it', async () => {
      const id = await ranOne(w, hgt);
      const before = { ...drive() };
      rec.sent.length = 0;
      await twice(DOWN);
      await wait(200);
      expect(sent().map((i) => i.type)).toEqual(['callPlay', 'snap', 'throwAway']);
      expect(h().play().result).toMatchObject({ outcome: 'incomplete', reason: 'throwaway' });
      expect(h().stage().kind).toBe('result');
      expect(drive()).toMatchObject({ offense: 0, down: before.down + 1, distance: before.distance, yardsToGoal: before.yardsToGoal });
      expect(h().game().clock!.running).toBe(false);
      await wait(C.graceMs);
      // The clock is stopped: no second spike, and it says so.
      rec.hints.length = 0;
      await twice(DOWN);
      expect(rec.hints).toContain(drive().down < 4 ? C.words.stopped : C.words.lastDown);
      expect(h().stage().kind).toBe('result');
      await twice(UP);
      expect([h().stage().kind, h().padOffer().playId]).toEqual(['presnap', id]);
    });
  });
}

describe('around it', () => {
  it('the arrow keys do the same', async () => {
    await ranOne();
    key('ArrowDown');
    key('ArrowDown');
    await wait(200);
    expect(h().play().result?.reason).toBe('throwaway');
  });

  it('presses during the carry do not count', async () => {
    await lineUp(390, 844, 'run', { clocked: true, seed: 3 });
    const p = places().moves;
    await toWhistle(async () => {
      for (let i = 0; i < 400 && h().play().phase !== 'resolved'; i++) {
        press({ x: p.x, y: p.y + UP }).up();
        await wait(50);
      }
    });
    expect(h().stage().kind).toBe('result');
    expect(h().game().hurry ?? false).toBe(false);
  });

  it.each([['up', UP], ['down', DOWN]] as const)('a carry move mashed on through the whistle (%s) asks for nothing until it pauses', async (_way, dy) => {
    for (const gap of [150, 200, 250]) {
      await ranOne();
      const seed = h().game().seed;
      stop();
      await lineUp(390, 844, 'run', { clocked: true, seed });
      const p = places().moves, n = h().game().log.length;
      key(' ');
      const mash = async () => { press({ x: p.x, y: p.y + dy }).up(); await wait(gap); };
      for (let i = 0; i < 400 && h().play().phase !== 'resolved'; i++) await mash();
      // Three more past the whistle, not five: wherever the whistle falls inside the mash's cadence, the pause and the two
      // taps below then land while the result is still up (`flow.resultHoldMs`), at every gap.
      for (let i = 0; i < 3; i++) await mash();
      expect([h().stage().kind, h().game().hurry ?? false, h().game().log.length]).toEqual(['result', false, n + 1]);
      await wait(C.carryPauseMs);
      await twice(UP);
      expect(h().game().hurry).toBe(true);
      stop();
    }
  });

  it('one move just before the whistle, then up again and again: the hurry-up', async () => {
    await ranOne();
    const seed = h().game().seed;
    // How long this run takes, to press once just before its whistle.
    stop();
    await lineUp(390, 844, 'run', { clocked: true, seed });
    key(' ');
    let ms = 0;
    for (; h().play().phase !== 'resolved'; ms += 20) await wait(20);
    stop();
    await lineUp(390, 844, 'run', { clocked: true, seed });
    key(' ');
    await wait(ms - 120);
    expect(h().play().phase).toBe('live');
    await tap(UP);
    for (let i = 0; i < 8; i++) await tap(UP);
    expect([h().stage().kind, h().game().hurry]).toEqual(['presnap', true]);
  });

  it('one press up goes nowhere by itself, and the game then goes on as before', async () => {
    await ranOne();
    await tap(UP);
    expect(h().stage().kind).toBe('result');
    await wait(6000);
    expect([h().stage().kind, h().game().hurry ?? false]).toEqual(['call', false]);
  });

  it('a tap in the middle of the d-pad or off it still goes on', async () => {
    for (const at of [places().moves, { x: 195, y: 300 }]) {
      await ranOne();
      await wait(1000);
      expect(h().stage().kind).toBe('result');
      press(at).up();
      await wait(50);
      expect(h().stage().kind).toBe('call');
      expect(h().game().hurry ?? false).toBe(false);
      stop();
    }
  });

  it('fourth down: no spike, and it says why; the hurry-up is still there', async () => {
    for (let seed = 1; seed < 30; seed++) {
      await lineUp(390, 844, 'run', { clocked: true, seed });
      await toWhistle();
      for (let i = 0; i < 2 && h().stage().kind === 'result' && drive().offense === 0 && !h().game().try && drive().down === i + 2; i++) {
        await twice(UP);
        await toWhistle();
      }
      if (h().stage().kind === 'result' && drive().offense === 0 && drive().down === 4) break;
      stop();
    }
    expect(drive().down).toBe(4);
    const plays = h().game().log.length;
    rec.hints.length = 0;
    await twice(DOWN);
    await wait(100);
    expect(rec.hints).toContain(C.words.lastDown);
    expect([h().stage().kind, h().game().log.length, drive().down]).toEqual(['result', plays, 4]);
    await twice(UP);
    expect([h().stage().kind, drive().down]).toEqual(['presnap', 4]);
  });

  it('no clock: up and down twice do nothing of the kind', async () => {
    for (const dy of [UP, DOWN]) {
      await lineUp(390, 844, 'run', { seed: 2 });
      await toWhistle();
      rec.sent.length = 0;
      const n = h().game().log.length;
      await twice(dy);
      await wait(300);
      expect(['result', 'call']).toContain(h().stage().kind);
      expect([h().game().hurry ?? false, h().game().log.length, sent().filter((i) => ['callPlay', 'snap', 'throwAway'].includes(i.type))]).toEqual([false, n, []]);
      stop();
    }
  });

  it('their ball: nothing', async () => {
    await lineUp(390, 844, 'run', { clocked: true, seed: 2 });
    (hooks as unknown as { theirBall: () => void }).theirBall();
    await wait(3000);
    key('1');
    for (let i = 0; i < 600 && h().play().phase !== 'resolved'; i++) await wait(50);
    await wait(C.graceMs + 20);
    expect(h().stage()).toEqual({ kind: 'theirs', step: 'result' });
    const n = h().game().log.length;
    await twice(DOWN);
    expect([h().game().hurry ?? false, h().game().log.length]).toEqual([false, n]);
  });

  /** A league game played from team 0's first down: your run to its whistle, your ball again with the clock running. */
  async function leagueRan() {
    const franchise = smallFranchise(11), [a, b] = franchise.league.teams;
    const run = startJob({ franchise, game: DEFAULT_LEAGUE_SIM_CONFIG.game, log: true }, { home: a!.id, away: b!.id, seed: 5, injuries: [] });
    for (let i = 0; i < 40; i++) {
      const v = () => run.view().series.drive;
      for (let k = 0; k < 60 && !(v().offense === 0 && v().down === 1); k++) run.step();
      await lineUp(390, 844, 'run', { run });
      const id = h().padOffer().playId;
      await toWhistle();
      if (h().stage().kind === 'result' && drive().offense === 0 && drive().down < 4 && h().game().clock?.running) return { run, id };
      stop();
    }
    throw new Error('no run in bounds');
  }
  it('a league game: up twice is its hurry-up and your last play', async () => {
    const { run, id } = await leagueRan();
    const left = run.view().clock.secondsLeft, n = run.view().log!.plays.length;
    await twice(UP);
    expect([h().stage().kind, h().padOffer().playId, h().game().hurry]).toEqual(['presnap', id, true]);
    const cfg = run.view().config.clock.ai;
    expect(left - h().game().clock!.secondsLeft).toBeLessThanOrEqual(cfg.hurrySeconds);
    // Nothing taken yet: lining up is only a look.
    expect(run.view().log!.plays.length).toBe(n);
  });
  it('a league game: the spike is one of its rows, a down used, the clock stopped, and it replays', async () => {
    const { run } = await leagueRan();
    const { down } = drive(), n = run.view().log!.plays.length;
    await twice(DOWN);
    await wait(200);
    expect(h().play().result?.reason).toBe('throwaway');
    const v = run.view(), row = v.log!.plays[n]!;
    expect([v.log!.plays.length, v.series.drive.down, v.clock.running]).toEqual([n + 1, down + 1, false]);
    expect(row[COL.check]).toBe(stateCheck(h().play()));
    expect(stateCheck(replayPlay(v.log!, n).state)).toBe(row[COL.check]);
  });
});
