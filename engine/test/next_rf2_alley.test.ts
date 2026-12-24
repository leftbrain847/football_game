/** The alley and the finish (`next.rf.alley`, lane RF2): off changes nothing; on, the safety fills inside the corner on a run outside, and men close in front of the carrier run through him. */
import { describe, expect, it } from 'vitest';
import { runPlay, step, type DeepPartial, type PlayState, type ResolvedConfig, type Stone } from '../src';
import type { NextAlleyConfig } from '../src/config/next/rf2_alley';
import { alleyCommand, alleyReadAt, finishCommand, outsideRun } from '../src/sim/next/rf2_alley';
import { pursuitPoint } from '../src/sim/pursuit';
import { SETUP, feed, fullConfig, play } from './helpers';

// `personOnly` off: these runs are carried by the engine.
const cfg = (alley: DeepPartial<NextAlleyConfig> = {}): ResolvedConfig => fullConfig({ next: { rf: { enabled: true, alley: { personOnly: false, ...alley } } } });
const plain = cfg(), on = cfg({ enabled: true });
const RUNS = ['insideZone', 'outsideZone', 'sweep', 'toss', 'power', 'counter', 'draw'];

const played = (c: ResolvedConfig, runId: string, seed: number, dir: 1 | -1 = 1) =>
  runPlay({ config: c, setup: { ...SETUP, seed, yardsToGoal: 70 }, inputs: [{ tick: 0, input: { type: 'setRun', runId, dir } }, { tick: 1, input: { type: 'snap' } }] });

function ticks(c: ResolvedConfig, runId: string, seed: number, dir: 1 | -1 = 1): PlayState[] {
  let s = feed(play(c, { ...SETUP, seed, yardsToGoal: 70 }), [{ type: 'setRun', runId, dir }, { type: 'snap' }], c);
  const out = [s];
  for (let k = 0; k < 400 && s.phase === 'live'; k++) out.push((s = step(s, [], c)));
  return out;
}
/** A moment on a sweep with the ball just past the line and the men in the run support. */
function past(c: ResolvedConfig, seed = 3): { s: PlayState; ball: Stone; d: Stone } {
  const s = ticks(c, 'sweep', seed).find((x) => x.phase === 'live' && x.yac && x.disks.find((d) => d.id === x.yac!.carrierId)!.pos.y > x.losY && x.line?.rf?.safeties.length)!;
  return { s, ball: s.disks.find((d) => d.id === s.yac!.carrierId)!, d: s.disks.find((d) => d.id === s.line!.rf!.safeties[0])! };
}
const put = (s: PlayState, id: string, pos: { x: number; y: number }): PlayState => ({ ...s, disks: s.disks.map((d) => (d.id === id ? { ...d, pos, block: null } : d)) });
const later = (s: PlayState): PlayState => ({ ...s, timeMs: s.timeMs + 5000 });

describe('off means off', () => {
  it('its numbers are never read, with run fits on or off', () => {
    const odd: DeepPartial<NextAlleyConfig> = { readFactor: 0, outsideYds: 0, seeS: 3, acrossYps: 0, insideYds: 9, fillYds: 0, closeYds: 30, finishOutsideYds: 0 };
    const none = fullConfig(), noneOdd = fullConfig({ next: { rf: { alley: { enabled: true, personOnly: false, ...odd } } } });
    for (const id of RUNS) for (const seed of [3, 8]) {
      expect(JSON.stringify(played(cfg(odd), id, seed).state)).toBe(JSON.stringify(played(plain, id, seed).state));
      expect(JSON.stringify(played(noneOdd, id, seed).state)).toBe(JSON.stringify(played(none, id, seed).state));
    }
  });
});

describe('on', () => {
  it("only against a carrier a person steers: the computer's own runs are exactly as without it", () => {
    const shipped = fullConfig({ next: { rf: { enabled: true, alley: { enabled: true } } } });
    for (const id of RUNS) for (const seed of [3, 8]) expect(JSON.stringify(played(shipped, id, seed).state)).toBe(JSON.stringify(played(plain, id, seed).state));
  });

  it('the same seed gives the same play, both ways', () => {
    for (const id of RUNS) for (const dir of [1, -1] as const) expect(played(on, id, 4, dir).log).toEqual(played(on, id, 4, dir).log);
  });

  it('an aware safety comes down sooner than a dull one, and never before the snap', () => {
    const d = past(on).d;
    const at = (awareness: number) => alleyReadAt(1000, 2200, { ...d, ratings: { awareness } }, on);
    expect(at(95)).toBeLessThan(at(10));
    expect(at(95)).toBeGreaterThanOrEqual(1000);
    expect(at(10)).toBeLessThanOrEqual(2200);
  });

  it('a run outside is read from the ball or where it is going; one straight ahead is not', () => {
    const { s } = past(on);
    const line = { ...s.line!, pullers: [] };
    const see = (dx: number, vx: number) => outsideRun(s, line, { pos: { x: s.spotX + dx, y: s.losY }, vel: { x: vx, y: 5 } }, on);
    expect(see(6, 0)).toBe(1);
    expect(see(-6, 0)).toBe(-1);
    expect(see(-0.5, -6)).toBe(-1);
    expect(see(0.5, 0.5)).toBe(0);
  });

  it('he aims inside the ball, and only comes on his own side', () => {
    const { s, d } = past(on);
    const side = d.home.x < s.spotX ? -1 : 1;
    const key = (k: number) => ({ pos: { x: s.spotX + k * 9, y: s.losY }, vel: { x: 0, y: 0 } });
    const c = alleyCommand(later(s), { ...d, pos: { x: s.spotX + side * 9, y: s.losY + 12 } }, key(side), 8, on);
    expect(c?.type === 'seek' && (key(side).pos.x - c.point.x) * side).toBeCloseTo(on.next.rf.alley.insideYds, 6);
    expect(alleyCommand(later(s), d, key(-side), 8, on)).toBeNull();
  });

  it('close in front of the carrier he plays the ball he sees; beaten or far off he does not', () => {
    const { s: s0, ball: b0, d } = past(on);
    const out = on.next.rf.alley.finishOutsideYds + 1, ball = { ...b0, pos: { x: s0.spotX + out, y: b0.pos.y } };
    const s = put(s0, b0.id, ball.pos);
    const from = (dx: number, dy: number, c = on, of = s) => { const x = later(put(of, d.id, { x: ball.pos.x + dx, y: ball.pos.y + dy })); return finishCommand(x, x.disks.find((m) => m.id === d.id)!, 8, c); };
    const c = from(1, 3);
    // The chase's own angle, on where the ball is now.
    expect(c?.type === 'seek' && c.point).toEqual(pursuitPoint({ x: ball.pos.x + 1, y: ball.pos.y + 3 }, ball.pos, ball.vel, 8, on, true));
    expect(from(0, -1)).toBeNull();
    expect(from(0, on.next.rf.alley.closeYds + 1)).toBeNull();
    expect(from(1, 3, plain)).toBeNull();
    // A run up the middle is left alone.
    const inside = put(s0, b0.id, { x: s0.spotX, y: b0.pos.y });
    expect(finishCommand(later(put(inside, d.id, { x: s0.spotX, y: b0.pos.y + 3 })), d, 8, on)).toBeNull();
  });
});
