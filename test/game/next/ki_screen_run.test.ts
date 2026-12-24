/** Kicking on the real game screen, run headless (../tap_screen_harness.ts): with a finger, with keys, off, and interrupted. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { dom, hooks, key, places, press, rec, start, wait } from '../tap_screen_harness';
import type { GameState } from '../../../src/game';
import { startJob } from '../../../src/league';
import { parityGames } from '../../league/stepper_fixtures';
import { COL, PLAY_KINDS } from '../../../src/league/playlog';
import { NEXT_FEATURES } from '../../../src/game/next';
import { FeelSound } from '../../../src/client/game/feel_sound';
import { NEXT_STORE } from '../../../src/client/game/next/panel';

interface KiHooks { spot(down: number, ytg: number, offense?: 0 | 1): void; kick(): { active: boolean }; callKick(call: 'punt' | 'fieldGoal'): void; scored(): void; watch(): void; behind(): void; log(): number; game(): GameState; stage(): { kind: string; step?: string } }
const h = () => hooks as unknown as KiHooks;
type FakeEl = InstanceType<typeof dom.FakeElement>;
/** An element of the stand-in page and everything in it. */
const all = (n: unknown): FakeEl[] => (n && typeof n === 'object' ? [n as FakeEl, ...((n as { children?: unknown[] }).children ?? []).flatMap(all)] : []);
/** Kicking alone on (or everything off): the other features are other lanes'. */
const on = (v: boolean) => localStorage.setItem(NEXT_STORE.key, JSON.stringify({ on: v, off: NEXT_FEATURES.map((f) => f.id).filter((id) => id !== 'ki') }));
beforeEach(() => {
  (window as unknown as { localStorage: Storage }).localStorage = localStorage;
});

describe('their fourth down', () => {
  it('off: they go for it in quick play, as before', async () => {
    on(false);
    await start({ clocked: true });
    h().spot(4, 75, 1);
    await wait(300);
    expect(h().kick().active).toBe(false);
    expect(h().stage()).toMatchObject({ kind: 'theirs' });
    expect(h().game().log).toHaveLength(0);
  });
  it('on: they punt by the chart, the kick is shown, then it is your ball', async () => {
    on(true);
    await start({ clocked: true });
    h().spot(4, 75, 1);
    await wait(300);
    expect(h().kick().active).toBe(true);
    // The game moves on only once the picture is over.
    expect(h().game().log).toHaveLength(0);
    await wait(16000);
    expect(h().kick().active).toBe(false);
    await wait(12000);
    expect(h().game().log).toHaveLength(1);
    expect(['punt', 'puntReturn']).toContain(h().game().log[0]!.playId);
    expect(h().stage()).toMatchObject({ kind: 'call' });
  });
  it('a tap once it is up skips the rest, and the punt counts once', async () => {
    on(true);
    await start({ clocked: true });
    h().spot(4, 75, 1);
    await wait(3200);
    expect(h().kick().active).toBe(true);
    press({ x: 200, y: 400 }).up();
    await wait(50);
    expect(h().kick().active).toBe(false);
    await wait(12000);
    expect(h().game().log).toHaveLength(1);
  });
});

