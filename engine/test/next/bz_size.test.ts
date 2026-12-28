/** Every body size (`next.bz`): off or ordinary bodies change nothing; past the band size moves, reaches, hits and fits like it. */
import { describe, expect, it } from 'vitest';
import { renderView } from '../../src/view/renderView';
import { createPlay, DEFAULT_GAME_CONFIG, deepMerge, resolveConfig, runPlay, type Body, type GameConfig, type PlaySetup, type ResolvedConfig } from '../../src';
import { diveChance } from '../../src/sim/human';
import { massUnits, weightEdgeUnits } from '../../src/sim/body';
import { bodyRadius } from '../../src/sim/collide';
import { diskParams } from '../../src/sim/diskParams';
import { moveChance } from '../../src/sim/moves';
import { bulkMove, bulkShed, sizedBat, sizedFall, sizeShares } from '../../src/sim/next/bz_size';
import type { Stone } from '../../src/sim/state';
import { tackleChance, tackleReach } from '../../src/sim/yac';

const off = resolveConfig(DEFAULT_GAME_CONFIG);
const on = resolveConfig(deepMerge<GameConfig>(DEFAULT_GAME_CONFIG, { next: { bz: { enabled: true } } }));
const PLAYS = ['slants', 'fourVerticals', 'mesh', 'paBoot', 'insideZone', 'power', 'sweep', 'draw'];
const TINY: Body = { heightIn: 12, weightLb: 100 }, GIANT: Body = { heightIn: 156, weightLb: 1500 }, MAN: Body = { heightIn: 74, weightLb: 220 };

const base = (seed: number): PlaySetup => ({ seed, down: 1, distance: 10, yardsToGoal: 60 });
const sized = (seed: number, body: (id: string, side: string, i: number) => Body | null): PlaySetup => {
  const bodies: Record<string, Body> = {};
  createPlay(off, base(seed)).disks.forEach((d, i) => { const b = body(d.id, d.side, i); if (b) bodies[d.id] = b; });
  return { ...base(seed), bodies };
};
const snap = (config: ResolvedConfig, setup: PlaySetup, playId: string) =>
  runPlay({ config, setup, inputs: [{ tick: 0, input: { type: 'callPlay', playId } }, { tick: 1, input: { type: 'snap' } }], log: false }).state;
const man = (role: Stone['role'], body?: Body): Stone => ({ ...createPlay(off, base(1)).disks[0]!, id: `t-${role}`, role, body }) as Stone;

describe('ordinary bodies', () => {
  it('play bit for bit as with it off, across the whole band', () => {
    const O = on.next.bz.ordinary;
    for (let seed = 1; seed <= 4; seed++) for (const playId of PLAYS) {
      const s = sized(seed, (_id, _side, i) => ({ heightIn: [O.heightIn.min, 74, O.heightIn.max][(i + seed) % 3]!, weightLb: [O.weightLb.max, 220, O.weightLb.min][(i * 2 + seed) % 3]! }));
      expect(snap(on, s, playId)).toEqual(snap(off, s, playId));
      expect(snap(on, base(seed), playId)).toEqual(snap(off, base(seed), playId));
    }
  });
});

