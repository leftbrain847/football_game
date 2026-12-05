/**
 * Height in play (`config/height.ts`, `sim/height.ts`): every strength 0 by default, so bodies of any height play
 * exactly as before; turned up, each effect does what it says, and plays stay finite at both ends of the sandbox's
 * height range.
 */
import { describe, expect, it } from 'vitest';
import {
  createPlay, deepMerge, DEFAULT_GAME_CONFIG, diskParams, HEIGHT_FULL, resolveConfig, runPlay,
  type Body, type GameConfig, type PlaySetup, type ResolvedConfig,
} from '../src';
import { battedBy, inchesOver, leverage, highPoint } from '../src/sim/height';
import { bodyTackle } from '../src/sim/yac';

const std: ResolvedConfig = resolveConfig(DEFAULT_GAME_CONFIG);
const full = (k = 1): ResolvedConfig => resolveConfig(deepMerge<GameConfig>(DEFAULT_GAME_CONFIG, { body: { height: {
  catchPerInch: HEIGHT_FULL.catchPerInch * k, highPointPerInch: HEIGHT_FULL.highPointPerInch * k, leveragePerInch: HEIGHT_FULL.leveragePerInch * k,
  stridePerInch: HEIGHT_FULL.stridePerInch * k, bat: { perInch: HEIGHT_FULL.batPerInch * k },
} } }));

const PLAYS = ['slants', 'fourVerticals', 'mesh', 'insideZone', 'power'];
function bodiesFor(c: ResolvedConfig, setup: PlaySetup, heightIn: (role: string, side: string) => number): Record<string, Body> {
  const out: Record<string, Body> = {};
  for (const d of createPlay(c, setup).disks) out[d.id] = { heightIn: heightIn(d.role, d.side), weightLb: c.body.neutral[d.role].weightLb };
  return out;
}
const snap = (c: ResolvedConfig, setup: PlaySetup, playId: string) =>
  runPlay({ config: c, setup, inputs: [{ tick: 0, input: { type: 'callPlay', playId } }, { tick: 1, input: { type: 'snap' } }], log: false }).state;

describe('height, off (the default)', () => {
  it('every strength is 0', () => {
    const H = DEFAULT_GAME_CONFIG.body.height;
    expect([H.catchPerInch, H.highPointPerInch, H.bat.perInch, H.leveragePerInch, H.stridePerInch]).toEqual([0, 0, 0, 0, 0]);
  });
  it('very tall and very short bodies play exactly as neutral ones', () => {
    // The AI carrier's choice of move reads his height on purpose (`moves.ai` lean, sim/aiMoves.ts), whatever
    // these strengths are, so it's off here: this is about the height physics.
    const noMoves = resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, { moves: { ai: { enabled: false } } }));
    for (let i = 0; i < PLAYS.length; i++) {
      const setup: PlaySetup = { seed: 100 + i, down: 1, distance: 10, yardsToGoal: 60 };
      const plain = snap(noMoves, setup, PLAYS[i]!);
      const odd = snap(noMoves, { ...setup, bodies: bodiesFor(noMoves, setup, (_r, side) => (side === 'offense' ? 96 : 54)) }, PLAYS[i]!);
      expect(odd.result).toEqual(plain.result);
      expect(odd.rng).toBe(plain.rng);
    }
  });
});

