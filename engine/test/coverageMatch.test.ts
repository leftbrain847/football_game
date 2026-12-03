import { describe, expect, it } from 'vitest';
import {
  breakMargin,
  containShedPerS,
  coverageDefense,
  deepLanes,
  lineCommands,
  matchUnderneath,
  type Assignment,
  type Observation,
  type PlayState,
  type ResolvedConfig,
  type SteerCommand,
  type Vec,
} from '../src';
import { feed, fullConfig, idle, play } from './helpers';

type R = { id: string; pos: Vec; vel: Vec };

/** What the defense sees: just these receivers, standing where given. */
const seen = (state: PlayState, rs: R[]): Observation => ({ timeMs: state.timeMs, offense: rs, ball: state.ball });

const zone = (x: number, y: number, deep = false): Assignment => ({ type: 'zone', landmark: { x, y }, deep });

describe('pattern matching underneath (defense.match)', () => {
  const cfg = fullConfig();
  const s = play(cfg); // offense attacks +y from losY 80

  it('gives each crosser to the zone defender he is running into, one each', () => {
    const a = { d4: zone(20, 88), d5: zone(34, 88) };
    const m = matchUnderneath(s, seen(s, [
      { id: 'dig', pos: { x: 12, y: 86 }, vel: { x: 7, y: 0 } },
      { id: 'drag', pos: { x: 40, y: 83 }, vel: { x: -7, y: 0 } },
    ]), a, cfg);
    expect(m.get('d4')).toBe('dig');
    expect(m.get('d5')).toBe('drag');
  });

  it('walls off the dig at his depth before the drag run under him', () => {
    const a = { d4: zone(27, 88) };
    const rs = [
      { id: 'dig', pos: { x: 18, y: 89 }, vel: { x: 6, y: 0 } },
      { id: 'drag', pos: { x: 27, y: 84.5 }, vel: { x: 0, y: 0 } },
    ];
    expect(matchUnderneath(s, seen(s, rs), a, cfg).get('d4')).toBe('dig');
    // Without the shallow penalty the nearer drag would pull him off the dig (the old way it got hit).
    const flat = fullConfig({ defense: { match: { shallowPenaltyYds: 0 } } });
    expect(matchUnderneath(s, seen(s, rs), a, flat).get('d4')).toBe('drag');
  });

  it('carries a crosser past his zone, but not past the carry, and leaves the deep route to the deep zones', () => {
    const a = { d4: zone(20, 88) };
    const one = (pos: Vec) => matchUnderneath(s, seen(s, [{ id: 'r', pos, vel: { x: 0, y: 0 } }]), a, cfg).get('d4');
    const z = cfg.defense.zone;
    const M = cfg.defense.match;
    expect(one({ x: 20 + z.radiusYds + M.carryYds - 1, y: 88 })).toBe('r');
    expect(one({ x: 20 + z.radiusYds + M.carryYds + 1, y: 88 })).toBeNull();
    expect(one({ x: 20, y: 88 + z.carryYds + 1 })).toBeNull();
  });
});

/** A live snap frozen at the given spots, the defense seeing it now (no history). */
function frozen(cfg: ResolvedConfig, assignments: Record<string, Assignment>, receivers: R[]): PlayState {
  let s = idle(feed(play(cfg), [{ type: 'snap' }], cfg), 2, cfg);
  const byId = new Map(receivers.map((r) => [r.id, r]));
  s = {
    ...s,
    observed: [],
    defense: { ...s.defense, assignments },
    disks: s.disks.map((d) => {
      const r = byId.get(d.id);
      if (r) return { ...d, pos: r.pos, vel: r.vel };
      // Each assigned zone defender standing on his landmark.
      const a = assignments[d.id];
      if (a?.type === 'zone') return { ...d, pos: a.landmark, vel: { x: 0, y: 0 } };
      // Everybody else off to one side, standing.
      return d.side === 'offense' && d.role !== 'QB' ? { ...d, pos: { x: 1, y: s.losY - 5 }, vel: { x: 0, y: 0 } } : d;
    }),
  };
  return s;
}

