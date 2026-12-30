/** The corner reads a run outside as soon as the safety does (`next.rf.alley.corners`), and the safety keeps his inside hip on the ball where it is (`hip`): off changes nothing. What it does to a run as the game is played: test/game/next/rf2_corners.test.ts. */
import { describe, expect, it } from 'vitest';
import { step, type PlayState, type ResolvedConfig } from '../src';
import { alleyCommand, alleyReadAt, cornerReadAt } from '../src/sim/next/rf2_alley';
import { SETUP, feed, fullConfig, play } from './helpers';

// A person carries it: the alley is only for him, as shipped.
const cfg = (alley: { enabled?: boolean; corners?: boolean; hip?: boolean }): ResolvedConfig => fullConfig({ yac: { carrier: { control: 'player' } }, next: { rf: { enabled: true, alley: { enabled: true, ...alley } } } });
const off = cfg({}), on = cfg({ corners: true, hip: true });

/** A run held flat for the sideline until `flatMs`, then up the field; every tick. */
function wide(c: ResolvedConfig, seed: number, flatMs = 2000, runId = 'toss', dir: 1 | -1 = 1): PlayState[] {
  let s = feed(play(c, { ...SETUP, seed, yardsToGoal: 70 }), [{ type: 'setRun', runId, dir }, { type: 'snap' }], c);
  const out = [s];
  for (let k = 0; k < 400 && s.phase === 'live'; k++) out.push((s = step(s, s.yac ? [{ type: 'steer', ...(s.timeMs < flatMs ? { x: dir, y: 0 } : { x: 0, y: 1 }) }] : [], c)));
  return out;
}

describe('corners on a run outside', () => {
  it('off, or with the alley off, nothing changes', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      expect(JSON.stringify(wide(cfg({ corners: false, hip: false }), seed).at(-1))).toBe(JSON.stringify(wide(off, seed).at(-1)));
      expect(JSON.stringify(wide(cfg({ enabled: false, corners: true, hip: true }), seed).at(-1))).toBe(JSON.stringify(wide(cfg({ enabled: false }), seed).at(-1)));
    }
  });

  it('on the side it goes he reads it when the safety does; on a run up the middle, or away from him, he waits as before', () => {
    const s = wide(on, 3).find((x) => x.yac && x.line?.rf?.settled)!, rf = s.line!.rf!;
    const corner = s.disks.find((d) => rf.corners.includes(d.id) && d.home.x > s.spotX)!;
    const key = (dx: number, vx: number) => ({ pos: { x: s.spotX + dx, y: s.losY - 3 }, vel: { x: vx, y: 1 } });
    const flat = { ...s, line: { ...s.line!, pullers: [] } };
    expect(cornerReadAt(flat, corner, key(6, 6), 1, on)).toBe(alleyReadAt(rf.startMs, rf.readAt[corner.id]!, corner, on));
    expect(cornerReadAt(flat, corner, key(6, 6), 1, on)).toBeLessThan(rf.readAt[corner.id]!);
    expect(cornerReadAt(flat, corner, key(6, 6), 1, on)).toBeGreaterThan(rf.startMs);
    expect(cornerReadAt(flat, corner, key(0.5, 0), 1, on)).toBe(rf.readAt[corner.id]);
    expect(cornerReadAt(flat, corner, key(-6, -6), 1, on)).toBe(rf.readAt[corner.id]);
    expect(cornerReadAt(flat, corner, key(6, 6), 1, off)).toBe(rf.readAt[corner.id]);
  });

  it('a ball run flat for the sideline does not take the safety out there past it; one coming back in he meets as before', () => {
    const s = wide(on, 3).find((x) => x.yac && x.line?.rf?.settled)!, rf = s.line!.rf!;
    const safety = s.disks.find((d) => rf.safeties.includes(d.id) && d.home.x > s.spotX)!, late = { ...s, timeMs: s.timeMs + 5000 };
    const at = (c: ResolvedConfig, vx: number): number => {
      const cmd = alleyCommand(late, { ...safety, pos: { x: s.spotX + 8, y: s.losY + 10 } }, { pos: { x: s.spotX + 8, y: s.losY - 4 }, vel: { x: vx, y: 0 } }, 8, c);
      return cmd?.type === 'seek' ? cmd.point.x - s.spotX : NaN;
    };
    expect(at(on, 8)).toBeCloseTo(8 - on.next.rf.alley.insideYds, 6);
    expect(at(off, 8)).toBeGreaterThan(12);
    expect(at(on, -3)).toBe(at(off, -3));
  });
});
