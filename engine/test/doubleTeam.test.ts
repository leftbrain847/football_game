/**
 * Double teams hold their side (J, 2026-12-06: "occasional pulling lineman glitches side to side"): the second man
 * in a block (a puller who doubles, most often) was placed on the side opposite the one he stood on, every tick,
 * so he jumped about 1.5 yd across and back each 50 ms. Now his side is picked when he joins (`line.double`) and he
 * slides over, never jumps.
 */
import { describe, expect, it } from 'vitest';
import { createPlay, DEFAULT_GAME_CONFIG, resolveConfig, step, type PlayerInput, type PlayState } from '../src';
import { beforeEv } from './before_ev';

const CFG = resolveConfig(DEFAULT_GAME_CONFIG);
const TICK_S = CFG.sim.tickMs / 1000;
/** A lineman's sideways speed past this (yd/s), one way then the other on the next tick, is a reversal. */
const FAST = 2;

/** Gap and zone runs both ways and two passes on a few seeds: linemen's sideways reversals; how far a run double's second man moves across it a tick. */
function measure(seeds: number) {
  let reversals = 0, maxJump = 0, doubles = 0;
  const calls: PlayerInput[] = [
    ...['power', 'counter', 'insideZone'].flatMap((runId) => [1, -1].map((dir) => ({ type: 'setRun', runId, dir }) as PlayerInput)),
    { type: 'callPlay', playId: 'slants' },
    { type: 'callPlay', playId: 'mesh' },
  ];
  for (let seed = 1; seed <= seeds; seed++) for (const call of calls) {
    let s: PlayState = step(createPlay(CFG, { seed, down: 1, distance: 10, yardsToGoal: 60 }), [call, { type: 'snap' }], CFG);
    const ol = s.disks.filter((d) => d.role === 'OL').map((d) => d.id);
    const lastV: Record<string, number> = {};
    const lastAcross: Record<string, number> = {};
    for (let k = 0; k < 400 && s.phase !== 'resolved'; k++) {
      const prev = s;
      s = step(s, [], CFG);
      if (!s.line || s.phase !== 'live') continue;
      for (const id of ol) {
        const a = prev.disks.find((d) => d.id === id), b = s.disks.find((d) => d.id === id);
        if (!a || !b) continue;
        const vx = (b.pos.x - a.pos.x) / TICK_S;
        const was = lastV[id];
        if (was !== undefined && Math.abs(vx) > FAST && Math.abs(was) > FAST && Math.sign(vx) !== Math.sign(was)) reversals++;
        lastV[id] = vx;
        const e = s.line.engagements.find((x) => x.blockerIds[1] === id);
        if (!e?.drive) { delete lastAcross[id]; continue; }
        doubles++;
        // Where he stands across the block's line (the drive's perpendicular), against the tick before.
        const u = e.drive;
        const across = (b.pos.x - e.contact.x) * -u.y + (b.pos.y - e.contact.y) * u.x;
        if (lastAcross[id] !== undefined) maxJump = Math.max(maxJump, Math.abs(across - lastAcross[id]));
        lastAcross[id] = across;
      }
    }
  }
  return { reversals, maxJump, doubles };
}

describe('double teams', () => {
  // States its config (docs/decisions/switch_on_3.md): written against the engine before carriers chose by expected points and the move and tackle physics that came with it.
  it('the second man in a block keeps his side, and linemen do not jerk side to side', { timeout: 120_000 }, () => beforeEv(() => {
    const m = measure(12);
    expect(m.doubles).toBeGreaterThan(50);
    // He moves across the block at about the slide's pace, plus a little shoving from other bodies (before: about
    // 1.45 yd a tick, every tick).
    expect(m.maxJump).toBeLessThanOrEqual(1.5 * CFG.line.double.slideYdsPerS * TICK_S);
    // Before: 23 on 20 seeds (all in doubles, 22 the second man); after: a few, each a man joining a block once.
    expect(m.reversals).toBeLessThanOrEqual(3);
  }));
});