describe('your kick', () => {
  /** Your ball at a down and spot, the kick called, the meter up. */
  const meter = async (call: 'punt' | 'fieldGoal', ytg: number) => {
    await start({ clocked: true });
    h().spot(4, ytg);
    await wait(1500);
    h().callKick(call);
    await wait(200);
  };
  it('off: there is no kick to call', async () => {
    on(false);
    await meter('fieldGoal', 15);
    expect(h().kick().active).toBe(false);
  });
  it('hold and let go: a short field goal, struck clean, is good, and they have the ball', async () => {
    on(true);
    await meter('fieldGoal', 5);
    const f = press({ x: 200, y: 600 });
    await wait(950);
    f.up();
    await wait(200);
    expect(h().game().log).toHaveLength(0);
    await wait(8000);
    expect(h().game().log.map((r) => r.headline)).toEqual(['Field goal good']);
    expect(h().game().series.score).toEqual([3, 0]);
    expect(h().game().series.drive.offense).toBe(1);
  });
  it('slid well wide, the same kick misses', async () => {
    on(true);
    await meter('fieldGoal', 5);
    const f = press({ x: 200, y: 600 });
    f.move(360, 600);
    await wait(950);
    f.up();
    await wait(8000);
    expect(h().game().log.map((r) => r.headline)).toEqual(['Field goal no good']);
  });
  it('a tap does nothing, a touch taken away does nothing, and Escape is the picker again', async () => {
    on(true);
    await meter('punt', 70);
    press({ x: 200, y: 600 }).up();
    await wait(600);
    const f = press({ x: 200, y: 600 });
    await wait(900);
    f.cancel();
    await wait(2000);
    expect(h().kick().active).toBe(true);
    expect(h().game().log).toHaveLength(0);
    key('Escape');
    await wait(200);
    expect(h().kick().active).toBe(false);
    expect(h().stage()).toMatchObject({ kind: 'call' });
    expect(h().game().series.drive.down).toBe(4);
  });
  it('nothing a kick is given reaches the play engine', async () => {
    on(true);
    await meter('punt', 70);
    rec.sent.length = 0;
    const f = press({ x: 200, y: 600 });
    f.move(260, 560);
    await wait(900);
    f.up();
    await wait(1500);
    expect(rec.sent).toEqual([]);
    await wait(16000);
    expect(h().game().log).toHaveLength(1);
  });
});

describe('a punt run back', () => {
  /** Punts from one spot after another until one is run back (each spot rolls its own punt). */
  const untilReturned = async (offense: 0 | 1): Promise<void> => {
    for (let ytg = 80; ytg > 50; ytg--) {
      h().spot(4, ytg, offense);
      await wait(offense === 1 ? 200 : 1500);
      if (offense === 0) {
        h().callKick('punt');
        const f = press({ x: 200, y: 600 });
        await wait(1050);
        f.up();
      }
      for (let i = 0; i < 200 && h().kick().active; i++) await wait(50);
      if (hooks.play().yac?.kind && hooks.play().phase === 'live' && h().game().log.length === 0) return;
      await start({ clocked: true });
    }
    throw new Error('no punt was returned');
  };
  it('theirs: you carry it with the stick, live from the catch, and the game goes on once', async () => {
    on(true);
    await start({ clocked: true });
    await untilReturned(1);
    expect(h().stage()).toEqual({ kind: 'live' });
    const s0 = hooks.play(), man = s0.disks.find((d) => d.id === s0.yac!.carrierId)!;
    expect(man.side).toBe('offense');
    for (let i = 0; i < 400 && hooks.play().phase !== 'resolved'; i++) await wait(50);
    expect(h().game().log.map((r) => r.playId)).toEqual(['puntReturn']);
    await wait(6000);
    expect(h().game().log).toHaveLength(1);
    expect(['call', 'theirs']).toContain(h().stage().kind);
  });
  it('yours: you play a cover man', async () => {
    on(true);
    await start({ clocked: true });
    await untilReturned(0);
    expect(h().stage()).toEqual({ kind: 'theirs', step: 'live' });
    await wait(100);
    const s = hooks.play(), id = s.human?.id;
    expect(s.disks.find((d) => d.id === id)?.side).toBe('defense');
  });
});

describe('the start of a game', () => {
  it('goes straight to your call, with the feature on too', async () => {
    on(true);
    await start({ clocked: true });
    expect(h().stage()).toEqual({ kind: 'call' });
    expect(h().kick().active).toBe(false);
  });
});