const pointOf = (c: SteerCommand | undefined): Vec => {
  if (!c || c.type !== 'seek') throw new Error(`not a seek: ${JSON.stringify(c)}`);
  return c.point;
};

describe('deep zones with pattern matching', () => {
  it('takes the vertical over the nearer man breaking off under him (match.deepVerticalS)', () => {
    const cfg = fullConfig({ defense: { coverage: 'zone' } });
    const rs = [
      { id: 'o1', pos: { x: 25, y: 94 }, vel: { x: -5, y: 1 } }, // breaking off across, nearer the landmark
      { id: 'o3', pos: { x: 33, y: 93 }, vel: { x: 0, y: 8 } }, // running vertical
    ];
    const p = pointOf(coverageDefense.commands(frozen(cfg, { d9: zone(27, 100, true) }, rs), cfg).commands['d9']);
    expect(p.x).toBeGreaterThan(29);
    const old = fullConfig({ defense: { coverage: 'zone', match: { enabled: false }, zone: { deepLane: false } } });
    const q = pointOf(coverageDefense.commands(frozen(old, { d9: zone(27, 100, true) }, rs), old).commands['d9']);
    expect(q.x).toBeLessThan(27);
  });
});

describe('deep lanes (zone.deepLane)', () => {
  it('a deep half bails over an outside vertical from the line, where the circle left him standing on his landmark', () => {
    const cfg = fullConfig({ defense: { coverage: 'zone' } });
    const go = [{ id: 'o2', pos: { x: 50, y: 83 }, vel: { x: 0, y: 10 } }]; // the outside receiver at full speed, 3 yards past the line
    const p = pointOf(coverageDefense.commands(frozen(cfg, { d9: zone(37, 95, true) }, go), cfg).commands['d9']);
    expect(p.y).toBeGreaterThan(95);
    const old = fullConfig({ defense: { coverage: 'zone', zone: { deepLane: false } } });
    expect(pointOf(coverageDefense.commands(frozen(old, { d9: zone(37, 95, true) }, go), old).commands['d9'])).toEqual({ x: 37, y: 95 });
  });

  it('splits two verticals in his lane across, over the deeper one; a slant is not a vertical', () => {
    const cfg = fullConfig({ defense: { coverage: 'zone' } });
    const two = [
      { id: 'o2', pos: { x: 50, y: 88 }, vel: { x: 0, y: 10 } },
      { id: 'o3', pos: { x: 31, y: 86 }, vel: { x: 0, y: 9 } },
    ];
    const p = pointOf(coverageDefense.commands(frozen(cfg, { d9: zone(37, 95, true) }, two), cfg).commands['d9']);
    expect(p.x).toBeGreaterThan(36);
    expect(p.x).toBeLessThan(45);
    expect(p.y).toBeGreaterThan(100);
    const slant = [{ id: 'o2', pos: { x: 45, y: 86 }, vel: { x: -7, y: 7 } }];
    expect(pointOf(coverageDefense.commands(frozen(cfg, { d9: zone(37, 95, true) }, slant), cfg).commands['d9']).y).toBe(95);
  });

  it('the widest deep zone owns the field to his sideline; an inside one only his reach', () => {
    const cfg = fullConfig({ defense: { coverage: 'zone' } });
    const s = frozen(cfg, {}, []);
    const lanes = deepLanes(s, { d9: zone(16, 95, true), d10: zone(37, 95, true) }, cfg);
    expect(lanes.get('d9')).toEqual({ lo: 0, hi: 16 + cfg.defense.zone.deepRadiusYds });
    expect(lanes.get('d10')).toEqual({ lo: 37 - cfg.defense.zone.deepRadiusYds, hi: cfg.sport.field.widthYds });
  });
});

