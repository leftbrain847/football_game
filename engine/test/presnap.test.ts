import { describe, expect, it } from 'vitest';
import { canSetMotion, canSetRoute, diskParams, isReceiver, step } from '../src';
import { config, disk, feed, idle, play, speedOf } from './helpers';

const cfg = config();
const receivers = (s: ReturnType<typeof play>) => s.disks.filter((d) => d.side === 'offense' && d.role !== 'QB');

describe('pre-snap', () => {
  it('starts in presnap with disks at rest on their spots', () => {
    const s = play(cfg);
    expect(s.phase).toBe('presnap');
    for (const d of s.disks) {
      expect(d.vel).toEqual({ x: 0, y: 0 });
      expect(d.pos).toEqual(d.home);
    }
  });

  it('a motion animates immediately when selected', () => {
    const s = feed(play(cfg), [{ type: 'setMotion', diskId: 'o1', motionId: 'jet' }], cfg);
    const o1 = disk(s, 'o1');
    expect(o1.motionId).toBe('jet');
    expect(o1.path?.kind).toBe('motion');
    expect(speedOf(o1.vel)).toBeGreaterThan(0);
    expect(o1.pos).not.toEqual(o1.home);
  });

  it('any number of disks can be in motion at once', () => {
    const s0 = play(cfg);
    const inputs = receivers(s0).map((d) => ({ type: 'setMotion' as const, diskId: d.id, motionId: 'shiftIn' }));
    const s = idle(feed(s0, inputs, cfg), 3, cfg);
    for (const d of receivers(s)) expect(speedOf(d.vel)).toBeGreaterThan(0);
  });

  it('selecting a route does not move the disk before the snap', () => {
    const s = idle(feed(play(cfg), [{ type: 'setRoute', diskId: 'o1', routeId: 'post' }], cfg), 5, cfg);
    expect(disk(s, 'o1').routeId).toBe('post');
    expect(disk(s, 'o1').pos).toEqual(disk(s, 'o1').home);
  });

  it('clearing a motion brakes the disk to a stop', () => {
    let s = idle(feed(play(cfg), [{ type: 'setMotion', diskId: 'o1', motionId: 'jet' }], cfg), 10, cfg);
    s = idle(feed(s, [{ type: 'setMotion', diskId: 'o1', motionId: null }], cfg), 40, cfg);
    expect(disk(s, 'o1').path).toBeNull();
    expect(speedOf(disk(s, 'o1').vel)).toBe(0);
  });

  it('a finished motion settles at rest', () => {
    const s = idle(feed(play(cfg), [{ type: 'setMotion', diskId: 'o1', motionId: 'shiftOut' }], cfg), 100, cfg);
    expect(speedOf(disk(s, 'o1').vel)).toBe(0);
  });

  it('offense stays behind the LOS pre-snap, even when a motion points past it', () => {
    const c = config({ motions: { entries: [{ id: 'fwd', label: 'Fwd', mirror: false, end: 'stop', waypoints: [{ dx: 0, dy: 15 }] }] } });
    let s = feed(play(c), [{ type: 'setMotion', diskId: 'o1', motionId: 'fwd' }], c);
    const r = diskParams(c, disk(s, 'o1')).radiusYds;
    for (let i = 0; i < 60; i++) {
      s = step(s, [], c);
      expect(disk(s, 'o1').pos.y).toBeLessThanOrEqual(s.losY - r - c.sim.losGapYds + 1e-9);
    }
  });

  it('defense stays past the LOS pre-snap', () => {
    const s0 = play(cfg);
    const shifted = { ...s0, disks: s0.disks.map((d) => (d.id === 'd0' ? { ...d, home: { x: d.home.x, y: s0.losY - 10 } } : d)) };
    const s = idle(shifted, 60, cfg);
    const r = diskParams(cfg, disk(s, 'd0')).radiusYds;
    expect(disk(s, 'd0').pos.y).toBeCloseTo(s.losY + r + cfg.sim.losGapYds);
  });

  it('ignores inputs naming unknown disks, routes, motions or the QB', () => {
    const s0 = play(cfg);
    const s = feed(
      s0,
      [
        { type: 'setRoute', diskId: 'o1', routeId: 'nope' },
        { type: 'setRoute', diskId: 'o0', routeId: 'go' },
        { type: 'setRoute', diskId: 'd0', routeId: 'go' },
        { type: 'setMotion', diskId: 'zz', motionId: 'jet' },
        { type: 'setMotion', diskId: 'o1', motionId: 'nope' },
        { type: 'setQbSlide', slideId: 'nope' },
      ],
      cfg,
    );
    expect(s.disks.every((d) => d.routeId === null && d.motionId === null && d.path === null)).toBe(true);
    expect(s.qb.slideId).toBeNull();
  });

  it('selects a QB slide', () => {
    expect(feed(play(cfg), [{ type: 'setQbSlide', slideId: 'slideLeft' }], cfg).qb.slideId).toBe('slideLeft');
  });

  it('waits indefinitely for the hike', () => {
    expect(idle(play(cfg), 2000, cfg).phase).toBe('presnap');
  });
});

describe('canSetRoute / canSetMotion', () => {
  const s0 = play(cfg);
  const wr = s0.disks.find((d) => d.side === 'offense' && d.role !== 'QB' && isReceiver(d))!;
  const lineman = s0.disks.find((d) => d.side === 'offense' && !isReceiver(d))!;
  const routeId = cfg.routes.entries[0]!.id;

  it('setRoute: ok for a receiver with a known route, and for clearing', () => {
    expect(canSetRoute(s0, wr.id, routeId, cfg)).toEqual({ ok: true });
    expect(canSetRoute(s0, wr.id, null, cfg)).toEqual({ ok: true });
  });
  it('setRoute: refuses an unknown disk, a non-receiver, an unknown route and a route outside the tree', () => {
    expect(canSetRoute(s0, 'nobody', routeId, cfg)).toEqual({ ok: false, reason: 'unknown_disk' });
    expect(canSetRoute(s0, lineman.id, routeId, cfg)).toEqual({ ok: false, reason: 'not_a_receiver' });
    expect(canSetRoute(s0, wr.id, 'no_such_route', cfg)).toEqual({ ok: false, reason: 'unknown_route' });
    const narrow = { ...s0, disks: s0.disks.map((d) => (d.id === wr.id ? { ...d, routeTree: ['__none__'] } : d)) };
    expect(canSetRoute(narrow, wr.id, routeId, cfg)).toEqual({ ok: false, reason: 'route_not_in_tree' });
  });
  it('setMotion: ok for a receiver with a known motion, and for clearing', () => {
    expect(canSetMotion(s0, wr.id, 'jet', cfg)).toEqual({ ok: true });
    expect(canSetMotion(s0, wr.id, null, cfg)).toEqual({ ok: true });
  });
  it('setMotion: refuses an unknown disk, a non-receiver and an unknown motion', () => {
    expect(canSetMotion(s0, 'nobody', 'jet', cfg)).toEqual({ ok: false, reason: 'unknown_disk' });
    expect(canSetMotion(s0, lineman.id, 'jet', cfg)).toEqual({ ok: false, reason: 'not_a_receiver' });
    expect(canSetMotion(s0, wr.id, 'no_such_motion', cfg)).toEqual({ ok: false, reason: 'unknown_motion' });
  });
});
