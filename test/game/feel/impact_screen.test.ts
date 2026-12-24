/**
 * Big hits and vibration through the game screen itself (../tap_screen_harness.ts): off does nothing at all; on, the
 * engine takes the same ticks and inputs as off. The hit thresholds are lowered so the play's tackle counts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { camera, hooks, key, lineUp, rec, stop, wait } from '../tap_screen_harness';
import { FeelImpact } from '../../../src/client/game/feel_impact';
import { DEFAULT_IMPACT } from '../../../src/game/feel/impact';
import { NEXT_STORE } from '../../../src/client/game/next/panel';
import { NEXT_FEATURES } from '../../../src/game/next';
import type { PlayState } from '../../../engine/src';

const kept = { hold: DEFAULT_IMPACT.hold.minStrength, kick: DEFAULT_IMPACT.kick.minStrength };
const buzz = vi.fn();
let reduced = false;

beforeEach(() => {
  DEFAULT_IMPACT.hold.minStrength = DEFAULT_IMPACT.kick.minStrength = 0;
  reduced = false;
  buzz.mockClear();
  vi.stubGlobal('navigator', { vibrate: buzz });
  vi.stubGlobal('matchMedia', () => ({ matches: reduced }));
});
afterEach(() => {
  DEFAULT_IMPACT.hold.minStrength = kept.hold;
  DEFAULT_IMPACT.kick.minStrength = kept.kick;
  vi.restoreAllMocks();
});

/** A run, hiked and left to end: what the engine was handed, the frames held and where the camera was each frame. */
async function playRun(feel: boolean, onFrozen: () => void = () => {}) {
  stop();
  Object.assign(window, { localStorage });
  // Only the feel parts: the engine's Next features stay off, so the two runs play the same football.
  localStorage.setItem(NEXT_STORE.key, JSON.stringify({ on: feel, off: NEXT_FEATURES.map((f) => f.id) }));
  await lineUp(390, 844, 'run');
  rec.steps.length = 0;
  let frozen = 0;
  const real = FeelImpact.prototype.frame;
  const spy = vi.spyOn(FeelImpact.prototype, 'frame').mockImplementation(function (this: FeelImpact, dtMs: number) {
    const held = real.call(this, dtMs);
    if (held) { frozen++; onFrozen(); }
    return held;
  });
  key(' ');
  for (let i = 0; i < 1000 && hooks.play().phase !== 'resolved'; i++) await wait(16);
  await wait(400);
  spy.mockRestore();
  expect(hooks.play().phase).toBe('resolved');
  // Up to the whistle: how many ticks follow it depends only on how long the test waited.
  const steps = rec.steps.filter((s) => (s.state as PlayState).phase !== 'resolved').map((s) => ({ state: s.state, inputs: s.inputs }));
  return { steps, frozen, end: hooks.play(), eye: camera().position.clone() };
}

describe('big hits on the game screen', () => {
  it('switched off: no hold, no buzz', async () => {
    const off = await playRun(false);
    expect(off.frozen).toBe(0);
    expect(buzz).not.toHaveBeenCalled();
  });

  it('switched on: holds and buzzes, and the engine takes exactly the same ticks and inputs', async () => {
    const off = await playRun(false);
    const on = await playRun(true);
    expect(on.frozen).toBeGreaterThan(0);
    // Two holds at most, each no longer than the longest.
    expect(on.frozen).toBeLessThanOrEqual(2 * Math.ceil(DEFAULT_IMPACT.hold.maxMs / 16));
    expect(buzz).toHaveBeenCalledWith([...DEFAULT_IMPACT.buzz.snap]);
    expect(on.steps).toEqual(off.steps);
    expect(on.end).toEqual(off.end);
  });

  it('reduced motion: no hold, the buzz stays', async () => {
    reduced = true;
    const on = await playRun(true);
    expect(on.frozen).toBe(0);
    expect(buzz).toHaveBeenCalled();
  });

  it('a press ends a hold at once', async () => {
    DEFAULT_IMPACT.hold.minMs = DEFAULT_IMPACT.hold.maxMs = 5000;
    try {
      // A key that does nothing else, pressed on every held frame: each hold lasts that one frame.
      const on = await playRun(true, () => key('z'));
      expect(on.frozen).toBeGreaterThan(0);
      expect(on.frozen).toBeLessThanOrEqual(2);
    } finally {
      DEFAULT_IMPACT.hold.minMs = 40;
      DEFAULT_IMPACT.hold.maxMs = 90;
    }
  });
});

describe('the kick on a camera', () => {
  const kicked = (distM: number) => {
    const feel = new FeelImpact();
    const at = (x: number, y: number, vx: number) => ({ pos: { x, y }, vel: { x: vx, y: 0 }, body: { weightLb: 225 } });
    const before = { disks: [{ id: 'd', ...at(0, 0, 30) }, { id: 'c', ...at(1, 0, 0) }], ball: { status: 'held', carrierId: 'c' }, yac: null };
    feel.tick(before as unknown as PlayState, [{ type: 'tackle', tacklerId: 'd', carrierId: 'c', timeMs: 0, yards: 0 }], { impact: true, haptics: false, youId: null });
    const camera = { position: { x: 0, y: 0, z: distM }, fov: 14, rotateZ: vi.fn() };
    let far = 0;
    for (let t = 0; t < 400; t += 4) {
      feel.frame(4);
      camera.position = { x: 0, y: 0, z: distM };
      feel.moveCamera(camera, { x: 0, y: 0, z: 0 }, 0);
      far = Math.max(far, Math.hypot(camera.position.x, camera.position.z - distM));
    }
    return { far, share: far / (2 * distM * Math.tan((7 * Math.PI) / 180)), camera };
  };
  it('is at most 1% of the screen height, far or close, and leaves the camera alone once over', () => {
    expect(kicked(100).far).toBeCloseTo(DEFAULT_IMPACT.kick.peakM, 2);
    for (const d of [20, 100, 160]) expect(kicked(d).share).toBeLessThanOrEqual(DEFAULT_IMPACT.kick.maxScreenShare + 1e-9);
    const { camera } = kicked(100);
    expect(camera.position).toEqual({ x: 0, y: 0, z: 100 });
    expect(camera.rotateZ).toHaveBeenCalled();
  });
});
