import { describe, expect, it } from 'vitest';
import { step } from '../../../engine/src';
import { decide } from '../../../src/game/learned/brain';
import { inputsOf, lineUp, withStrength, type Assignment } from '../../../src/game/learned/drill';
import { DRILLS } from '../../../src/game/learned/drills';
import { OKLAHOMA } from '../../../src/game/learned/drills/oklahoma';
import { forward, newNet, packSmall, scratchOf, unpackNet } from '../../../src/game/learned/net';
import { Coach, COACH, readStages } from '../../../src/game/learned/session';
import { GOALS_ONLY, isCurrent, lessonAt, PAID, trainedFile, trainLong, type TrainedFile } from '../../../src/game/learned/training';

const drill = withStrength(OKLAHOMA);

describe('the order of the long training', () => {
  it('brings every goal round with every pair of assignment settings', () => {
    const all = drill.goals.length * PAID.length * PAID.length;
    const seen = new Set(Array.from({ length: all }, (_, r) => { const l = lessonAt(r, drill); return `${l.sit!.distance}|${l.asks.back}|${l.asks.tackler}`; }));
    expect(seen.size).toBe(all);
  });
  it('then makes every other rep any situation, still with every pair', () => {
    const late = Array.from({ length: 1000 }, (_, r) => lessonAt(GOALS_ONLY + r, drill)), any = late.filter((l) => l.sit === null);
    expect(any.length).toBe(500);
    expect(new Set(any.map((l) => `${l.asks.back}|${l.asks.tackler}`)).size).toBe(PAID.length ** 2);
  });
});

describe('trained minds as they ship', () => {
  it('one byte a weight thinks nearly what the full mind thinks, and a broken one is refused', () => {
    let x = 7;
    const draw = (): number => { x = (x * 48271) % 2147483647; return x / 2147483647; };
    const n = newNet(20, 48, 12, draw);
    n.w = n.w.map((v) => v + (draw() - 0.5) * 0.1);
    const p = packSmall(n), back = unpackNet(JSON.parse(JSON.stringify(p)))!, s = scratchOf(n), t = scratchOf(n);
    for (let k = 0; k < 50; k++) {
      const see = Float32Array.from({ length: 20 }, () => draw() * 2 - 1);
      forward(n, see, 0, s).forEach((v, o) => expect(Math.abs(v - forward(back, see, 0, t)[o]!)).toBeLessThan(0.02));
    }
    expect([unpackNet({ ...p, data: p.data.slice(8) }), unpackNet({ ...p, rows: p.rows!.slice(8) }), unpackNet({ ...p, hidden: 47 })]).toEqual([null, null, null]);
  });
  it('a coach on the long training writes a file the drill reads, without the empty stage', () => {
    const c = new Coach(1, null, { ...COACH, stages: [0, 20, 40] }, drill);
    trainLong(c);
    c.left = 40;
    c.run(() => false);
    const f = JSON.parse(JSON.stringify(trainedFile(drill, 1, c.stages))) as TrainedFile;
    expect(readStages(f, drill).map((s) => s.reps)).toEqual([20, 40]);
    expect(isCurrent(f, drill)).toBe(true);
    expect(isCurrent(f, { ...drill, seen: drill.seen + 1 })).toBe(false);
    expect(isCurrent(f, { ...drill, options: { ...drill.options, back: [...drill.options.back].reverse() } })).toBe(false);
  });
  it('every file in the lab was trained on its drill as it is now, at every stage', async () => {
    for (const d of DRILLS) {
      if (!d.trained) continue;
      const m = (await d.trained()) as { default?: unknown }, f = (m.default ?? m) as TrainedFile;
      expect([d.id, isCurrent(f, d)]).toEqual([d.id, true]);
      expect([d.id, ...readStages(f, d).map((s) => s.reps)]).toEqual([d.id, 100, 1000, 5000, 20_000]);
    }
  });
});

describe('a man held to his job', () => {
  it('tells his options apart three times finer than one paid in EPA; outside the lab nothing changes', () => {
    const net = newNet(inputsOf(drill), 4, drill.options.back.length, () => 0.5), sit = drill.goal(4), config = drill.config(sit);
    let s = lineUp(drill, config, drill.setup(config, 1, drill.draw(1, sit)));
    for (let i = 0; i < 20 && !drill.live(s); i++) s = step(s, i ? [] : [{ type: 'snap' }], config);
    // Running wide away is worth 0.02 more than anything else: clear for a chance, near enough even in EPA.
    net.w[net.w.length - (net.outputs - 1) * 5 + 4] = 0.02;
    const picks = (ask: Assignment, d = drill): number => { let n = 0; for (let k = 0; k < 200; k++) n += decide(net, s, { config, sit, drill: d, asks: { back: ask, tackler: ask } }, 'back', k / 200, null).option === 1 ? 1 : 0; return n / 200; };
    expect(picks('line')).toBeGreaterThan(0.6);
    expect(picks('epa')).toBeLessThan(0.3);
    expect(picks('q50')).toBeGreaterThan(picks('epa'));
  });
});
