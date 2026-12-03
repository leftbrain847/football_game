import { describe, expect, it } from 'vitest';
import { angleDelta, angleOf, integrate, type Kinematics, type SteerCommand } from '../src';
import { config, speedOf } from './helpers';

const cfg = config();
const params = cfg.disks.roles.WR;
const dt = cfg.sim.tickMs / 1000;

function run(k: Kinematics, cmd: SteerCommand, ticks: number): Kinematics[] {
  const out: Kinematics[] = [];
  let cur = k;
  for (let i = 0; i < ticks; i++) out.push((cur = integrate(cur, cmd, params, cfg.sim, dt)));
  return out;
}

describe('steering physics', () => {
  it('accelerates no faster than accel and never exceeds max speed', () => {
    const seek: SteerCommand = { type: 'seek', point: { x: 0, y: 1000 }, speed: 99, arrive: false };
    let prev = 0;
    for (const k of run({ pos: { x: 0, y: 0 }, vel: { x: 0, y: 0 } }, seek, 100)) {
      const s = speedOf(k.vel);
      expect(s - prev).toBeLessThanOrEqual(params.accel * dt + 1e-9);
      expect(s).toBeLessThanOrEqual(params.maxSpeed + 1e-9);
      prev = s;
    }
    expect(prev).toBeCloseTo(params.maxSpeed);
  });

  it('turns no faster than turnRate while moving', () => {
    const k0 = { pos: { x: 0, y: 0 }, vel: { x: params.maxSpeed, y: 0 } };
    const seekBack: SteerCommand = { type: 'seek', point: { x: -100, y: 1 }, speed: params.maxSpeed, arrive: false };
    let heading = angleOf(k0.vel);
    for (const k of run(k0, seekBack, 10)) {
      if (speedOf(k.vel) === 0) continue;
      expect(Math.abs(angleDelta(heading, angleOf(k.vel)))).toBeLessThanOrEqual(params.turnRate * dt + 1e-9);
      heading = angleOf(k.vel);
    }
  });

  it('can face any direction from rest', () => {
    const k = integrate({ pos: { x: 0, y: 0 }, vel: { x: 0, y: 0 } }, { type: 'seek', point: { x: -5, y: 0 }, speed: 5, arrive: false }, params, cfg.sim, dt);
    expect(k.vel.x).toBeLessThan(0);
    expect(k.vel.y).toBeCloseTo(0);
  });

  it('slows into sharp cuts', () => {
    const k0 = { pos: { x: 0, y: 0 }, vel: { x: 0, y: params.maxSpeed } };
    const cut = integrate(k0, { type: 'seek', point: { x: 10, y: 0 }, speed: params.maxSpeed, arrive: false }, params, cfg.sim, dt);
    expect(speedOf(cut.vel)).toBeLessThan(params.maxSpeed);
  });

  it('arrives and stops on a point', () => {
    const ks = run({ pos: { x: 0, y: 0 }, vel: { x: 0, y: 0 } }, { type: 'seek', point: { x: 0, y: 5 }, speed: params.maxSpeed, arrive: true }, 80);
    const last = ks[ks.length - 1]!;
    expect(last.pos.y).toBeCloseTo(5, 0);
    expect(speedOf(last.vel)).toBeLessThan(0.5);
  });

  it('coast keeps velocity; stop brakes at accel', () => {
    const k0 = { pos: { x: 0, y: 0 }, vel: { x: 3, y: 4 } };
    expect(integrate(k0, { type: 'coast' }, params, cfg.sim, dt).vel).toEqual({ x: 3, y: 4 });
    expect(speedOf(integrate(k0, { type: 'stop' }, params, cfg.sim, dt).vel)).toBeCloseTo(5 - params.accel * dt);
  });

  it('a plant and drive reverses along the line instead of curving round (sim.plant)', () => {
    // Running upfield at full speed, told to come back the way he came.
    const k0 = { pos: { x: 0, y: 0 }, vel: { x: 0, y: params.maxSpeed } };
    const back = { type: 'seek' as const, point: { x: 0, y: -50 }, speed: 99, arrive: false };
    const curve = run(k0, back, 20);
    const plant = run(k0, { ...back, plant: true }, 20);
    // Planting, he never drifts sideways (curving round, he does) and is heading back within the run.
    for (const k of plant) expect(Math.abs(k.pos.x)).toBeLessThan(1e-9);
    expect(Math.max(...curve.map((k) => Math.abs(k.pos.x)))).toBeGreaterThan(0.5);
    const firstBack = (ks: Kinematics[]) => ks.findIndex((k) => k.vel.y < 0);
    expect(firstBack(plant)).toBeGreaterThanOrEqual(0);
    // He brakes no harder than brakeFactor × accel, and turns once down to freeTurnFraction of top speed.
    const s1 = speedOf(plant[0]!.vel);
    expect(params.maxSpeed - s1).toBeLessThanOrEqual(params.accel * cfg.sim.plant.brakeFactor * dt + 1e-9);
    const turned = plant[firstBack(plant)]!;
    expect(speedOf(turned.vel)).toBeLessThanOrEqual(params.maxSpeed * cfg.sim.plant.freeTurnFraction + 1e-9);
  });

  it('a plant only changes reversals: a seek within 90 degrees steers as before', () => {
    const k0 = { pos: { x: 0, y: 0 }, vel: { x: 0, y: params.maxSpeed } };
    const ahead = { type: 'seek' as const, point: { x: 20, y: 30 }, speed: 99, arrive: false };
    expect(run(k0, { ...ahead, plant: true }, 10)).toEqual(run(k0, ahead, 10));
  });
});
