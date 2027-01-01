/** Pitch (src/game/pitch_pad.ts) on the real screen: the d-pad's middle and nowhere else, only for a man who can take it, never off a double tap on HIKE. */
import { describe, expect, it } from 'vitest';
import { isReceiver, type PlayerInput, type PlayState } from '../../engine/src';
import { DEFAULT_PITCH_PAD as P, onPitch, pitchMen, pitchTo } from '../../src/game/pitch_pad';
import { config, hooks, key, lineUp, places, press, rec, wait } from './tap_screen_harness';

const laterals = () => (rec.sent as PlayerInput[]).filter((i): i is Extract<PlayerInput, { type: 'lateral' }> => i.type === 'lateral');
const middle = () => places().moves;
const tap = async (at: { x: number; y: number }, type: 'touch' | 'mouse' = 'touch'): Promise<void> => { const f = press(at, { type }); await wait(40); f.up(); };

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

  it('a mouse click there is a pitch too, and does not send him running to it', async () => {
    const men = await carrying();
    const steers = (rec.sent as PlayerInput[]).filter((i) => i.type === 'steer').length;
    await tap(middle(), 'mouse');
    await wait(400);
    expect(laterals().map((i) => i.receiverId)).toEqual([men[0]]);
    expect((rec.sent as PlayerInput[]).filter((i) => i.type === 'steer')).toHaveLength(steers);
  });

  it('two taps go to the next man', async () => {
    const men = await carrying(2);
    await tap(middle());
    await wait(60);
    await tap(middle());
    await wait(400);
    expect(laterals().map((i) => i.receiverId)).toEqual([men[1]]);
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

  it('a double tap on HIKE never pitches, even with the ball handed off and a man right behind the runner; later, the same tap does', async () => {
    rec.sent.length = 0;
    await lineUp(390, 844, 'run');
    await tap(middle());
    const hiked = performance.now();
    for (let i = 0; i < 60 && !hooks.play().yac; i++) await wait(16);
    /** Put a receiver where he could take it, as no play in the book does this early. */
    const offer = (): string[] => {
      const s = hooks.play();
      if (!s.yac) return [];
      const has = s.disks.find((d) => d.id === s.yac!.carrierId)!, man = s.disks.find((d) => isReceiver(d) && d.id !== has.id)!;
      Object.assign(man.pos, { x: has.pos.x + 3, y: has.pos.y - 3 });
      return pitchMen(s, config());
    };
    expect(offer().length).toBeGreaterThan(0);
    expect(performance.now() - hiked).toBeLessThan(650);
    await tap(middle());
    for (let i = 0; i < 20; i++) { offer(); await wait(16); }
    expect(laterals()).toEqual([]);
    while (performance.now() - hiked < P.quietMs + 60) await wait(16);
    expect(offer().length).toBeGreaterThan(0);
    await tap(middle());
    for (let i = 0; i < 20 && hooks.play().yac; i++) { offer(); await wait(16); }
    expect(laterals()).toHaveLength(1);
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
    // A quarterback still deciding on an option: the engine refuses it, so it isn't offered.
    expect(pitchMen({ ...put(3, -2), option: { stage: 'ride', decidedMs: null } } as unknown as PlayState, cfg)).toEqual([]);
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
