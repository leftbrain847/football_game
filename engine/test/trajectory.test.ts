import { describe, expect, it } from 'vitest';
import { advanceDisk, trajectory, type Stone } from '../src';
import { disk, feed, gameConfig, idle, play } from './helpers';

/** A receiver's future the slow way: advanceDisk tick by tick, nothing shared. */
const fresh = (d: Stone, cfg: ReturnType<typeof gameConfig>, losY: number, timeMs: number, n: number): Stone[] => {
  const out = [d];
  for (let i = 1; i <= n; i++) out.push(advanceDisk(out[i - 1]!, cfg, 'live', losY, timeMs + (i - 1) * cfg.sim.tickMs));
  return out;
};

describe('trajectory reuse', () => {
  const cfg = gameConfig({ formation: { defenseCount: 1 }, qb: { policy: 'pocketExpiry' }, sim: { pocketTimerMs: 99999 } });
  const start = feed(play(cfg), [{ type: 'setRoute', diskId: 'o1', routeId: 'slant' }, { type: 'snap' }], cfg);

  it('a later look at the same receiver reuses the earlier future and is exactly the fresh one', () => {
    const first = trajectory(disk(start, 'o1'), cfg, start.losY, start.timeMs);
    first.at(40);
    const later = idle(start, 7, cfg), r = disk(later, 'o1');
    const again = trajectory(r, cfg, later.losY, later.timeMs), want = fresh(r, cfg, later.losY, later.timeMs, 50);
    // The real receiver after 7 ticks is the projected one, so the old future is reused (at(0) is that very object).
    expect(again.at(0)).toBe(first.at(7));
    for (let n = 0; n <= 50; n++) expect(again.at(n)).toEqual(want[n]);
  });

  it('a disk that differs in anything gets its own future', () => {
    trajectory(disk(start, 'o1'), cfg, start.losY, start.timeMs).at(20);
    const later = idle(start, 5, cfg), r = disk(later, 'o1'), nudged = { ...r, pos: { x: r.pos.x + 0.25, y: r.pos.y } };
    const t = trajectory(nudged, cfg, later.losY, later.timeMs), want = fresh(nudged, cfg, later.losY, later.timeMs, 30);
    expect(t.at(0)).toBe(nudged);
    for (let n = 0; n <= 30; n++) expect(t.at(n)).toEqual(want[n]);
  });
});
