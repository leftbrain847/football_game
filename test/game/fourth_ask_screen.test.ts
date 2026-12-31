/** Your fourth down on the real game screen, run headless (./tap_screen_harness.ts): asked, answered, changed, and off. */
import { beforeEach, describe, expect, it } from 'vitest';
import { hooks, key, press, start, wait } from './tap_screen_harness';
import type { FourthDownCall } from '../../engine/src';
import { startJob } from '../../src/league';
import { standardGames } from '../league/stepper_fixtures';
import { COL, PLAY_KINDS } from '../../src/league/playlog';
import { NEXT_FEATURES } from '../../src/game/next';
import { NEXT_PT } from '../../src/game/next/pt';
import { NEXT_STORE } from '../../src/client/game/next/panel';

interface Hooks { kick(): { active: boolean }; stage(): { kind: string; step?: string }; fourth(): FourthDownCall[] | null; answerFourth(call: FourthDownCall): void }
const h = () => hooks as unknown as Hooks;
/** The choices up now (null: no question), and an answer as its button gives it. */
const asked = () => h().fourth(), tap = (call: FourthDownCall) => h().answerFourth(call);
const kicking = (v: boolean) => localStorage.setItem(NEXT_STORE.key, JSON.stringify({ on: v, off: [...NEXT_FEATURES, NEXT_PT].map((f) => f.id).filter((id) => id !== 'ki') }));
beforeEach(() => {
  (window as unknown as { localStorage: Storage }).localStorage = localStorage;
});

/** The screen opened on your fourth down, your staff about to `call`. */
async function atFourth(call: 'go' | 'kick', fourthAsk: boolean | 'as shipped' = true, seat: 0 | 1 = 0) {
  const g = standardGames().find((x) => x.name === 'standard full length')!, run = startJob(g.ctx, g.job);
  for (let i = 0; i < 400; i++) {
    const f = run.fourthDown({ team: seat });
    if (f?.team === seat && f.allowed.length > 1 && (f.call === 'go') === (call === 'go')) break;
    run.step({ team: seat });
  }
  const log = () => run.view().log!.plays, before = log().length;
  await start({ clocked: true, run, seat, lineups: seat ? [run.view().lineups[1], run.view().lineups[0]] : run.view().lineups, leagueRules: true, ...(fourthAsk === 'as shipped' ? {} : { fourthAsk }) });
  await wait(1500);
  return { run, log, before, kind: () => PLAY_KINDS[log()[before]![COL.kind]!] };
}

describe('your fourth down', () => {
  it('your staff would kick: you are asked, and nothing is taken until you answer', async () => {
    kicking(true);
    const { log, before } = await atFourth('kick');
    expect(h().kick().active).toBe(false);
    expect(asked()).toContain('go');
    expect(asked()!.length).toBeGreaterThan(1);
    expect(log().length).toBe(before);
  });
  it('go for it: the play picker, its kicks still on offer, and the play you pick is snapped on fourth down', async () => {
    kicking(true);
    const { log, before, kind } = await atFourth('kick');
    tap('go');
    expect(asked()).toBeNull();
    key('1');
    await wait(300);
    expect(h().stage().kind).toBe('presnap');
    key(' ');
    await wait(12000);
    expect(log().length).toBeGreaterThan(before);
    expect(kind()).toBe('scrimmage');
    expect(log()[before]![COL.down]).toBe(4);
  });
  it('punt when your staff goes for it: struck by you; Escape is the question again', async () => {
    kicking(true);
    const { log, before, kind } = await atFourth('go');
    const call = asked()!.find((c) => c !== 'go')!;
    tap(call);
    await wait(200);
    expect(h().kick().active).toBe(true);
    key('Escape');
    await wait(200);
    expect(h().kick().active).toBe(false);
    expect(asked()).toContain('go');
    expect(log().length).toBe(before);
    tap(call);
    await wait(200);
    const f = press({ x: 200, y: 600 });
    await wait(1000);
    f.up();
    await wait(12000);
    expect(kind()).toBe(call);
  });
  it('with Kicking off your kick is taken in words', async () => {
    kicking(false);
    const { log, before, kind } = await atFourth('go');
    const call = asked()!.find((c) => c !== 'go')!;
    tap(call);
    await wait(100);
    expect(log().length).toBeGreaterThan(before);
    expect(kind()).toBe(call);
  });
  it('go, then a kick after all from the play picker', async () => {
    kicking(true);
    const { log, before } = await atFourth('kick');
    const call = asked()!.find((c) => c !== 'go')!;
    tap('go');
    tap(call);
    await wait(200);
    expect(h().kick().active).toBe(true);
    // Out of it: the play picker, not the question again.
    key('Escape');
    await wait(200);
    expect(asked()).toBeNull();
    expect(h().stage().kind).toBe('call');
    expect(log().length).toBe(before);
  });
  it('away, with a timeout first: still asked, and the kick is yours', async () => {
    kicking(false);
    const { run, log, before, kind } = await atFourth('go', true, 1);
    const left = run.view().clock.timeouts[1];
    key('o');
    await wait(100);
    expect(asked()).toContain('go');
    const call = asked()!.find((c) => c !== 'go')!;
    tap(call);
    await wait(100);
    const spent = run.view().clock.timeouts[1];
    expect(kind()).toBe(call);
    expect(log()[before]![COL.offense]).toBe(1);
    expect(spent).toBe(left > 0 ? left - 1 : 0);
  });
  it('Go, then Watch: it is your staff\'s call again', async () => {
    kicking(false);
    const { log, before, kind } = await atFourth('kick');
    tap('go');
    (hooks as unknown as { watch(): void }).watch();
    await wait(3000);
    expect(log().length).toBeGreaterThan(before);
    expect(kind()).not.toBe('scrimmage');
  });
  it('a digit answers, and no other key picks a play past the question', async () => {
    kicking(true);
    await atFourth('kick');
    key('r');
    expect(asked()).toContain('go');
    key('1');
    expect(asked()).toBeNull();
    expect(h().stage().kind).toBe('call');
  });
  it('on as shipped: a league game asks without being told to', async () => {
    kicking(true);
    await atFourth('kick', 'as shipped');
    expect(asked()).toContain('go');
  });
  it('off: your staff kicks, as before', async () => {
    kicking(true);
    await atFourth('kick', false);
    expect(asked()).toBeNull();
    expect(h().kick().active).toBe(true);
  });
});
