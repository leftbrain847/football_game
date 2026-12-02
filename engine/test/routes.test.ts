import { describe, expect, it } from 'vitest';
import { DEFAULT_MOTIONS, DEFAULT_QB_SLIDES, DEFAULT_ROUTES, ballX, followPath, resolvePath, type PathDef } from '../src';
import { config } from './helpers';

const cfg = config();
const OPEN = { minX: -1e9, maxX: 1e9, minY: -1e9, maxY: 1e9 };
const out: PathDef = { id: 'out', label: 'Out', mirror: true, end: 'continue', waypoints: [{ dx: 0, dy: 6 }, { dx: 8, dy: 6 }] };

describe('route and motion libraries', () => {
  it('have unique ids per library', () => {
    for (const lib of [DEFAULT_ROUTES.entries, DEFAULT_MOTIONS.entries, DEFAULT_QB_SLIDES.entries]) {
      expect(new Set(lib.map((e) => e.id)).size).toBe(lib.length);
    }
  });

  it('motions never ask a disk to cross the LOS', () => {
    for (const m of DEFAULT_MOTIONS.entries) for (const w of m.waypoints) expect(w.dy).toBeLessThanOrEqual(0);
  });

  it('QB slides are not mirrored and include left, right and hold', () => {
    expect(DEFAULT_QB_SLIDES.entries.every((e) => !e.mirror)).toBe(true);
    const ids = DEFAULT_QB_SLIDES.entries.map((e) => e.id);
    expect(ids).toEqual(expect.arrayContaining(['hold', 'slideLeft', 'slideRight']));
  });
});

describe('resolvePath', () => {
  it('is relative to the origin and mirrors toward the nearest sideline', () => {
    const cx = ballX(cfg.sport);
    const right = resolvePath(out, 'route', { x: cx + 10, y: 50 }, 0, cfg.sport, OPEN);
    const left = resolvePath(out, 'route', { x: cx - 10, y: 50 }, 0, cfg.sport, OPEN);
    expect(right.waypoints[1]).toMatchObject({ x: cx + 18, y: 56 });
    expect(left.waypoints[1]).toMatchObject({ x: cx - 18, y: 56 });
  });

  it('does not mirror unmirrored paths', () => {
    const def = { ...out, mirror: false };
    const left = resolvePath(def, 'slide', { x: 5, y: 50 }, 0, cfg.sport, OPEN);
    expect(left.waypoints[1]?.x).toBe(13);
  });

  it('clamps waypoints into the reachable bounds', () => {
    const p = resolvePath(out, 'route', { x: 50, y: 50 }, 0, cfg.sport, { minX: 1, maxX: 52, minY: 1, maxY: 55 });
    expect(p.waypoints[0]).toMatchObject({ x: 50, y: 55 });
    expect(p.waypoints[1]).toMatchObject({ x: 52, y: 55 });
  });

  it('defaults speed to 1 and break time to none', () => {
    const p = resolvePath(out, 'route', { x: 5, y: 5 }, 100, cfg.sport, OPEN);
    expect(p.waypoints[0]).toMatchObject({ speed: 1, breakAtMs: null });
    expect(p.startMs).toBe(100);
  });
});

describe('followPath', () => {
  const params = cfg.disks.roles.WR;
  const path = resolvePath(out, 'route', { x: 40, y: 50 }, 0, cfg.sport, OPEN);

  it('seeks the current waypoint at max speed × scalar', () => {
    const { command } = followPath(path, { x: 40, y: 50 }, 0, params, cfg.sim);
    expect(command).toMatchObject({ type: 'seek', point: { x: 40, y: 56 }, speed: params.maxSpeed, arrive: false });
  });

  it('advances past reached waypoints', () => {
    const r = followPath(path, { x: 40, y: 56 - cfg.sim.arriveRadiusYds / 2 }, 0, params, cfg.sim);
    expect(r.path.index).toBe(1);
  });

  it('coasts after the last waypoint of a continue path, stops on a stop path', () => {
    const done = { ...path, index: 2 };
    expect(followPath(done, { x: 0, y: 0 }, 0, params, cfg.sim).command.type).toBe('coast');
    expect(followPath({ ...done, end: 'stop' }, { x: 0, y: 0 }, 0, params, cfg.sim).command.type).toBe('stop');
  });

  it('holds the heading until a waypoint break time', () => {
    const timed = resolvePath(
      { ...out, waypoints: [{ dx: 0, dy: 6 }, { dx: 8, dy: 6, breakAtMs: 900 }] },
      'route',
      { x: 40, y: 50 },
      0,
      cfg.sport,
      OPEN,
    );
    const at = { x: 40, y: 56 };
    expect(followPath(timed, at, 500, params, cfg.sim).command.type).toBe('coast');
    expect(followPath(timed, at, 900, params, cfg.sim).command.type).toBe('seek');
  });
});
