import { describe, expect, it } from 'vitest';
import type { SimEvent } from '../../engine/src';
import { cuesFor, DEFAULT_SOUND, noteHz, swellEnvelope, type Cue } from '../../src/game';

const ctx = { bigPlayYds: 15, speed: 1, yours: true };
const down = (outcome: string, yards: number): SimEvent => ({ type: 'ball_down', timeMs: 4000, result: { outcome, yards } as never });
const kinds = (c: Cue[]) => c.map((x) => x.kind);

describe('sound cues (RedZone\'s, generated in code)', () => {
  it('snap, throw, catch, tackle', () => {
    expect(cuesFor([{ type: 'snap', timeMs: 0 }], ctx)).toEqual([{ kind: 'tone', spec: DEFAULT_SOUND.snap, gain: 1, delayMs: 0 }]);
    const [w] = cuesFor([{ type: 'throw', receiverId: 'a', timeMs: 1000, target: { x: 0, y: 0 }, arriveMs: 1900, style: 'bullet' }], ctx);
    expect(w).toEqual({ kind: 'noise', spec: DEFAULT_SOUND.whoosh.bullet, ms: 900, gain: 1 });
    const [c] = cuesFor([{ type: 'catch', receiverId: 'a', timeMs: 1900, yards: 13 }], ctx);
    expect(c).toMatchObject({ kind: 'note', step: 2 });
    expect(kinds(cuesFor([{ type: 'tackle', tacklerId: 'd', carrierId: 'a', timeMs: 2500, yards: 5 }], ctx))).toEqual(['tone']);
  });

  it('a big gain rings up the scale and swells the crowd; a short one does not', () => {
    const big = cuesFor([down('firstDown', 22)], ctx);
    expect(kinds(big)).toEqual(['note', 'note', 'swell']);
    expect(big.at(-1)).toEqual({ kind: 'swell', level: DEFAULT_SOUND.crowd.bigGain });
    expect(cuesFor([down('gain', 6)], ctx)).toEqual([]);
  });

  it('a touchdown runs the scale and swells the crowd most (no extra big-gain cue)', () => {
    const td = cuesFor([{ type: 'touchdown', scorerId: 'a', timeMs: 3000 }, down('touchdown', 40)], ctx);
    expect(td.filter((x) => x.kind === 'note')).toHaveLength(DEFAULT_SOUND.touchdown.notes);
    expect(td.filter((x) => x.kind === 'swell')).toEqual([{ kind: 'swell', level: DEFAULT_SOUND.crowd.touchdown }]);
  });

  it('the AI\'s plays are quieter and their whooshes keep pace with the sped-up sim', () => {
    const [w] = cuesFor([{ type: 'throw', receiverId: 'a', timeMs: 1000, target: { x: 0, y: 0 }, arriveMs: 2000, style: 'touch' }], { ...ctx, yours: false, speed: 2.5 });
    expect(w).toMatchObject({ kind: 'noise', ms: 400, gain: DEFAULT_SOUND.theirGain });
  });

  it('notes stay on the pentatonic scale and under the cap', () => {
    expect(noteHz(0)).toBeCloseTo(DEFAULT_SOUND.rootHz);
    expect(noteHz(5)).toBeCloseTo(DEFAULT_SOUND.rootHz * 2);
    expect(noteHz(99)).toBe(noteHz(DEFAULT_SOUND.maxStep));
  });

  it('a crowd swell rises, holds and settles back on the bed', () => {
    const e = swellEnvelope(0.2);
    const c = DEFAULT_SOUND.crowd;
    expect(e[0]).toEqual({ atMs: 0, gain: c.bed });
    expect(Math.max(...e.map((p) => p.gain))).toBeCloseTo(c.bed + 0.2);
    expect(e.at(-1)?.gain).toBe(c.bed);
    for (let i = 1; i < e.length; i++) expect(e[i]!.atMs).toBeGreaterThan(e[i - 1]!.atMs);
  });
});