describe('extreme bodies', () => {
  it('change nothing with it off, and replay bit for bit with it on', () => {
    const s = sized(5, (_id, side) => (side === 'offense' ? GIANT : TINY));
    expect(sizeShares({ body: GIANT }, off)).toBeNull();
    expect(snap(on, s, 'power')).toEqual(snap(on, s, 'power'));
    expect(snap(on, s, 'power')).not.toEqual(snap(off, s, 'power'));
    // Off, a size past the clamps plays as the clamped size always has.
    expect(massUnits(man('RB', GIANT), off)).toBe(off.body.maxUnits);
    expect(bodyRadius(man('RB', GIANT), off)).toBe(off.body.collision.maxRadiusYds);
    expect(diskParams(off, man('RB', GIANT))).toEqual(diskParams(off, man('RB')));
  });

  it('take up room by size, never wider than tall', () => {
    const r = (b: Body) => bodyRadius(man('LB', b), on);
    expect(r(TINY)).toBeCloseTo(12 / 36 / 2, 6);
    expect(r(TINY)).toBeLessThan(r(MAN));
    expect(r(MAN)).toBeLessThan(r(GIANT));
    expect(r(GIANT)).toBeLessThanOrEqual(on.next.bz.room.maxRadiusYds);
    expect(r({ heightIn: 156, weightLb: 380 })).toBeLessThan(r({ heightIn: 84, weightLb: 380 }));
  });

  it('has no jump at the edge of the band', () => {
    const O = on.next.bz.ordinary, e = 1e-6;
    for (const [a, b] of [[{ heightIn: O.heightIn.max, weightLb: 220 }, { heightIn: O.heightIn.max + e, weightLb: 220 }], [{ heightIn: O.heightIn.min, weightLb: 220 }, { heightIn: O.heightIn.min - e, weightLb: 220 }], [{ heightIn: 74, weightLb: O.weightLb.max }, { heightIn: 74, weightLb: O.weightLb.max + e }], [{ heightIn: 74, weightLb: O.weightLb.min }, { heightIn: 74, weightLb: O.weightLb.min - e }]] as [Body, Body][]) {
      const x = man('RB', a), y = man('RB', b);
      expect(bodyRadius(y, on)).toBeCloseTo(bodyRadius(x, on), 4);
      expect(massUnits(y, on)).toBeCloseTo(massUnits(x, on), 4);
      expect(diskParams(on, y).maxSpeed).toBeCloseTo(diskParams(on, x).maxSpeed, 4);
      expect(tackleChance(man('LB', MAN), y, on)).toBeCloseTo(tackleChance(man('LB', MAN), x, on), 4);
      expect(tackleReach(on, man('RB', MAN), man('LB', b))).toBeCloseTo(tackleReach(on, man('RB', MAN), man('LB', a)), 4);
    }
  });

  it('move by their legs and their load', () => {
    const p = (b: Body) => diskParams(on, man('RB', b));
    expect(p({ heightIn: 156, weightLb: 380 }).maxSpeed).toBeGreaterThan(p(MAN).maxSpeed);
    expect(p({ heightIn: 72, weightLb: 1500 }).maxSpeed).toBeLessThan(p(GIANT).maxSpeed);
    expect(p(TINY).maxSpeed).toBeLessThan(p(MAN).maxSpeed);
    expect(p(GIANT).turnRate).toBeLessThan(p(MAN).turnRate);
    expect(p(GIANT).accel).toBeLessThan(p(MAN).accel);
    expect(p(GIANT).catchRadiusYds).toBeGreaterThan(p(MAN).catchRadiusYds);
    expect(p(TINY).catchRadiusYds).toBeLessThan(p(MAN).catchRadiusYds);
  });

  it('weigh in blocks, tackles and contact moves', () => {
    expect(massUnits(man('DL', GIANT), on)).toBeGreaterThan(massUnits(man('DL', GIANT), off));
    expect(weightEdgeUnits(man('RB', GIANT), man('S', TINY), on)).toBeGreaterThan(off.body.maxUnits);
    const t = (tackler: Body, carrier: Body) => tackleChance(man('S', tackler), man('RB', carrier), on);
    expect(t(MAN, GIANT)).toBeLessThan(0.7);
    expect(t(TINY, GIANT)).toBeLessThan(t(MAN, GIANT));
    expect(t(GIANT, TINY)).toBeGreaterThan(t(MAN, MAN));
    expect(t(GIANT, GIANT)).toBeCloseTo(tackleChance(man('S', GIANT), man('RB', GIANT), off), 1);
    expect(tackleReach(on, man('RB', MAN), man('S', GIANT))).toBeGreaterThan(tackleReach(on, man('RB', MAN), man('S', MAN)));
    expect(sizedFall(man('S', MAN), man('RB', GIANT), on)).toBeGreaterThan(1);
    expect(sizedFall(man('S', GIANT), man('RB', MAN), on)).toBeLessThan(0);
  });

  it('decide a block by bulk, evenly matched men as before', () => {
    const b = (...xs: Body[]) => xs.map((body) => ({ body }));
    expect(bulkShed({ body: MAN }, b(MAN, MAN), on)).toBe(1);
    expect(bulkShed({ body: GIANT }, b(MAN), off)).toBe(1);
    expect(bulkShed({ body: GIANT }, b(GIANT), on)).toBeCloseTo(1, 9);
    expect(bulkShed({ body: MAN }, b(TINY), on)).toBeGreaterThan(5);
    expect(bulkShed({ body: MAN }, b(GIANT), on)).toBeLessThan(0.2);
    expect(bulkShed({ body: GIANT }, b(MAN, GIANT), on)).toBeLessThan(bulkShed({ body: GIANT }, b(MAN, MAN), on));
  });

  it('count once in a game that already counts pounds past the usual clamp, or height', () => {
    const wide = (bz: boolean) => resolveConfig(deepMerge<GameConfig>(DEFAULT_GAME_CONFIG, { body: { maxUnits: 30 }, next: { bz: { enabled: bz } } }));
    const w = wide(true), u = wide(false);
    expect(massUnits(man('RB', GIANT), w)).toBe(massUnits(man('RB', GIANT), u));
    expect(tackleChance(man('S', MAN), man('RB', GIANT), w)).toBe(tackleChance(man('S', MAN), man('RB', GIANT), u));
    expect(bulkShed({ body: GIANT }, [{ body: MAN }], w)).toBe(1);
    expect(sizedFall(man('S', MAN), man('RB', { heightIn: 72, weightLb: 1500 }), w)).toBe(0);
    const tall = (bz: boolean) => resolveConfig(deepMerge<GameConfig>(DEFAULT_GAME_CONFIG, { body: { height: { catchPerInch: 0.02, stridePerInch: 0.006 } }, next: { bz: { enabled: bz } } }));
    expect(diskParams(tall(true), man('WR', GIANT)).maxSpeed).toBe(diskParams(tall(false), man('WR', GIANT)).maxSpeed);
    expect(diskParams(tall(true), man('WR', GIANT)).catchRadiusYds).toBe(diskParams(tall(false), man('WR', GIANT)).catchRadiusYds);
  });

  it('stop counting pounds where weight matters 0×, but keep their room', () => {
    const z = resolveConfig(deepMerge<GameConfig>(DEFAULT_GAME_CONFIG, { body: { lbPerUnit: 1e9 }, next: { bz: { enabled: true } } }));
    const heavy: Body = { heightIn: 72, weightLb: 1500 };
    expect(diskParams(z, man('RB', heavy)).maxSpeed).toBeCloseTo(diskParams(off, man('RB', heavy)).maxSpeed, 4);
    expect(tackleChance(man('S', MAN), man('RB', heavy), z)).toBeCloseTo(tackleChance(man('S', MAN), man('RB', MAN), z), 4);
    expect(bodyRadius(man('RB', heavy), z)).toBe(bodyRadius(man('RB', heavy), on));
  });

  it('count for a person on defense too: his dive at the passer and his rush move', () => {
    const s = createPlay(on, base(3)), qb = { ...s.disks.find((d) => d.role === 'QB')!, body: GIANT }, me = { ...man('DL', TINY), side: 'defense' as const, pos: { ...qb.pos } };
    expect(diveChance(me, qb, s, on)).toBeLessThan(diveChance(me, qb, s, off));
    expect(bulkMove(0.4, { body: TINY }, [{ body: GIANT }], on)).toBeLessThan(0.05);
    expect(bulkMove(0.4, { body: MAN }, [{ body: MAN }], on)).toBe(0.4);
  });

  it('read nonsense as the size it was', () => {
    for (const heightIn of [NaN, 0, -5]) {
      const r = bodyRadius(man('RB', { heightIn, weightLb: 1500 }), on);
      expect(r).toBeGreaterThan(0.2);
      expect(r).toBeLessThanOrEqual(on.next.bz.room.maxRadiusYds);
    }
  });

  it('are hurdled, or not, by height', () => {
    // The man is coming in at him (one standing still is not hurdled at contact).
    const h = (carrier: Body, tackler: Body) => moveChance(on.moves.moves.hurdle, { ...man('RB', carrier), pos: { x: 26, y: 50 }, vel: { x: 0, y: 7 } }, { ...man('S', tackler), pos: { x: 26, y: 53 }, vel: { x: 0, y: -7 } }, { headOn: 1, closingYdsPerS: 5 }, on, 'hurdle');
    expect(h(MAN, TINY)).toBeGreaterThan(h(MAN, MAN));
    expect(h(MAN, GIANT)).toBeLessThan(h(MAN, MAN));
  });

  it('bat passes down only from far above the passer, rolling for nobody else', () => {
    const s = createPlay(on, base(3)), qb = s.disks.find((d) => d.role === 'QB')!, rusher = s.disks.find((d) => d.side === 'defense')!;
    const at = (body: Body, seed: number) => sizedBat({ ...s, rng: seed, disks: [qb, { ...rusher, body, pos: { x: qb.pos.x, y: qb.pos.y + 1.5 } }] }, qb, { x: qb.pos.x, y: qb.pos.y + 20 }, on);
    expect(at({ heightIn: 84, weightLb: 380 }, 7)).toEqual({ id: null, rng: 7 });
    let n = 0;
    for (let i = 0; i < 400; i++) if (at(GIANT, i * 7919 + 1).id) n++;
    expect(n / 400).toBeGreaterThan(0.3);
    expect(n / 400).toBeLessThan(0.55);
  });

  it('are thrown to and from at their own height, in the view only', () => {
    const fly = (config: ResolvedConfig, who: 'QB' | 'target', b: Body | null, t: number): number => {
      const s = createPlay(config, base(3)), qb = s.disks.find((d) => d.role === 'QB')!, wr = s.disks.find((d) => d.role === 'WR')!;
      const sizedMan = who === 'QB' ? qb.id : wr.id;
      return renderView({
        ...s, phase: 'live', timeMs: 1000 * t, disks: s.disks.map((d) => (d.id === sizedMan && b ? { ...d, body: b } : d)),
        ball: { status: 'inFlight', from: qb.pos, to: { x: wr.pos.x, y: wr.pos.y + 10 }, targetId: wr.id, style: 'normal', lateral: null, launchMs: 0, arriveMs: 1000 },
      } as unknown as Parameters<typeof renderView>[0], config).ball.height;
    };
    const { releaseYds, catchYds } = on.view.ball;
    expect(fly(on, 'QB', MAN, 0)).toBe(releaseYds);
    expect(fly(on, 'target', MAN, 1)).toBe(catchYds);
    expect(fly(on, 'QB', GIANT, 0)).toBeCloseTo(releaseYds * (156 / 84), 6);
    expect(fly(on, 'target', GIANT, 1)).toBeCloseTo(catchYds * (156 / 84), 6);
    expect(fly(on, 'target', TINY, 1)).toBeCloseTo(catchYds * (12 / 64), 6);
    // Off, or for ordinary men: the arc as it has always been drawn, to the bit (a one-second flight).
    const { gravityYdsPerS2 } = on.view.ball, apex = gravityYdsPerS2 / 8;
    for (const t of [0, 0.3, 0.7, 1]) {
      const was = releaseYds + (catchYds - releaseYds) * t + 4 * apex * t * (1 - t);
      expect(fly(off, 'target', GIANT, t)).toBe(was);
      expect(fly(on, 'target', MAN, t)).toBe(was);
      expect(fly(on, 'target', null, t)).toBe(was);
    }
    // In his hands the height is the neutral body's: the figure scales it when the ball is drawn.
    const s = createPlay(on, base(3)), qb = s.disks.find((d) => d.role === 'QB')!;
    expect(renderView({ ...s, disks: s.disks.map((d) => (d.id === qb.id ? { ...d, body: GIANT } : d)) }, on).ball.height).toBe(on.view.ball.carryYds);
  });

  it('every mix of sizes ends its play with finite numbers', () => {
    const picks: Body[] = [TINY, GIANT, { heightIn: 12, weightLb: 1500 }, { heightIn: 156, weightLb: 100 }, MAN];
    for (let seed = 1; seed <= 5; seed++) for (const playId of PLAYS) {
      const s = snap(on, sized(seed, (_id, _side, i) => picks[(i * 3 + seed) % picks.length]!), playId);
      expect(s.phase).toBe('resolved');
      expect(Number.isFinite(s.result!.yards)).toBe(true);
      for (const d of s.disks) expect([d.pos.x, d.pos.y, d.vel.x, d.vel.y].every(Number.isFinite)).toBe(true);
    }
  });
});
