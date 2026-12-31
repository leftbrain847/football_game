/** Pitch (src/game/pitch_pad.ts) on the real screen: the d-pad's middle and nowhere else, only for a man who can take it, never off a double tap on HIKE. */
import { describe, expect, it } from 'vitest';
import type { PlayerInput, PlayState } from '../../engine/src';
import { DEFAULT_PITCH_PAD as P, onPitch, pitchMen, pitchTo } from '../../src/game/pitch_pad';
import { config, hooks, key, lineUp, places, press, rec, wait } from './tap_screen_harness';

const laterals = () => (rec.sent as PlayerInput[]).filter((i): i is Extract<PlayerInput, { type: 'lateral' }> => i.type === 'lateral');
const middle = () => places().moves;
const tap = async (at: { x: number; y: number }): Promise<void> => { const f = press(at); await wait(40); f.up(); };

/** A run, hiked and handed off, on to the first moment `pitchMen` has at least `n` men. */
async function carrying(n = 1): Promise<string[]> {
  rec.sent.length = 0;
  await lineUp(390, 844, 'run');
  key(' ');
  for (let i = 0; i < 200; i++) {
    await wait(16);
    const s = hooks.play();
    if (s.phase !== 'live') break;
    if (s.yac && s.timeMs > P.quietMs + 100 && pitchMen(s, config()).length >= n) return pitchMen(s, config());
  }
  throw new Error('nobody could take it');
}

describe('Pitch, the middle of the d-pad', () => {
  it('a tap there goes to the nearest man who can take it', async () => {
    const men = await carrying();
    await tap(middle());
    await wait(400);
    expect(laterals().map((i) => i.receiverId)).toEqual([men[0]]);
  });

  it('two taps go to the next man', async () => {
    const men = await carrying(2);
    await tap(middle());
    await wait(60);
    await tap(middle());
    await wait(400);
    expect(laterals()).toHaveLength(1);
    expect(laterals()[0]!.receiverId).not.toBe(men[0]);
  });

  it('a tap anywhere else pitches nothing: the pad\'s arms, open field, the other side', async () => {
    await carrying();
    const c = middle();
    for (const at of [{ x: c.x, y: c.y - 45 }, { x: c.x + 45, y: c.y }, { x: c.x - 45, y: c.y }, { x: 195, y: 420 }, { x: 60, y: 300 }]) {
      await tap(at);
      await wait(20);
    }
    await wait(400);
    expect(laterals()).toEqual([]);
  });

  it('a double tap on HIKE never pitches, however the second one falls', async () => {
    for (const gap of [30, 90, 180, 300, 450]) {
      rec.sent.length = 0;
      rec.sent.length = 0;
  await lineUp(390, 844, 'run');
      await tap(middle());
      await wait(gap);
      await tap(middle());
      await wait(1500);
      expect((rec.sent as PlayerInput[]).some((i) => i.type === 'snap'), `${gap} ms`).toBe(true);
      expect(laterals(), `${gap} ms`).toEqual([]);
      rec.leave?.();
    }
  });
});

describe('who can take it', () => {
  it('nobody without a runner, ahead of him, or further than he can toss it', async () => {
    await carrying();
    const s = hooks.play() as PlayState, cfg = config(), has = s.disks.find((d) => d.id === s.yac!.carrierId)!;
    const put = (dx: number, dy: number): PlayState => ({ ...s, disks: s.disks.map((d) => (d.id === has.id ? d : { ...d, pos: { x: has.pos.x + dx, y: has.pos.y + dy } })) });
    expect(pitchMen(put(3, -2), cfg).length).toBeGreaterThan(0);
    expect(pitchMen(put(3, 4), cfg)).toEqual([]);
    expect(pitchMen(put(P.maxYds, -3), cfg)).toEqual([]);
    expect(pitchMen({ ...put(3, -2), yac: null }, cfg)).toEqual([]);
    expect(pitchMen({ ...put(3, -2), phase: 'resolved' }, cfg)).toEqual([]);
  });
  it('the last man takes any further taps; none, nobody', () => {
    expect([1, 2, 3].map((n) => pitchTo(['a', 'b'], n))).toEqual(['a', 'b', 'b']);
    expect(pitchTo([], 1)).toBeNull();
  });
  it('is asleep just after the snap, by when the finger landed', () => {
    const c = { x: 100, y: 100 };
    expect(onPitch({ ...c, at: P.quietMs - 1 }, c, 0)).toBe(false);
    expect(onPitch({ ...c, at: P.quietMs }, c, 0)).toBe(true);
    expect(onPitch({ x: c.x + P.radiusPx + 1, y: c.y, at: 5000 }, c, 0)).toBe(false);
  });
});
