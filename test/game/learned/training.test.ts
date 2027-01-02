import { describe, expect, it } from 'vitest';
import { withStrength } from '../../../src/game/learned/drill';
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
