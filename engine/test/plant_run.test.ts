/** Defenders on a run plant and drive on a reversal (`defense.plantRun`): off changes nothing; on, a linebacker who stepped inside gets back out sooner. */
import { describe, expect, it } from 'vitest';
import { runPlay, step, type PlayState, type ResolvedConfig } from '../src';
import { SETUP, feed, fullConfig, play } from './helpers';

const cfg = (plantRun?: boolean): ResolvedConfig => fullConfig({ next: { rf: { enabled: true }, pu: { enabled: true } }, ...(plantRun === undefined ? {} : { defense: { plantRun } }) });
const plain = cfg(), on = cfg(true);
const played = (c: ResolvedConfig, inputs: Parameters<typeof runPlay>[0]['inputs'], seed: number) => JSON.stringify(runPlay({ config: c, setup: { ...SETUP, seed, yardsToGoal: 70 }, inputs }).state);
const run = (runId: string): Parameters<typeof runPlay>[0]['inputs'] => [{ tick: 0, input: { type: 'setRun', runId, dir: 1 } }, { tick: 1, input: { type: 'snap' } }];

describe('plant on a run', () => {
  it('off changes nothing', () => {
    for (const id of ['insideZone', 'toss', 'counter']) for (const seed of [3, 8]) expect(played(cfg(false), run(id), seed)).toBe(played(plain, run(id), seed));
  });

  it('on, a pass is as it was until somebody has the ball in his hands', () => {
    const until = (c: ResolvedConfig): string[] => {
      let s = feed(play(c, { ...SETUP, seed: 5, yardsToGoal: 70 }), [{ type: 'snap' }], c);
      const out: string[] = [];
      for (let k = 0; k < 400 && s.phase === 'live' && !s.yac; k++) { out.push(JSON.stringify(s.disks)); s = step(s, [], c); }
      return out;
    };
    expect(until(on)).toEqual(until(plain));
  });

  it('on, a linebacker running the wrong way is back where he started from sooner', () => {
    const start = (c: ResolvedConfig): PlayState => { let s = feed(play(c, { ...SETUP, seed: 3, yardsToGoal: 70 }), [{ type: 'setRun', runId: 'toss', dir: 1 }, { type: 'snap' }], c); for (let k = 0; k < 300 && !(s.yac && s.timeMs > 900); k++) s = step(s, [], c); return s; };
    /** The free linebacker furthest inside, sent hard the wrong way; how far toward the ball's side he is after 0.8 s. */
    const back = (c: ResolvedConfig): number => {
      let s = start(c);
      const lb = s.disks.filter((d) => d.role === 'LB' && !d.block && !s.line?.engagements.some((e) => e.rusherId === d.id)).sort((a, b) => b.pos.x - a.pos.x)[0]!;
      s = { ...s, disks: s.disks.map((d) => (d.id === lb.id ? { ...d, vel: { x: -5, y: 0 } } : d)) };
      for (let k = 0; k < 16 && s.phase === 'live'; k++) s = step(s, [], c);
      return s.disks.find((d) => d.id === lb.id)!.pos.x - lb.pos.x;
    };
    expect(back(on)).toBeGreaterThan(back(plain) + 0.5);
  });
});
