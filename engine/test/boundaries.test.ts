import { describe, expect, it } from 'vitest';
import { applyLos, fieldLength, reflectFieldEdges, step, type PathDef } from '../src';
import { bodyRadius } from '../src/sim/collide';
import { config, disk, feed, play } from './helpers';

const cfg = config();
const e = cfg.sim.boundaryRestitution;
const r = 0.75;

describe('field edges', () => {
  it('reflect off the sidelines like a pool ball, losing restitution', () => {
    const left = reflectFieldEdges({ pos: { x: 0.2, y: 50 }, vel: { x: -4, y: 3 } }, r, cfg);
    expect(left).toEqual({ pos: { x: r, y: 50 }, vel: { x: 4 * e, y: 3 } });
    const right = reflectFieldEdges({ pos: { x: 60, y: 50 }, vel: { x: 4, y: 3 } }, r, cfg);
    expect(right.pos.x).toBe(cfg.sport.field.widthYds - r);
    expect(right.vel).toEqual({ x: -4 * e, y: 3 });
  });

  it('reflect off the far end line', () => {
    const far = reflectFieldEdges({ pos: { x: 20, y: 500 }, vel: { x: 1, y: 6 } }, r, cfg);
    expect(far.pos.y).toBe(fieldLength(cfg.sport) - r);
    expect(far.vel).toEqual({ x: 1, y: -6 * e });
  });

  it('a receiver running into the sideline bounces back into the field', () => {
    const c = config({
      routes: { entries: [{ id: 'wide', label: 'Wide', mirror: true, end: 'continue', waypoints: [{ dx: 3, dy: 3 }] }] },
    });
    let s = feed(play(c), [{ type: 'setRoute', diskId: 'o1', routeId: 'wide' }, { type: 'snap' }], c);
    const outward = Math.sign(disk(s, 'o1').path!.waypoints[0]!.x - disk(s, 'o1').pos.x);
    let bounced = false;
    for (let i = 0; i < 60; i++) {
      s = step(s, [], c);
      const o1 = disk(s, 'o1');
      // With bodies on, the edge reads his body, not the disk.
      const rb = bodyRadius(o1, c);
      expect(o1.pos.x).toBeGreaterThanOrEqual(rb - 1e-9);
      expect(o1.pos.x).toBeLessThanOrEqual(c.sport.field.widthYds - rb + 1e-9);
      if (Math.sign(o1.vel.x) === -outward) bounced = true;
    }
    expect(bounced).toBe(true);
  });
});

describe('LOS', () => {
  const losY = 50;

  it('is a one-way wall for an offense disk once it has crossed', () => {
    const offense = { side: 'offense' as const, crossedLos: true };
    const hit = applyLos({ pos: { x: 10, y: losY - 0.3 }, vel: { x: 2, y: -5 } }, offense, r, 'live', losY, cfg);
    expect(hit.pos.y).toBe(losY);
    expect(hit.vel).toEqual({ x: 2, y: 5 * cfg.sim.losWallRestitution });
  });

  it('leaves a man a block has driven back behind it where he is (he hopped up to 4 yards to the line when the block ended)', () => {
    const back = { side: 'offense' as const, crossedLos: true, pos: { x: 10, y: losY - 3.8 } };
    const k = { pos: { x: 10, y: losY - 3.7 }, vel: { x: 0, y: 2 } };
    expect(applyLos(k, back, r, 'live', losY, cfg)).toEqual({ ...k, crossedLos: false });
    // From the far side he still stops at it.
    expect(applyLos(k, { ...back, pos: { x: 10, y: losY + 0.1 } }, r, 'live', losY, cfg).pos.y).toBe(losY);
  });

  it('does not stop offense disks that have not crossed yet (QB, backs)', () => {
    const qb = { side: 'offense' as const, crossedLos: false };
    const k = { pos: { x: 10, y: losY - 6 }, vel: { x: 0, y: -2 } };
    expect(applyLos(k, qb, r, 'live', losY, cfg)).toEqual({ ...k, crossedLos: false });
    expect(applyLos({ ...k, pos: { x: 10, y: losY + 1 } }, qb, r, 'live', losY, cfg).crossedLos).toBe(true);
  });

  it('does not bound defenders after the snap', () => {
    const k = { pos: { x: 10, y: losY - 3 }, vel: { x: 0, y: -2 } };
    expect(applyLos(k, { side: 'defense', crossedLos: false }, r, 'live', losY, cfg)).toEqual({ ...k, crossedLos: false });
  });

  it('a receiver that comes back toward the LOS stops at it', () => {
    const comeback: PathDef = { id: 'back', label: 'Back', mirror: false, end: 'stop', waypoints: [{ dx: 0, dy: 4 }, { dx: 0, dy: -10 }] };
    const c = config({ routes: { entries: [comeback] } });
    let s = feed(play(c), [{ type: 'setRoute', diskId: 'o1', routeId: 'back' }, { type: 'snap' }], c);
    let crossed = false;
    for (let i = 0; i < 100; i++) {
      s = step(s, [], c);
      const o1 = disk(s, 'o1');
      crossed ||= o1.crossedLos;
      if (crossed) expect(o1.pos.y).toBeGreaterThanOrEqual(s.losY);
    }
    expect(crossed).toBe(true);
    expect(disk(s, 'o1').pos.y).toBe(s.losY);
  });
});
