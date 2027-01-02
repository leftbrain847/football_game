import { describe, expect, it } from 'vitest';
import { forward, newNet, scratchOf, type Net } from '../../../src/game/learned/net';
import { lessonAt, readStages, SHARES, STAGE_REPS, writeStages } from '../../../src/game/learned/stages';

const options = { a: ['stand', 'go', 'left'], b: ['stand', 'chase'] };
const want = { a: { inputs: 6, options: options.a }, b: { inputs: 6, options: options.b } };
let x = 7;
const draw = (): number => { x = (x * 48271) % 2147483647; return x / 2147483647; };
/** A mind with something in every layer. */
const mind = (outputs: number): Net => { const n = newNet(6, 10, outputs, draw); n.w = n.w.map((v) => v + (draw() - 0.5) * 0.2); return n; };
const nets = () => ({ a: mind(3), b: mind(2) });
const file = () => writeStages({ matchup: 'm', seed: 1, practiced: 'x', options, stages: STAGE_REPS.map((reps) => ({ reps, nets: nets() })) });

describe('trained minds as a file', () => {
  it('reads back thinking nearly what it thought, the empty stage left out', () => {
    const was = nets(), f = JSON.parse(JSON.stringify(writeStages({ matchup: 'm', seed: 1, practiced: 'x', options, stages: [{ reps: 0, nets: nets() }, { reps: 100, nets: was }] })));
    const got = readStages(f, 'm', want)!;
    expect(got.map((s) => s.reps)).toEqual([100]);
    for (const side of ['a', 'b'] as const) for (let i = 0; i < 50; i++) {
      const see = Float32Array.from({ length: 6 }, () => draw() * 2 - 1);
      const p = [...forward(was[side], see, 0, scratchOf(was[side]))], q = [...forward(got[0]!.nets[side]!, see, 0, scratchOf(was[side]))];
      p.forEach((v, o) => expect(Math.abs(v - q[o]!)).toBeLessThan(0.05));
    }
  });

  it('is refused when the drill changed since, or the file is broken', () => {
    expect(readStages(file(), 'm', want)!.map((s) => s.reps)).toEqual([100, 1000, 5000, 20_000]);
    expect(readStages(file(), 'other', want)).toBeNull();
    expect(readStages(file(), 'm', { ...want, a: { inputs: 7, options: options.a } })).toBeNull();
    expect(readStages(file(), 'm', { ...want, a: { inputs: 6, options: ['stand', 'left', 'go'] } })).toBeNull();
    const cut = file();
    cut.stages[1]!.minds.b!.data = cut.stages[1]!.minds.b!.data.slice(8);
    expect(readStages(cut, 'm', want)).toBeNull();
    expect([readStages(null, 'm', want), readStages({}, 'm', want), readStages({ ...file(), format: 2 }, 'm', want)]).toEqual([null, null, null]);
  });
});

describe('the order of the long training', () => {
  it('brings every goal round with every pair of shares, then mixes in any situation', () => {
    const seen = new Set(Array.from({ length: 125 }, (_, r) => { const l = lessonAt(r, 5, ['a', 'b']); return `${l.goal}|${l.shares.a}|${l.shares.b}`; }));
    expect(seen.size).toBe(5 * SHARES.length * SHARES.length);
    const late = Array.from({ length: 1000 }, (_, r) => lessonAt(5000 + r, 5, ['a', 'b']));
    expect(late.filter((l) => l.goal === null).length).toBe(500);
    expect(new Set(late.filter((l) => l.goal === null).map((l) => `${l.shares.a}|${l.shares.b}`)).size).toBe(25);
  });
});
