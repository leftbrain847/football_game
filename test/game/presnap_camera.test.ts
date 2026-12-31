/**
 * The camera before the snap (J, 2026-12-21; docs/decisions/presnap_camera.md): the run stick turns it, the turn holds
 * for the dial's seconds from the snap, then eases back; nothing else recenters it, and nothing reaches the simulation.
 * The pure rules, then the game screen run headless (./tap_screen_harness.ts).
 */
import { describe, expect, it, vi } from 'vitest';
import { camera, hooks, key, lineUp, places, press, rec, stop, wait } from './tap_screen_harness';
import { DEFAULT_CONTROL_PLACES, DEFAULT_CONTROLS } from '../../src/game';
import { DEFAULT_PRESNAP_CAMERA as C, HOLD_LOCK, holdDialCentre, holdStep, scrollHold, startHold, stickTurn } from '../../src/game/presnap_camera';
import type { PlayState, PlayerInput } from '../../engine/src';
import { NEXT_STORE } from '../../src/client/game/next/panel';

const T = DEFAULT_CONTROLS.touch.dial;

describe('the rules', () => {
  it('the stick turns by how far to the side it is; up and down turn nothing', () => {
    expect(stickTurn(0, 50, 8)).toBe(0);
    expect(stickTurn(8, 50, 8)).toBe(0);
    expect(stickTurn(29, 50, 8)).toBeCloseTo(0.5, 9);
    expect(stickTurn(-80, 50, 8)).toBe(-1);
  });

  it('the seconds scroll up and down in whole steps, within the limits', () => {
    expect(C.holdS).toBe(3);
    expect(scrollHold(3, C.pxPerStep * 2)).toBe(5);
    expect(scrollHold(3, -C.pxPerStep)).toBe(2);
    expect(scrollHold(3, C.pxPerStep - 1)).toBe(3);
    expect(scrollHold(3, -1000)).toBe(C.minHoldS);
    expect(scrollHold(3, (C.maxHoldS - 3) * C.pxPerStep)).toBe(C.maxHoldS);
    // One past the longest: the lock, and back down from it (J, 2026-12-31).
    expect(scrollHold(3, 1000)).toBe(HOLD_LOCK);
    expect(scrollHold(HOLD_LOCK, 0)).toBe(HOLD_LOCK);
    expect(scrollHold(HOLD_LOCK, -C.pxPerStep)).toBe(C.maxHoldS);
    expect(holdStep({ offsetDeg: 20, holdS: HOLD_LOCK, elapsedS: 500 }, 500).offsetDeg).toBe(20);
  });

  it('holds for its time, then eases back to center once', () => {
    expect(startHold(0, 3)).toBeNull();
    let h = startHold(40, 3)!;
    let r = holdStep(h, 2.99);
    expect(r.offsetDeg).toBe(40);
    r = holdStep(r.hold!, 0.01 + C.easeS / 2);
    expect(r.offsetDeg).toBeCloseTo(20, 6);
    r = holdStep(r.hold!, C.easeS);
    expect(r).toEqual({ hold: null, offsetDeg: 0 });
    h = startHold(-30, 0)!;
    expect(holdStep(h, C.easeS).offsetDeg).toBe(0);
  });

  it('the seconds dial sits over the run stick, under it when the stick is placed at the top', () => {
    expect(holdDialCentre({ x: 82, y: 696 }, 58, 162)).toEqual({ x: 82, y: 696 - 58 - C.gapPx - C.dialR });
    expect(holdDialCentre({ x: 82, y: 220 }, 58, 162).y).toBeGreaterThan(220);
  });
});

type Hooks = { camYaw: () => number; presnapCam: () => { holdS: number; turned: boolean; holding: unknown }; play: () => PlayState; stage: () => { kind: string } };
const game = () => hooks as unknown as Hooks;
const yaw = () => game().camYaw();
const R = DEFAULT_CONTROL_PLACES.radiusPx;
const dialAt = () => holdDialCentre(places().run, R.run, DEFAULT_CONTROL_PLACES.safe[innerWidth()].top);
const innerWidth = () => (camera().aspect > 1 ? 'landscape' : 'portrait') as 'landscape' | 'portrait';

/** The thumb on the run stick, held to one side for `ms`, then lifted. */
async function turn(ms = 500, dir = 1): Promise<number> {
  const s = places().run;
  const f = press(s);
  f.move(s.x + dir * T.radiusPx, s.y);
  await wait(ms);
  f.up();
  await wait(50);
  return yaw();
}
/** The seconds dial scrolled `steps` up (down when negative). */
async function scroll(steps: number): Promise<void> {
  const d = dialAt();
  const f = press(d);
  f.move(d.x, d.y - steps * C.pxPerStep);
  f.up();
  await wait(20);
}
const snap = async () => {
  rec.sent.length = 0;
  key(' ');
  await wait(20);
};