describe('underneath match in play', () => {
  it('a hook defender runs with the dig through his area from inside, and sits on his landmark with nobody there', () => {
    const cfg = fullConfig({ defense: { coverage: 'zone' } });
    const dig = { id: 'o1', pos: { x: 22, y: 90 }, vel: { x: 6, y: 0 } };
    const s = frozen(cfg, { d4: zone(26, 88) }, [dig]);
    const c = coverageDefense.commands(s, cfg).commands['d4'];
    const p = pointOf(c);
    expect(p.y).toBeGreaterThanOrEqual(dig.pos.y);
    expect(c?.type === 'seek' && c.plant).toBe(true);
    const empty = frozen(cfg, { d4: zone(26, 88) }, []);
    expect(pointOf(coverageDefense.commands(empty, cfg).commands['d4'])).toEqual({ x: 26, y: 88 });
  });
});

describe('contain on a passer who leaves the pocket (defense.contain)', () => {
  const cfg = fullConfig();
  const s = play(cfg);
  const rushers = s.disks.filter((d) => d.role === 'DL').map((d) => d.id); // d0 (left edge) … d3 (right edge)
  const qb = s.disks.find((d) => d.role === 'QB')!;
  const at = (dx: number) => ({ ...qb, pos: { x: s.spotX + dx, y: qb.pos.y } });
  const c = cfg.defense.contain;

  it('the edge he rolls to gets off his block; the far edge chases; the interior and an in-pocket passer get nothing', () => {
    expect(containShedPerS(s, 'd3', rushers, at(8), cfg)).toBe(c.edgeShedPerS);
    expect(containShedPerS(s, 'd0', rushers, at(8), cfg)).toBe(c.chaseShedPerS);
    expect(containShedPerS(s, 'd0', rushers, at(-8), cfg)).toBe(c.edgeShedPerS);
    expect(containShedPerS(s, 'd1', rushers, at(8), cfg)).toBe(0);
    expect(containShedPerS(s, 'd2', rushers, at(8), cfg)).toBe(0);
    expect(containShedPerS(s, 'd3', rushers, at(c.pocketYds - 0.5), cfg)).toBe(0);
    expect(containShedPerS(s, 'd3', rushers, at(8), fullConfig({ defense: { contain: { enabled: false } } }))).toBe(0);
  });

  it('a free rusher takes an angle on a passer on the move (contain.leadPasser)', () => {
    let live = idle(feed(play(cfg), [{ type: 'snap' }], cfg), 3, cfg);
    live = {
      ...live,
      line: live.line ? { ...live.line, engagements: [] } : live.line,
      disks: live.disks.map((d) => (d.role === 'QB' ? { ...d, vel: { x: 6, y: 0 } } : d)),
    };
    const passer = live.disks.find((d) => d.role === 'QB')!;
    const lead = lineCommands(live, cfg);
    const flat = lineCommands(live, fullConfig({ defense: { contain: { leadPasser: false } } }));
    const ahead = (live.line?.rushers ?? []).map((id) => lead[id]).filter((c) => c?.type === 'seek' && c.point.x > passer.pos.x + 0.5);
    expect(ahead.length).toBeGreaterThan(0);
    const rushers = live.line?.rushers ?? [];
    expect(rushers.length).toBeGreaterThan(0);
    for (const id of rushers) {
      const c = flat[id];
      if (c?.type === 'seek') expect(c.point).toEqual(passer.pos);
    }
  });
});

describe('closing on the ball with a plant (windows)', () => {
  // Planting (sim.plant) he has to brake along his line first: the old rule had him stopped dead the moment he read it.
  it('the QB counts the brake of a defender drifting away when he has to plant; one running at the spot is unchanged', () => {
    const cfg = fullConfig();
    const s = play(cfg);
    const d = s.disks.find((x) => x.id === 'd4')!;
    const p = { x: d.pos.x, y: d.pos.y - 6 };
    const away = { ...d, vel: { x: 0, y: 7 } };
    const toward = { ...d, vel: { x: 0, y: -7 } };
    const noPlant = fullConfig({ defense: { plant: false } });
    expect(breakMargin(away, p, 1.2, cfg, s.losY)).toBeGreaterThan(breakMargin(away, p, 1.2, noPlant, s.losY));
    expect(breakMargin(toward, p, 1.2, cfg, s.losY)).toBe(breakMargin(toward, p, 1.2, noPlant, s.losY));
  });
});
