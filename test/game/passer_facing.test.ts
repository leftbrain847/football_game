import { describe, expect, it } from 'vitest';
import { createPlay, DEFAULT_GAME_CONFIG, deepMerge, renderView, resolveConfig, step, type PlayState, type RenderView } from '../../engine/src';
import { DEFAULT_MOTION_PICK, newPickState, pickMotion, shownFacing, type MotionInput } from '../../src/game';

const cfg = resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, {}));
const YARD_M = 0.9144, BACKWARD_SHARE = 0.5;

/** The QB's heading and action as the screen draws them (World.frame's inputs to pickMotion). */
function qbLook(s: PlayState) {
  const v: RenderView = renderView(s, cfg);
  const p = v.players.find((x) => x.role === 'QB' && x.side === 'offense')!;
  const live = v.phase !== 'presnap';
  const facing = shownFacing(p, v);
  const along = Math.cos(facing) * p.vel.x + Math.sin(facing) * p.vel.y;
  const input: MotionInput = {
    id: p.id, role: p.role, side: p.side, action: p.action, playType: v.playType, timeMs: v.timeMs, tick: v.tick, events: v.events,
    speedMps: Math.hypot(p.vel.x, p.vel.y) * YARD_M, carrying: v.ball.carrierId === p.id && live, dead: false,
    backward: along < -BACKWARD_SHARE * Math.hypot(p.vel.x, p.vel.y),
  };
  const pick = pickMotion(newPickState(), input, DEFAULT_MOTION_PICK).pick;
  return { facing, action: pick.action, engineAction: p.action, playType: v.playType };
}

describe('the passer is drawn downfield and alive until the throw', () => {
  it('pre-snap, through the drop, and just before release he faces downfield and plays a non-idle action', () => {
    let s: PlayState = createPlay(cfg, { seed: 3, down: 1, distance: 10, yardsToGoal: 70 });
    const pre = qbLook(s);
    expect(pre.playType).toBe('pass');
    expect(Math.cos(pre.facing)).toBeCloseTo(0);
    expect(Math.sin(pre.facing)).toBeCloseTo(1);
    expect(pre.action).not.toBe('idle');

    s = step(s, [{ type: 'snap' }], cfg);
    const snapMs = s.timeMs;
    for (let i = 0; i < 200 && s.timeMs < snapMs + 500; i++) s = step(s, [{ type: 'steer', x: 0, y: 0 }], cfg);
    const after = qbLook(s);
    expect(Math.sin(after.facing)).toBeCloseTo(1);
    expect(after.action).not.toBe('idle');

    const receiverId = s.disks.find((d) => d.role === 'WR' && d.side === 'offense')!.id;
    for (let i = 0; i < 400; i++) {
      const before = qbLook(s);
      const next = step(s, [{ type: 'throw', receiverId }], cfg);
      if (next.ball.status === 'inFlight') {
        expect(Math.sin(before.facing)).toBeCloseTo(1);
        expect(before.action).not.toBe('idle');
        return;
      }
      s = step(s, [{ type: 'steer', x: 0, y: 0 }], cfg);
    }
    throw new Error('the ball was never released');
  });
});