describe('height, on', () => {
  const c = full();
  const wr = (heightIn: number) => ({ id: 'o9', role: 'WR' as const, side: 'offense' as const, body: { heightIn, weightLb: 200 } });
  it('reach: a taller receiver reaches further, a shorter one less', () => {
    const base = diskParams(std, wr(72.5)).catchRadiusYds;
    expect(diskParams(c, wr(80.5)).catchRadiusYds).toBeCloseTo(base * (1 + 8 * HEIGHT_FULL.catchPerInch), 9);
    expect(diskParams(c, wr(64.5)).catchRadiusYds).toBeLessThan(base);
  });
  it('stride: a taller player has a little more top speed', () => {
    expect(diskParams(c, wr(80.5)).maxSpeed).toBeGreaterThan(diskParams(c, wr(72.5)).maxSpeed);
  });
  it('the scales never go below the floor, even for a 12-inch player', () => {
    const p = diskParams(full(3), wr(12));
    expect(p.catchRadiusYds).toBeGreaterThan(0);
    expect(p.maxSpeed).toBeGreaterThan(0);
  });
  it('the high point: the taller man scores higher in a contest', () => {
    expect(highPoint(wr(80.5), c)).toBeGreaterThan(0);
    expect(highPoint(wr(64.5), c)).toBeLessThan(0);
    expect(highPoint(wr(80.5), std)).toBe(0);
  });
  it('leverage: a tall carrier is easier to tackle, a tall tackler a little worse', () => {
    const carrier = { role: 'RB' as const, body: { heightIn: 80.5, weightLb: 214 } }, tackler = { role: 'LB' as const, body: { heightIn: 74, weightLb: 240 } };
    expect(leverage(tackler, carrier, c)).toBeGreaterThan(0);
    expect(leverage({ ...tackler, body: { heightIn: 84, weightLb: 240 } }, { ...carrier, body: { heightIn: 70.5, weightLb: 214 } }, c)).toBeLessThan(0);
    const s = createPlay(c, { seed: 1, down: 1, distance: 10, yardsToGoal: 60 });
    const t = s.disks.find((d) => d.side === 'defense')!, r = s.disks.find((d) => d.role === 'RB') ?? s.disks.find((d) => d.side === 'offense')!;
    expect(bodyTackle({ ...t, body: { heightIn: 70, weightLb: c.body.neutral[t.role].weightLb } }, { ...r, body: { heightIn: 84, weightLb: c.body.neutral[r.role].weightLb } }, c))
      .toBeGreaterThan(bodyTackle({ ...t, body: { heightIn: 70, weightLb: c.body.neutral[t.role].weightLb } }, { ...r, body: { heightIn: 70, weightLb: c.body.neutral[r.role].weightLb } }, c));
  });
  it('clamps inches to ±maxInches', () => expect(inchesOver(wr(500), c)).toBe(c.body.height.maxInches));
  it('batted passes: giants at the line bat some throws from a short passer; none at 0', () => {
    let batted = 0, throws = 0;
    for (let i = 0; i < 40; i++) {
      const setup: PlaySetup = { seed: 500 + i, down: 1, distance: 10, yardsToGoal: 60 };
      const bodies = bodiesFor(c, setup, (role) => (role === 'QB' ? 66 : role === 'DL' ? 96 : 73));
      const s = snap(full(3), { ...setup, bodies }, ['slants', 'mesh', 'fourVerticals'][i % 3]!);
      if (s.events.some((e) => e.type === 'throw') || s.result?.reason === 'arrival') throws++;
      // Batted: the ball came down the same tick it was thrown.
      const thrownAt = s.events.find((e) => e.type === 'throw')?.timeMs, downAt = s.events.find((e) => e.type === 'ball_down')?.timeMs;
      if (s.result?.kind === 'tipped' && thrownAt !== undefined && thrownAt === downAt) batted++;
    }
    expect(throws).toBeGreaterThan(0);
    expect(batted).toBeGreaterThan(0);
  });
  it('battedBy makes no roll at 0 and needs a taller defender in the lane', () => {
    const s = createPlay(std, { seed: 3, down: 1, distance: 10, yardsToGoal: 60 });
    const qb = s.disks.find((d) => d.role === 'QB')!;
    expect(battedBy(s, qb, { x: qb.pos.x, y: qb.pos.y + 20 }, std)).toEqual({ id: null, rng: s.rng });
    const dl = s.disks.find((d) => d.side === 'defense')!;
    const close = { ...s, disks: s.disks.map((d) => (d.id === dl.id ? { ...d, pos: { x: qb.pos.x, y: qb.pos.y + 1 }, body: { heightIn: 120, weightLb: 290 } } : d)) };
    const hit = battedBy(close, { ...qb, body: { heightIn: 60, weightLb: 222 } }, { x: qb.pos.x, y: qb.pos.y + 20 }, resolveConfig(deepMerge<GameConfig>(DEFAULT_GAME_CONFIG, { body: { height: { bat: { perInch: 1, maxChance: 1 } } } })));
    expect(hit.id).toBe(dl.id);
  });
  it('plays stay finite at both ends of the height range with every effect at 3×', () => {
    const c3 = full(3);
    for (const h of [12, 138]) for (let i = 0; i < PLAYS.length; i++) {
      const setup: PlaySetup = { seed: 900 + i, down: 2, distance: 7, yardsToGoal: 40 };
      const s = snap(c3, { ...setup, bodies: bodiesFor(c3, setup, () => h) }, PLAYS[i]!);
      expect(s.result).not.toBeNull();
      expect(Number.isFinite(s.result!.yards)).toBe(true);
    }
  });
});