const CASES = [
  { play: 'pass', w: 390, h: 844 },
  { play: 'run', w: 390, h: 844 },
  { play: 'pass', w: 844, h: 390 },
  { play: 'run', w: 844, h: 390 },
  { play: 'run', w: 360, h: 640 },
] as const;

describe.each(CASES)('in the game, a $play at $w x $h', ({ play, w, h }) => {
  it('the stick turns the camera before the snap; the turn holds 3 seconds from the snap, then centers', async () => {
    await lineUp(w, h, play);
    expect(yaw()).toBe(0);
    expect(game().presnapCam().turned).toBe(false);
    const turned = await turn();
    expect(turned).toBeGreaterThan(10);
    expect(game().presnapCam()).toMatchObject({ holdS: 3, turned: true });
    // Before the snap it stays as long as you like.
    await wait(5000);
    expect(yaw()).toBe(turned);
    await snap();
    await wait(2800);
    expect(yaw()).toBeCloseTo(turned, 6);
    await wait(200 + C.easeS * 500);
    expect(yaw()).toBeGreaterThan(0);
    expect(yaw()).toBeLessThan(turned);
    await wait(C.easeS * 1000);
    expect(yaw()).toBe(0);
    expect(game().presnapCam().holding).toBeNull();
  });

  it('a scrolled number holds that long instead, and the next snap is back to centered and 3', async () => {
    // The run, with Next gameplay off: on (the default), Run blocking, Run defense, Pursuit, At the line or Smarter defense
    // gets this run down sooner, and the next line-up centers the camera before its 5 seconds are up.
    if (play === 'run') {
      localStorage.setItem(NEXT_STORE.key, JSON.stringify({ on: false, off: [] }));
      Object.assign(window, { localStorage });
    }
    await lineUp(w, h, play);
    const turned = await turn(500, -1);
    expect(turned).toBeLessThan(-10);
    // Longer on a run; shorter on a pass (a QB left standing is sacked before 5 s, and the next snap centers anyway).
    const steps = play === 'run' ? 1 : -2, // (one on a run: with the contact physics this run is over inside 5 s)
       set = C.holdS + steps;
    await scroll(steps);
    expect(game().presnapCam().holdS).toBe(set);
    await snap();
    await wait(set * 1000 - 200);
    expect(yaw()).toBeCloseTo(turned, 6);
    await wait(400 + C.easeS * 1000);
    expect(yaw()).toBe(0);
    // Play it out, then the next snap.
    for (let i = 0; i < 60 && game().stage().kind !== 'call'; i++) {
      await wait(1000);
      key(' ');
    }
    expect(game().stage().kind).toBe('call');
    expect(game().presnapCam()).toMatchObject({ holdS: 3, turned: false, holding: null });
    expect(yaw()).toBe(0);
  });
});

describe('what does not recenter it, and what stops the clock', () => {
  it('a thumb on the stick after the snap, and a throw, leave the hold alone', async () => {
    await lineUp(390, 844, 'pass');
    const turned = await turn();
    await snap();
    await wait(400);
    const s = places().run;
    const f = press(s);
    f.move(s.x, s.y - 20);
    await wait(300);
    f.up();
    press({ x: 195, y: 250 }).up();
    await wait(1800);
    expect((rec.sent as PlayerInput[]).some((i) => i.type === 'throwAt')).toBe(true);
    expect(yaw()).toBeCloseTo(turned, 6);
    await wait(700 + C.easeS * 1000);
    expect(yaw()).toBe(0);
  });

  it('the pause menu holds the timer', async () => {
    await lineUp(390, 844, 'run');
    const turned = await turn();
    await snap();
    await wait(1000);
    key('m');
    await wait(8000);
    expect(yaw()).toBeCloseTo(turned, 6);
    key('Escape');
    await wait(1700);
    expect(yaw()).toBeCloseTo(turned, 6);
    await wait(600 + C.easeS * 1000);
    expect(yaw()).toBe(0);
  });

  it('a turn made by swiping the field after the snap stays', async () => {
    await lineUp(390, 844, 'run');
    await turn();
    await snap();
    await wait(300);
    const d = places().camera;
    const f = press({ x: d.x, y: d.y - 35 });
    f.move(d.x + 40, d.y - 18);
    f.up();
    const set = yaw();
    await wait(3400);
    expect(game().stage().kind).not.toBe('call');
    expect(yaw()).toBe(set);
    expect(set).not.toBe(0);
  });

  it('a stick held into the snap stops turning, and a tap on the stick turns nothing', async () => {
    await lineUp(390, 844, 'run');
    const s = places().run;
    press(s).up();
    await wait(300);
    expect(yaw()).toBe(0);
    expect(game().presnapCam().turned).toBe(false);
    const f = press(s);
    f.move(s.x + T.radiusPx, s.y);
    await wait(400);
    await snap();
    const at = yaw();
    await wait(1000);
    expect(yaw()).toBeCloseTo(at, 6);
    f.up();
    await wait(100);
    expect((rec.sent as PlayerInput[]).filter((i) => i.type === 'move' || i.type === 'lateral')).toEqual([]);
  });
});

