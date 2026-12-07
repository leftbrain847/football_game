import { describe, expect, it } from 'vitest';
import { angleOf, integrate, moveDisks, runPlay, step, type DiskParams, type Kinematics, type PlayState, type ResolvedConfig, type SimConfig } from '../src';
import { SETUP, feed, fullConfig, play } from './helpers';

// Momentum on a turn (`sim.turnCost`, J 2026-12-06).
const base = fullConfig();
const RB = base.disks.roles.RB;
const dt = base.sim.tickMs / 1000;
const simWith = (o: Partial<SimConfig['turnCost']>): SimConfig => ({ ...base.sim, turnCost: { ...base.sim.turnCost, ...o } });

/** A back at full speed up +y cuts `deg` toward +x: his lowest speed over the cut. */
function lowest(deg: number, params: DiskParams, sim: SimConfig, agility?: number): number {
  let k: Kinematics = { pos: { x: 0, y: 0 }, vel: { x: 0, y: params.maxSpeed } };
  const a = (deg * Math.PI) / 180;
  const cmd = { type: 'seek' as const, point: { x: 100 * Math.sin(a), y: 100 * Math.cos(a) }, speed: params.maxSpeed, arrive: false };
  let low = params.maxSpeed;
  for (let i = 0; i < 30; i++) {
    k = integrate(k, cmd, params, sim, dt, undefined, agility ?? params.turnRate);
    low = Math.min(low, Math.hypot(k.vel.x, k.vel.y));
  }
  return low;
}

describe('a turn costs speed (sim.turnCost)', () => {
  const on = simWith({ enabled: true }), off = simWith({ enabled: false });
  for (const deg of [45, 90]) {
    it(`a carrier at full speed cutting ${deg}° loses speed, an agile one less`, () => {
      const stiff = { ...RB, turnRate: 3 }, agile = { ...RB, turnRate: 6 };
      const lostStiff = lowest(deg, stiff, off) - lowest(deg, stiff, on);
      const lostAgile = lowest(deg, agile, off) - lowest(deg, agile, on);
      expect(lostStiff).toBeGreaterThan(0.1);
      expect(lostAgile).toBeGreaterThan(0);
      expect(lowest(deg, agile, on)).toBeGreaterThan(lowest(deg, stiff, on));
      // The same turn, only his agility differs: the more agile man loses less.
      expect(lowest(deg, RB, on, 6)).toBeGreaterThan(lowest(deg, RB, on, 3));
    });
  }

  it('never brakes faster than brakeFactor × accel', () => {
    const sim = simWith({ perRad: 50 });
    let k: Kinematics = { pos: { x: 0, y: 0 }, vel: { x: 0, y: RB.maxSpeed } };
    const cmd = { type: 'seek' as const, point: { x: 100, y: 0 }, speed: RB.maxSpeed, arrive: false };
    for (let i = 0; i < 10; i++) {
      const before = Math.hypot(k.vel.x, k.vel.y);
      k = integrate(k, cmd, RB, sim, dt, undefined, RB.turnRate);
      expect(before - Math.hypot(k.vel.x, k.vel.y)).toBeLessThanOrEqual(RB.accel * sim.turnCost.brakeFactor * dt + 1e-9);
    }
  });

  it('enabled: false keeps all his speed through a turn bar the cut target, as before', () => {
    const off2 = simWith({ enabled: false, perRad: 99 });
    expect(lowest(90, RB, off2)).toBe(lowest(90, RB, off));
  });

  it('is deterministic', () => {
    const go = () => runPlay({ config: base, setup: { ...SETUP, seed: 9, yardsToGoal: 70 }, inputs: [{ tick: 0, input: { type: 'setRun', runId: 'outsideZone', dir: 1 } }, { tick: 1, input: { type: 'snap' } }] }).state;
    expect(JSON.stringify(go())).toBe(JSON.stringify(go()));
  });
});

describe('the ball carrier plants on a cut past 90° (sim.turnCost.carrierPlant)', () => {
  const handed = (cfg: ResolvedConfig): PlayState => {
    let s = feed(play(cfg), [{ type: 'setRun', runId: 'insideZone', dir: 1 }, { type: 'snap' }], cfg);
    while (!s.yac && s.phase === 'live') s = step(s, [], cfg);
    return s;
  };
  /** The carrier running full speed back toward his own goal while his policy wants upfield. */
  const reversed = (cfg: ResolvedConfig) => {
    const s = handed(cfg);
    const id = s.yac!.carrierId;
    const disks = s.disks.map((d) => (d.id === id ? { ...d, vel: { x: 0, y: -8 } } : d));
    const next = moveDisks({ ...s, disks }, cfg).disks.find((d) => d.id === id)!;
    return { heading: angleOf(next.vel), speed: Math.hypot(next.vel.x, next.vel.y) };
  };

  it('brakes along his line instead of curving round', () => {
    const planted = reversed(fullConfig({ sim: { turnCost: { enabled: true, carrierPlant: true } } }));
    const curved = reversed(fullConfig({ sim: { turnCost: { enabled: true, carrierPlant: false } } }));
    expect(planted.heading).toBeCloseTo(-Math.PI / 2, 9);
    expect(planted.speed).toBeLessThan(8);
    expect(Math.abs(curved.heading + Math.PI / 2)).toBeGreaterThan(0.01);
  });
});