describe('a league game', () => {
  /** The screen opened on a league game whose next step is a fourth-down kick by `team` (0: you). */
  const atKick = async (team: 0 | 1) => {
    const g = parityGames().find((x) => x.name === 'standard full length')!, run = startJob(g.ctx, g.job);
    for (let i = 0; i < 400; i++) {
      const p = run.peek();
      if (p?.kind === 'kick' && p.team === team) break;
      run.step();
    }
    const rows = () => run.view().log!.plays.length, before = rows();
    await start({ clocked: true, run, lineups: run.view().lineups, leagueRules: true });
    return { run, rows, before };
  };
  it('off: your staff\'s kick is words, as before', async () => {
    on(false);
    const { rows, before } = await atKick(0);
    expect(h().kick().active).toBe(false);
    expect(rows()).toBeGreaterThan(before);
  });
  it('on: you strike your staff\'s kick; the step waits for you, then the game goes on', async () => {
    on(true);
    const { rows, before } = await atKick(0);
    expect(h().kick().active).toBe(true);
    await wait(3000);
    expect(rows()).toBe(before);
    // It is the staff's call: Escape does not take it back.
    key('Escape');
    await wait(100);
    expect(h().kick().active).toBe(true);
    const f = press({ x: 200, y: 600 });
    await wait(1000);
    f.up();
    await wait(12000);
    expect(h().kick().active).toBe(false);
    expect(rows()).toBeGreaterThan(before);
    expect(['call', 'theirs', 'final']).toContain(h().stage().kind);
  });
  it('on: their kick is drawn, once', async () => {
    on(true);
    const { rows, before } = await atKick(1);
    expect(h().kick().active).toBe(true);
    const taken = rows();
    expect(taken).toBeGreaterThan(before);
    await wait(12000);
    expect(h().kick().active).toBe(false);
    expect(rows()).toBe(taken);
  });
  it('on: the stand hears a kick once, before its picture is over, and goes on through it', async () => {
    on(true);
    const boot = vi.spyOn(FeelSound.prototype, 'boot'), stand = vi.spyOn(FeelSound.prototype, 'stand'), frame = vi.spyOn(FeelSound.prototype, 'frame');
    const { run } = atTouchdown(1);
    await start({ clocked: true, run, lineups: run.view().lineups, leagueRules: true });
    h().watch();
    for (let i = 0; i < 900 && !h().kick().active; i++) await wait(50);
    expect(h().kick().active).toBe(true);
    boot.mockClear(); stand.mockClear(); frame.mockClear();
    let heardIn = false;
    for (let i = 0; i < 300 && h().kick().active; i++) {
      await wait(50);
      if (stand.mock.calls.length && h().kick().active) heardIn = true;
    }
    expect(heardIn).toBe(true);
    expect(boot).toHaveBeenCalledTimes(1);
    expect(stand).toHaveBeenCalledTimes(1);
    expect(frame.mock.calls.length).toBeGreaterThan(20);
    vi.restoreAllMocks();
  });
  /** A run whose next step is a touchdown and its extra point by `team`. */
  const atTouchdown = (team: 0 | 1) => {
    const g = parityGames().find((x) => x.name === 'standard full length')!, ahead = startJob(g.ctx, g.job), pat = PLAY_KINDS.indexOf('extraPoint');
    for (let n = 0; n < 400 && !ahead.view().done; n++) {
      const r = ahead.step();
      const row = r?.rows.find((k) => ahead.view().log!.plays[k]![COL.kind] === pat);
      // A try's row has the other side as the offense: the kickoff's receivers.
      if (row === undefined || ahead.view().log!.plays[row]![COL.offense] === team) continue;
      const run = startJob(g.ctx, g.job);
      for (let k = 0; k < n; k++) run.step();
      return { run, before: run.view().score as [number, number], after: ahead.view().score as [number, number] };
    }
    throw new Error('nobody scored');
  };
  for (const team of [0, 1] as const) {
    it(`on: watching, an extra point by team ${team} is drawn after the touchdown, and the score waits for it`, async () => {
      on(true);
      const { run, before, after } = atTouchdown(team);
      await start({ clocked: true, run, lineups: run.view().lineups, leagueRules: true });
      h().watch();
      for (let i = 0; i < 900 && !h().kick().active; i++) await wait(50);
      expect(h().kick().active).toBe(true);
      expect(h().game().series.score[team]).toBe(before[team] + 6);
      const rows = run.view().log!.plays.length;
      for (let i = 0; i < 300 && h().kick().active; i++) await wait(50);
      expect(h().game().series.score).toEqual(after);
      expect(run.view().log!.plays.length).toBeGreaterThanOrEqual(rows);
      expect(['call', 'theirs', 'final', 'presnap']).toContain(h().stage().kind);
    });
  }
  it('off: watching, the extra point is words with the touchdown, as before', async () => {
    on(false);
    const { run, after } = atTouchdown(1);
    await start({ clocked: true, run, lineups: run.view().lineups, leagueRules: true });
    h().watch();
    for (let i = 0; i < 900 && h().stage().step !== 'result' && h().stage().kind !== 'result'; i++) { await wait(50); expect(h().kick().active).toBe(false); }
    expect(h().game().series.score).toEqual(after);
  });
});