describe('the stick as a control', () => {
  it('held to one side it keeps turning (to the dial\'s limit), never picked up to be moved', async () => {
    // The screen stores through `window.localStorage`: give it the harness's.
    Object.assign(window, { localStorage });
    await lineUp(390, 844, 'run');
    const turned = await turn(2000);
    expect(turned).toBe(60);
    expect(JSON.stringify(localStorage.getItem('football-game.control-places.v2'))).toBe('null');
    await snap();
    await wait(100);
    expect(hooks.play().phase).toBe('live');
  });
});

describe('a resting thumb', () => {
  it('held still on the stick for a second, then pushed, still turns; held much longer it picks the stick up', async () => {
    // The screen stores through `window.localStorage`: give it the harness's.
    Object.assign(window, { localStorage });
    await lineUp(390, 844, 'run');
    const s = places().run;
    let f = press(s);
    await wait(1000);
    f.move(s.x + T.radiusPx, s.y);
    await wait(500);
    f.up();
    await wait(50);
    expect(yaw()).toBeGreaterThan(10);
    const before = yaw();
    f = press(s);
    await wait(1600);
    f.move(s.x + 40, s.y - 40);
    await wait(200);
    f.up();
    await wait(50);
    expect(yaw()).toBe(before);
    expect(localStorage.getItem('football-game.control-places.v2')).not.toBeNull();
  });
});

describe('presentation only', () => {
  const played = async (turnFirst: boolean) => {
    await lineUp(390, 844, 'run');
    if (turnFirst) await turn();
    else await wait(550);
    rec.steps.length = 0;
    await snap();
    for (let i = 0; i < 400 && game().play().phase !== 'resolved'; i++) await wait(50);
    expect(game().play().phase).toBe('resolved');
    const out = { sent: [...rec.sent], play: structuredClone(game().play()) };
    const steps = [...rec.steps] as { state: PlayState; inputs: PlayerInput[] }[];
    const config = rec.config;
    stop();
    return { ...out, steps, config };
  };

  it('a turned camera hands the simulation the same inputs and gets the same play; the logged inputs replay it bit for bit', async () => {
    const straight = await played(false), turned = await played(true);
    expect(turned.sent).toEqual(straight.sent);
    expect(turned.play).toEqual(straight.play);
    const { step } = await vi.importActual<typeof import('../../engine/src')>('../../engine/src');
    let s = turned.steps[0]!.state;
    for (const t of turned.steps) {
      expect(t.state).toEqual(s);
      s = step(s, t.inputs, turned.config as Parameters<typeof step>[2]);
      if (s.phase === 'resolved') break;
    }
    expect(s).toEqual(turned.play);
  });
});

describe('a thumb that never leaves the stick', () => {
  /** A run hiked with the stick held, watched to the whistle; `after` is what the thumb does once the back has it. */
  async function run(after: 'untouched' | 'rests' | 'pushes' | 'lifts'): Promise<{ path: string[]; steers: number }> {
    await lineUp(390, 844, 'run');
    const s = places().run;
    let f = after === 'untouched' ? null : press(s);
    f?.move(s.x + T.radiusPx, s.y);
    await wait(300);
    await snap();
    await wait(900);
    if (after === 'pushes') f!.move(s.x - T.radiusPx, s.y);
    if (after === 'lifts') {
      f!.up();
      f = press(s);
      f.move(s.x - T.radiusPx, s.y);
    }
    const path: string[] = [];
    for (let i = 0; i < 40 && hooks.play().phase === 'live'; i++) {
      await wait(500);
      const { ball, disks } = hooks.play();
      path.push(JSON.stringify(ball.status === 'held' ? disks.find((d) => d.id === ball.carrierId)?.pos : null));
    }
    expect(hooks.play().phase).not.toBe('live');
    const steers = (rec.sent as PlayerInput[]).filter((i) => i.type === 'steer').length;
    f?.up();
    stop();
    return { path, steers };
  }

  it('on a run the back runs on as if the stick were never touched, to the whistle; lifting and pressing again steers', async () => {
    const untouched = await run('untouched');
    for (const after of ['rests', 'pushes'] as const) expect(await run(after), after).toEqual(untouched);
    expect(untouched.steers).toBe(0);
    expect((await run('lifts')).steers).toBeGreaterThan(0);
  });
});
