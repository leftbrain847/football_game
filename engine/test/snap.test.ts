import { describe, expect, it } from 'vitest';
import { diskBounds, diskParams, resolvePath, step } from '../src';
import { config, disk, feed, idle, play } from './helpers';

const cfg = config();

function inMotion(c = cfg) {
  const s = feed(play(c), [{ type: 'setMotion', diskId: 'o1', motionId: 'jet' }, { type: 'setRoute', diskId: 'o1', routeId: 'go' }], c);
  return idle(s, 8, c);
}

describe('snap', () => {
  it('hike moves to live, starts the pocket timer and ignores later inputs', () => {
    const s = feed(play(cfg), [{ type: 'snap' }], cfg);
    expect(s.phase).toBe('live');
    expect(s.snapTimeMs).toBe(s.timeMs);
    const after = feed(s, [{ type: 'setRoute', diskId: 'o1', routeId: 'go' }, { type: 'snap' }], cfg);
    expect(disk(after, 'o1').routeId).toBeNull();
    expect(after.snapTimeMs).toBe(s.snapTimeMs);
  });

  it('each route begins from the disk exact position at the snap', () => {
    const s = feed(inMotion(), [{ type: 'snap' }], cfg);
    const o1 = disk(s, 'o1');
    const go = cfg.routes.entries.find((r) => r.id === 'go')!;
    const bounds = diskBounds(o1, diskParams(cfg, o1).radiusYds, 'live', s.losY, cfg);
    expect(o1.path).toEqual(resolvePath(go, 'route', o1.pos, s.timeMs, cfg.sport, bounds));
  });

  it('motion carries momentum through the snap', () => {
    const pre = inMotion();
    const hiked = feed(pre, [{ type: 'snap' }], cfg);
    const notHiked = feed(pre, [], cfg);
    expect(disk(hiked, 'o1').vel).toEqual(disk(notHiked, 'o1').vel);
    expect(Math.abs(disk(hiked, 'o1').vel.x)).toBeGreaterThan(1);
    // First live tick: the go route points straight downfield, but the disk is
    // still carrying its lateral motion (turn rate limits the redirect).
    const live = step(hiked, [], cfg);
    expect(Math.sign(disk(live, 'o1').vel.x)).toBe(Math.sign(disk(hiked, 'o1').vel.x));
    expect(Math.abs(disk(live, 'o1').vel.x)).toBeGreaterThan(1);
  });

  it('with motionCarriesMomentum off, routes start from rest', () => {
    const c = config({ sim: { motionCarriesMomentum: false } });
    const s = feed(inMotion(c), [{ type: 'snap' }], c);
    expect(disk(s, 'o1').vel).toEqual({ x: 0, y: 0 });
  });

  it('receivers without a route use the library default (null = settle)', () => {
    expect(disk(feed(play(cfg), [{ type: 'snap' }], cfg), 'o2').path).toBeNull();
    const c = config({ routes: { defaultRouteId: 'go' } });
    expect(disk(feed(play(c), [{ type: 'snap' }], c), 'o2').path?.defId).toBe('go');
  });

  it('the QB starts its selected slide', () => {
    const s = feed(play(cfg), [{ type: 'setQbSlide', slideId: 'slideRight' }, { type: 'snap' }], cfg);
    const qb = disk(s, 'o0');
    expect(qb.path?.defId).toBe('slideRight');
    const later = idle(s, 30, cfg);
    expect(disk(later, 'o0').pos.x).toBeGreaterThan(qb.pos.x);
    expect(later.ball).toEqual({ status: 'held', carrierId: 'o0' });
  });
});