describe('what a kick leaves behind', () => {
  it('an extra point put away is the try to pick again, and kicked it counts once', async () => {
    on(true);
    await start({ clocked: true, leagueRules: true });
    for (let i = 0; i < 700 && !(h().stage().kind === 'call' && !h().kick().active); i++) await wait(50);
    h().scored();
    await wait(100);
    const pick = (): void => {
      const b = (rec.controls as unknown[]).flatMap(all).find((e) => e.className === 'try-opt')!;
      for (const f of b.listeners.get('click') ?? []) f({});
    };
    pick();
    await wait(200);
    expect(h().kick().active).toBe(true);
    key('Escape');
    await wait(100);
    expect(h().kick().active).toBe(false);
    expect(h().game().try?.option).toBeNull();
    const n = h().game().log.length;
    pick();
    await wait(200);
    const f = press({ x: 200, y: 600 });
    await wait(950);
    f.up();
    await wait(700);
    // In the air: nothing is told yet, in the game's log or the play log.
    expect(h().game().log).toHaveLength(n);
    const rows = h().log();
    for (let i = 0; i < 200 && h().game().log.length === n; i++) await wait(50);
    expect(h().game().log[n]!.playId).toBe('extraPoint');
    expect(h().log()).toBeGreaterThan(rows);
    expect(h().game().try).toBeNull();
  });
  it('a thumb left on the stick through the whistle into their punt is let go of, and the stick answers after it', async () => {
    on(true);
    let tried = 0;
    await start({ clocked: true });
    for (let ytg = 80; ytg > 60 && !tried; ytg -= 4) {
      h().spot(3, ytg, 1);
      await wait(1500);
      key('1');
      for (let i = 0; i < 200 && !(h().stage().step === 'live' && hooks.play().phase === 'live'); i++) await wait(50);
      const at = places().run, held = press(at);
      held.move(at.x + 20, at.y);
      for (let i = 0; i < 400 && !h().kick().active; i++) {
        await wait(50);
        if (h().stage().kind === 'theirs' && h().stage().step === 'call' && !h().kick().active && h().game().series.drive.down !== 4) break;
        if (h().stage().kind === 'call') break;
      }
      if (!h().kick().active) { held.up(); continue; }
      await wait(300);
      held.up();
      tried++;
      for (let i = 0; i < 500 && (h().kick().active || h().stage().kind === 'live'); i++) await wait(50);
      // On to a snap of theirs again: the stick has to steer.
      h().spot(1, 60, 1);
      await wait(1500);
      key('1');
      for (let i = 0; i < 200 && !(h().stage().step === 'live' && hooks.play().phase === 'live'); i++) await wait(50);
      rec.sent.length = 0;
      const f = press(at);
      f.move(at.x + 30, at.y - 30);
      await wait(150);
      expect((rec.sent as { type: string }[]).some((x) => x.type === 'defSteer' || x.type === 'steer')).toBe(true);
      f.up();
    }
    expect(tried).toBe(1);
  });
  it('a hold lost with the window is no kick', async () => {
    on(true);
    await start({ clocked: true });
    h().spot(4, 70);
    await wait(1500);
    h().callKick('punt');
    await wait(100);
    const f = press({ x: 200, y: 600 });
    await wait(600);
    f.cancel();
    await wait(3000);
    const g = press({ x: 200, y: 600 });
    await wait(40);
    g.up();
    await wait(300);
    expect(h().kick().active).toBe(true);
    expect(h().game().log).toHaveLength(0);
  });
});

