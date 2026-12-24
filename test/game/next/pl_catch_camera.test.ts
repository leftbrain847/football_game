/**
 * See the catch (Next gameplay, lane PL): while your pass is in the air the camera shows the man it is for and where it
 * comes down. The rule (src/game/next/pl_catch_camera.ts), then the real screen headless: a deep ball with it off (the
 * man is off the screen, as today) and on; the same tick of the same play either way, so nothing but the camera moved.
 */
import { describe, expect, it } from 'vitest';
import { camera, config, dotsNow, hooks, live, screenAt, stop, wait } from '../tap_screen_harness';
import { computeWindows, createPlay, DEFAULT_GAME_CONFIG, isReceiver, resolveConfig, step, type PlayerInput, type PlayState } from '../../../engine/src';
import { catchLook, CATCH_CAMERA, meantFor } from '../../../src/game/next/pl_catch_camera';
import { NEXT_FEATURES } from '../../../src/game/next';
import { NEXT_STORE } from '../../../src/client/game/next/panel';

const C = resolveConfig(DEFAULT_GAME_CONFIG);

/** A pass play, hiked, `ticks` in. */
function lined(playId: string, ticks: number, seed = 11): PlayState {
  let s = createPlay(C, { seed, down: 1, distance: 10, yardsToGoal: 65 });
  s = step(s, [{ type: 'callPlay', playId }], C);
  s = step(s, [{ type: 'snap' }], C);
  for (let i = 0; i < ticks; i++) s = step(s, [], C);
  return s;
}
/** One man standing at (20, 32) and a ball coming down at `to` in 2 s. */
function flying(to: { x: number; y: number }, ball = {}): PlayState {
  const s = lined('fourVerticals', 5);
  return {
    ...s,
    disks: s.disks.map((d) => (d.id === 'o1' ? { ...d, pos: { x: 20, y: 32 }, vel: { x: 0, y: 0 }, path: null } : d)).filter((d) => !isReceiver(d) || d.id === 'o1'),
    ball: { status: 'inFlight', from: { x: 26, y: 28 }, to, targetId: 'o1', style: 'touch', lateral: null, launchMs: s.timeMs, arriveMs: s.timeMs + 2000, ...ball } as PlayState['ball'],
  };
}

describe('who a ball in the air is for, and where to look', () => {
  it.each(['fourVerticals', 'smash', 'mesh', 'drive', 'slants'])('%s: a ball thrown at a man\'s catch dot is for him, whoever is nearer to that spot now', (playId) => {
    const s = lined(playId, 24);
    const windows = computeWindows(s, C, 0);
    expect(windows.length).toBeGreaterThan(2);
    for (const w of windows) {
      const thrown = step(s, [{ type: 'throwAt', x: w.throwNow.target.x, y: w.throwNow.target.y, style: 'touch' }], C);
      if (thrown.ball.status !== 'inFlight') continue;
      const to = w.throwNow.target;
      // (The ball's own miss taken out: this is about who, not how well.)
      expect(meantFor({ ...thrown, ball: { ...thrown.ball, to } }, C)?.id).toBe(w.receiverId);
    }
  });
  it('looks from him toward the landing spot, never so far that he leaves the screen', () => {
    const near = catchLook(flying({ x: 22, y: 36 }), C)!;
    expect(near.at.x).toBeCloseTo(20 + 2 * CATCH_CAMERA.leadShare);
    expect(near.at.y).toBeCloseTo(32 + 4 * CATCH_CAMERA.leadShare);
    const c = { ...CATCH_CAMERA, forNobodyYds: 60 };
    expect(catchLook(flying({ x: 0, y: 60 }), C, 0, c)!.at).toEqual({ x: 20 - c.maxLeadYds.x, y: 32 + c.maxLeadYds.y });
  });
  it('stays with the ball for a throw to nobody, a lateral, a held ball and a dead one', () => {
    const near = { x: 20, y: 33 };
    expect(catchLook(flying(near), C)?.id).toBe('o1');
    expect(catchLook(flying({ x: 20, y: 32 + CATCH_CAMERA.forNobodyYds + 1 }), C)).toBeNull();
    expect(catchLook(flying(near, { lateral: { kind: 'catch' } }), C)).toBeNull();
    expect(catchLook({ ...flying(near), ball: { status: 'held', carrierId: 'o0' } } as PlayState, C)).toBeNull();
    expect(catchLook({ ...flying(near), phase: 'resolved' }, C)).toBeNull();
  });
});

/** The deepest man's pass, thrown the same way each time: where he and the landing spot are on the screen, tick by tick. */
async function deepBall(on: boolean, w: number, h: number) {
  // This feature alone, or nothing: the others change the play itself.
  localStorage.setItem(NEXT_STORE.key, JSON.stringify({ on: true, off: NEXT_FEATURES.map((f) => f.id).filter((id) => !on || id !== 'pl') }));
  Object.assign(window, { localStorage });
  await live(w, h, 900);
  const g = hooks as unknown as { play: () => PlayState; send: (i: PlayerInput) => void };
  // Four men deep: the dot farthest downfield, tapped.
  const deep = [...dotsNow()].sort((a, b) => b.at.y - a.at.y)[0]!;
  g.send({ type: 'throwAt', x: deep.at.x, y: deep.at.y, style: 'touch' });
  const seen: { tick: number; share: number; man: boolean; spot: boolean; ball: string }[] = [];
  let launch = 0;
  for (let i = 0; i < 80; i++) {
    await wait(50);
    const s = g.play(), b = s.ball;
    if (b.status !== 'inFlight') { if (seen.length) break; continue; }
    launch ||= s.timeMs;
    const him = meantFor(s, config());
    if (!him) continue;
    const inside = (p: { x: number; y: number }) => p.x >= 0 && p.x <= w && p.y >= 0 && p.y <= h;
    seen.push({ tick: s.tick, share: (s.timeMs - launch) / (b.arriveMs - launch), man: inside(screenAt(him.pos)), spot: inside(screenAt(b.to)), ball: JSON.stringify([b.to, s.disks.map((d) => d.pos)]) });
  }
  const fov = camera().fov;
  stop();
  return { seen, fov };
}

describe.each([{ name: 'sideways', w: 844, h: 390 }, { name: 'upright', w: 390, h: 844 }])('a deep ball on the screen, held $name', ({ w, h }) => {
  it('the man is out of sight for the first half of the flight with it off, and in sight from the first tenth with it on', async () => {
    const off = await deepBall(false, w, h), on = await deepBall(true, w, h);
    const lost = (r: typeof on, from: number, to: number) => r.seen.filter((s) => s.share >= from && s.share <= to && !s.man).length;
    expect(off.seen.length).toBeGreaterThan(15);
    expect(lost(off, 0.1, 0.4)).toBe(off.seen.filter((s) => s.share >= 0.1 && s.share <= 0.4).length);
    expect(lost(on, 0.1, 1)).toBe(0);
    expect(on.seen.filter((s) => !s.spot)).toEqual([]);
  });
  it('is only the camera: the same play, tick for tick, on or off, through the same lens', async () => {
    const off = await deepBall(false, w, h), on = await deepBall(true, w, h);
    expect(on.seen.map((s) => [s.tick, s.ball])).toEqual(off.seen.map((s) => [s.tick, s.ball]));
    expect(on.fov).toBeCloseTo(off.fov, 3);
  });
});
