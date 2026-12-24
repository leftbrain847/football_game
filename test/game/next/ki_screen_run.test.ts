/** Kicking on the real game screen, run headless (../tap_screen_harness.ts): with a finger, with keys, off, and interrupted. */
import { beforeEach, describe, expect, it } from 'vitest';
import { hooks, key, press, rec, start, wait } from '../tap_screen_harness';
import type { GameState } from '../../../src/game';
import { NEXT_STORE } from '../../../src/client/game/next/panel';

interface KiHooks { spot(down: number, ytg: number, offense?: 0 | 1): void; kick(): { active: boolean }; callKick(call: 'punt' | 'fieldGoal'): void; game(): GameState; stage(): { kind: string; step?: string } }
const h = () => hooks as unknown as KiHooks;
const on = (v: boolean) => localStorage.setItem(NEXT_STORE.key, JSON.stringify({ on: v, off: [] }));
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
    await wait(12000);
    expect(h().kick().active).toBe(false);
    expect(h().game().log.map((r) => r.playId)).toEqual(['punt']);
    expect(h().game().series.drive.offense).toBe(0);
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
    await wait(9000);
    expect(h().game().log.map((r) => r.playId)).toEqual(['punt']);
  });
});