describe('your extra point in a league game', () => {
  it('scored, picked, struck: drawn, then the touchdown\'s banner, and the game goes on once', async () => {
    on(true);
    // A house rule that makes every run a touchdown, so the first snap scores.
    const g = parityGames().find((x) => x.name === 'standard full length')!;
    const engine = { ...(g.ctx.game.engine as object), customRules: { list: [{ name: 'Runs score', when: [{ id: 'run' }], then: { id: 'touchdown' } }] } };
    const run = startJob({ ...g.ctx, game: { ...g.ctx.game, engine } } as typeof g.ctx, g.job);
    for (let i = 0; i < 60; i++) { const p = run.peek(); if (p?.kind === 'snap' && p.snap.offense === 0) break; run.step(); }
    await start({ clocked: true, run, lineups: run.view().lineups, leagueRules: true });
    const rows = (): number => run.view().log!.plays.length, before = rows(), score = run.view().series.score[0];
    key('r');
    key('1');
    await wait(500);
    key(' ');
    const picker = (): FakeEl | undefined => (rec.controls as unknown[]).flatMap(all).find((e) => e.className === 'try-opt');
    for (let i = 0; i < 400 && !picker(); i++) await wait(50);
    const click = (b: FakeEl): void => { for (const f of b.listeners.get('click') ?? []) f({}); };
    click(picker()!);
    await wait(200);
    expect(h().kick().active).toBe(true);
    // Put away, it is the try to pick again; nothing is taken until you let go.
    key('Escape');
    await wait(100);
    expect(h().kick().active).toBe(false);
    expect(rows()).toBe(before);
    click(picker()!);
    await wait(100);
    const f = press({ x: 200, y: 600 });
    await wait(950);
    f.up();
    for (let i = 0; i < 300 && h().kick().active; i++) await wait(50);
    expect(rows()).toBeGreaterThan(before);
    expect(run.view().series.score[0]).toBeGreaterThanOrEqual(score + 6);
    const taken = rows();
    expect(h().stage()).toEqual({ kind: 'result' });
    expect(rows()).toBe(taken);
    await wait(4000);
    expect(h().stage().kind).not.toBe('result');
  });
});

describe('your kickoff, behind late', () => {
  const cards = (): FakeEl[] => (rec.controls as unknown[]).flatMap(all).filter((e) => e.className === 'try-opt');
  const click = (b: FakeEl): void => { for (const f of b.listeners.get('click') ?? []) f({}); };
  it('onside: one kick, shown, and the game goes on from whoever has it', async () => {
    on(true);
    await start({ clocked: true });
    h().behind();
    await wait(200);
    const n = h().game().log.length;
    expect(cards()).toHaveLength(2);
    click(cards()[1]!);
    await wait(200);
    expect(h().kick().active).toBe(true);
    for (let i = 0; i < 300 && h().kick().active; i++) await wait(50);
    expect(h().game().log.slice(n).map((r) => r.playId)).toEqual(['onsideKick']);
    await wait(3000);
    expect(h().kick().active).toBe(false);
    expect(['call', 'theirs']).toContain(h().stage().kind);
  });
  it('deep: asked once, then their drive as ever', async () => {
    on(true);
    await start({ clocked: true });
    h().behind();
    await wait(200);
    click(cards()[0]!);
    for (let i = 0; i < 900 && !(h().stage().step === 'call' && !h().kick().active); i++) await wait(50);
    expect(cards()).toHaveLength(0);
    expect(h().stage()).toEqual({ kind: 'theirs', step: 'call' });
  });
  it('the keys answer it: 1 is deep, 2 is onside, and nothing else calls a defense under it', async () => {
    on(true);
    await start({ clocked: true });
    h().behind();
    await wait(200);
    key('5');
    key('s');
    await wait(100);
    expect(cards()).toHaveLength(2);
    key('2');
    await wait(200);
    expect(h().kick().active).toBe(true);
    for (let i = 0; i < 300 && h().kick().active; i++) await wait(50);
    expect(h().game().log.at(-1)!.playId).toBe('onsideKick');
  });
  it('off: no question', async () => {
    on(false);
    await start({ clocked: true });
    h().behind();
    await wait(200);
    expect(cards()).toHaveLength(0);
    expect(h().kick().active).toBe(false);
  });
});
