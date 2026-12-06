import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, goalLineY, heuristicAfterCatch, speedScale, startYac, step, yacTick, type PlayState } from '../src';
import { bodyRadius } from '../src/sim/collide';
import { disk, feed, gameConfig, idle, play } from './helpers';

/** A live play with o1 already carrying the ball from a catch at its current spot. */
function caught(overrides: Parameters<typeof gameConfig>[0] = {}) {
  const c = gameConfig({ qb: { policy: 'player' }, ...overrides });
  let s = idle(feed(play(c), [{ type: 'setRoute', diskId: 'o1', routeId: 'go' }, { type: 'setRoute', diskId: 'o2', routeId: 'slant' }, { type: 'snap' }], c), 20, c);
  s = startYac(s, 'o1', 'o1', 0.9, disk(s, 'o1').pos.y, c);
  return { c, s };
}

const finish = (s: PlayState, c: ReturnType<typeof gameConfig>) => {
  while (s.phase === 'live') s = step(s, [], c);
  return s;
};

describe('after the catch', () => {
  it('the catch keeps the play live with the receiver carrying the ball', () => {
    const { s } = caught();
    expect(s.phase).toBe('live');
    expect(s.ball).toEqual({ status: 'held', carrierId: 'o1' });
    expect(s.events.at(-1)).toMatchObject({ type: 'catch', receiverId: 'o1' });
  });

  it('the carrier runs upfield and the play ends with yards after the catch counted', () => {
    const { c, s } = caught({ formation: { defenseCount: 2 } });
    const end = finish(s, c);
    expect(end.result?.kind).toBe('receiverWins');
    expect(['tackle', 'outOfBounds', 'touchdown', 'whistle']).toContain(end.result?.reason);
    expect(end.result!.yards).toBeCloseTo(end.result!.yacYards + s.yac!.catchYards);
    expect(end.result!.yacYards).toBeGreaterThan(0);
  });

  it('a free defender in reach tackles (always, at chance 1)', () => {
    const { c, s } = caught({ yac: { tackle: { chancePerTick: 1 } } });
    const carrier = disk(s, 'o1');
    const nextTo = { ...s, disks: s.disks.map((d) => (d.side === 'defense' ? { ...d, pos: { x: carrier.pos.x + 0.5, y: carrier.pos.y }, block: null } : d)) };
    expect(yacTick(nextTo, c).result).toMatchObject({ reason: 'tackle', winnerId: 'o1' });
  });

  it('at chance 0 every tackle is broken and the defender stumbles', () => {
    const { c, s } = caught({ yac: { tackle: { chancePerTick: 0 } } });
    const carrier = disk(s, 'o1');
    const d0 = s.disks.find((d) => d.side === 'defense')!;
    const nextTo = { ...s, disks: s.disks.map((d) => (d.id === d0.id ? { ...d, pos: { x: carrier.pos.x + 0.5, y: carrier.pos.y } } : d)) };
    const after = yacTick(nextTo, c);
    expect(after.phase).toBe('live');
    expect(after.events.some((e) => e.type === 'brokenTackle' && e.defenderId === d0.id)).toBe(true);
    expect(speedScale(disk(after, d0.id), after.timeMs, c)).toBe(c.yac.tackle.stunSlow);
  });

  it('a blocker in reach locks up a defender, slowing both until it runs out', () => {
    const { c, s } = caught({ yac: { tackle: { chancePerTick: 0 } } });
    const o2 = disk(s, 'o2');
    const d0 = s.disks.find((d) => d.side === 'defense')!;
    const close = { ...s, disks: s.disks.map((d) => (d.id === d0.id ? { ...d, pos: { x: o2.pos.x + 1, y: o2.pos.y } } : d)) };
    const after = yacTick(close, c);
    expect(disk(after, d0.id).block?.withId).toBe('o2');
    expect(disk(after, 'o2').block?.withId).toBe(d0.id);
    expect(speedScale(disk(after, d0.id), after.timeMs, c)).toBe(c.yac.block.defenderSlow);
    const later = yacTick({ ...after, timeMs: after.timeMs + c.yac.block.durationMs }, c);
    expect(disk(later, d0.id).block).toBeNull();
    expect(disk(later, d0.id).shedUntilMs).toBe(after.timeMs + c.yac.block.durationMs + c.yac.block.cooldownMs);
  });

  it('crossing the goal line is a touchdown; the sideline ends it (or is a wall, when set); the whistle ends it', () => {
    const { c, s } = caught({ formation: { defenseCount: 1 } });
    const at = (x: number, y: number) => ({ ...s, disks: s.disks.map((d) => (d.id === 'o1' ? { ...d, pos: { x, y } } : d)) });
    expect(yacTick(at(20, goalLineY(c.sport) + 1), c).result?.reason).toBe('touchdown');
    // The sideline reads his body (WR 0.31 yd), so 0.5 yd in is still in and 0.2 is out.
    expect(yacTick(at(0.5, s.losY + 5), c).phase).toBe('live');
    expect(yacTick(at(0.2, s.losY + 5), c).result?.reason).toBe('outOfBounds');
    const walls = gameConfig({ qb: { policy: 'player' }, formation: { defenseCount: 1 }, yac: { sidelineEndsPlay: false } });
    expect(yacTick(at(0.2, s.losY + 5), walls).phase).toBe('live');
    const far = s.disks.map((d) => (d.side === 'defense' ? { ...d, pos: { x: 1, y: 1 } } : d));
    expect(yacTick({ ...s, disks: far, timeMs: s.yac!.catchMs + c.yac.maxMs }, c).result?.reason).toBe('whistle');
  });

  it('is deterministic', () => {
    const a = caught();
    const b = caught();
    expect(finish(a.s, a.c)).toEqual(finish(b.s, b.c));
  });

  it('can be switched off: the catch ends the play where it was caught', () => {
    const c = gameConfig({ qb: { policy: 'player' }, yac: { enabled: false }, formation: { defenseCount: 1 } });
    let s = idle(feed(play(c), [{ type: 'setRoute', diskId: 'o1', routeId: 'hitch' }, { type: 'snap' }], c), 25, c);
    s = finish(step(s, [{ type: 'throw', receiverId: 'o1' }], c), c);
    if (s.result?.kind === 'receiverWins') expect(s.result).toMatchObject({ reason: 'arrival', yacYards: 0 });
  });
});

describe('steering the carrier', () => {
  it('two arrows held run him on the diagonal, and a steered carrier turns quickly', () => {
    const c = gameConfig({ qb: { policy: 'player' }, yac: { carrier: { control: 'player' }, tackle: { chancePerTick: 0 }, maxMs: 99999 }, formation: { defenseCount: 1 } });
    let s = idle(feed(play(c), [{ type: 'setRoute', diskId: 'o1', routeId: 'go' }, { type: 'snap' }], c), 30, c);
    s = startYac(s, 'o1', 'o1', 0.9, disk(s, 'o1').pos.y, c);
    // Running across the field to the right; the person asks for up-and-left.
    s = { ...s, disks: s.disks.map((d) => (d.id === 'o1' ? { ...d, vel: { x: 8, y: 0 } } : d)) };
    s = step(s, [{ type: 'steer', x: -1, y: 1 }], c);
    for (let i = 0; i < 6; i++) s = step(s, [], c);
    const v = disk(s, 'o1').vel;
    expect((Math.atan2(v.y, v.x) * 180) / Math.PI).toBeCloseTo(135, 0);
  });
});

describe('sideline walls (when the sideline doesn’t end the play)', () => {
  it('a carrier driven into the sideline bounces off it and plays on', () => {
    const c = gameConfig({ qb: { policy: 'player' }, yac: { carrier: { control: 'player' }, tackle: { chancePerTick: 0 }, maxMs: 99999, sidelineEndsPlay: false }, formation: { defenseCount: 1 } });
    let s = idle(feed(play(c), [{ type: 'setRoute', diskId: 'o1', routeId: 'go' }, { type: 'snap' }], c), 20, c);
    s = startYac(s, 'o1', 'o1', 0.9, disk(s, 'o1').pos.y, c);
    s = { ...s, disks: s.disks.map((d) => (d.id === 'o1' ? { ...d, pos: { x: 2, y: d.pos.y }, vel: { x: -9, y: 0 } } : d)) };
    s = step(s, [{ type: 'steer', x: -1, y: 0 }], c);
    let bounced = false;
    for (let i = 0; i < 10 && s.phase === 'live'; i++) {
      s = step(s, [], c);
      if (disk(s, 'o1').vel.x > 0) bounced = true;
      expect(disk(s, 'o1').pos.x).toBeGreaterThanOrEqual(bodyRadius(disk(s, 'o1'), c) - 1e-9);
    }
    expect(s.phase).toBe('live');
    expect(bounced).toBe(true);
  });
});

describe('speed and blocking', () => {
  it('receivers are faster and quicker to turn than defensive backs, but a man with the ball can be run down', () => {
    const roles = DEFAULT_GAME_CONFIG.disks.roles;
    expect(roles.WR.maxSpeed).toBeGreaterThan(roles.CB.maxSpeed);
    expect(roles.WR.turnRate).toBeGreaterThan(roles.CB.turnRate);
    expect(roles.WR.accel).toBeGreaterThan(roles.CB.accel);
    // Carrying the ball costs him speed: a neutral corner or safety gains on a neutral receiver after the catch.
    const carrier = roles.WR.maxSpeed * DEFAULT_GAME_CONFIG.yac.carrier.speedFactor;
    expect(roles.CB.maxSpeed * DEFAULT_GAME_CONFIG.defense.speedMultiplier).toBeGreaterThan(carrier);
    expect(roles.S.maxSpeed * DEFAULT_GAME_CONFIG.defense.speedMultiplier).toBeGreaterThan(carrier);
  });

  it('a blocker goes for the defender ahead of the carrier over a closer one behind him', () => {
    const c = gameConfig({ qb: { policy: 'player' }, formation: { defenseCount: 2 } });
    let s = idle(feed(play(c), [{ type: 'setRoute', diskId: 'o1', routeId: 'go' }, { type: 'setRoute', diskId: 'o2', routeId: 'go' }, { type: 'snap' }], c), 20, c);
    s = startYac(s, 'o1', 'o1', 0.9, disk(s, 'o1').pos.y, c);
    const carrier = disk(s, 'o1');
    const [behind, ahead] = s.disks.filter((d) => d.side === 'defense');
    s = {
      ...s,
      disks: s.disks.map((d) =>
        d.id === 'o2' ? { ...d, pos: { x: carrier.pos.x + 4, y: carrier.pos.y } }
        : d.id === behind!.id ? { ...d, pos: { x: carrier.pos.x + 4, y: carrier.pos.y - 3 } }
        : d.id === ahead!.id ? { ...d, pos: { x: carrier.pos.x + 2, y: carrier.pos.y + 6 } }
        : d,
      ),
    };
    const cmd = heuristicAfterCatch.commands(s, c)['o2'];
    if (cmd?.type !== 'seek') throw new Error('no block command');
    expect(cmd.point.y).toBeGreaterThan(carrier.pos.y);
  });
});

describe('laterals', () => {
  /** o1 carries; o2 is placed `dy` yards up/downfield of him and 4 yds across; defenders far away. */
  function setup(dy: number) {
    const c = gameConfig({ qb: { policy: 'player' }, yac: { tackle: { chancePerTick: 0 }, maxMs: 99999 }, formation: { defenseCount: 1 } });
    let s = idle(feed(play(c), [{ type: 'setRoute', diskId: 'o1', routeId: 'go' }, { type: 'setRoute', diskId: 'o2', routeId: 'go' }, { type: 'snap' }], c), 20, c);
    s = startYac(s, 'o1', 'o1', 0.9, disk(s, 'o1').pos.y, c);
    const o1 = disk(s, 'o1');
    s = {
      ...s,
      disks: s.disks.map((d) =>
        d.id === 'o2' ? { ...d, pos: { x: o1.pos.x + 4, y: o1.pos.y + dy }, vel: { x: 0, y: 0 } }
        : d.side === 'defense' ? { ...d, pos: { x: 1, y: o1.pos.y + 40 } }
        : d,
      ),
    };
    return { c, s, o1 };
  }

  it('a toss sideways or back: in the air nobody carries; caught, the teammate carries on the same carry', () => {
    const { c, s, o1 } = setup(-2);
    let t = step(s, [{ type: 'lateral', receiverId: 'o2' }], c);
    expect(t.events.some((e) => e.type === 'lateral' && e.fromId === 'o1' && e.toId === 'o2')).toBe(true);
    if (t.ball.status !== 'inFlight') throw new Error('not tossed');
    expect(t.ball.to.y).toBeLessThanOrEqual(o1.pos.y + 1e-9);
    expect(t.yac).toBeNull();
    while (t.ball.status === 'inFlight') t = step(t, [], c);
    expect(t.yac?.carrierId).toBe('o2');
    expect(t.yac?.catchMs).toBe(s.yac?.catchMs);
    expect(t.yac?.catchYards).toBe(s.yac?.catchYards);
  });

  it('never forward: a teammate ahead of the carrier can’t take one', () => {
    const { c, s } = setup(3);
    const t = step(s, [{ type: 'lateral', receiverId: 'o2' }], c);
    expect(t.ball.status).toBe('held');
    expect(t.events.some((e) => e.type === 'lateral')).toBe(false);
  });

  it('only the target goes for a lateral; everyone else blocks for him', () => {
    const { c, s } = setup(-2);
    const t = step(s, [{ type: 'lateral', receiverId: 'o2' }], c);
    if (t.ball.status !== 'inFlight') throw new Error('not tossed');
    const cmds = heuristicAfterCatch.commands(t, c);
    expect(cmds['o2']).toMatchObject({ type: 'seek', point: t.ball.to });
    for (const id of ['o1', 'o3']) {
      const cmd = cmds[id];
      if (cmd?.type !== 'seek') throw new Error(`${id} has no blocking job`);
      expect(cmd.point).not.toEqual(t.ball.to);
    }
  });

  it('nobody but the target can catch a lateral', () => {
    const { c, s } = setup(-2);
    let t = step(s, [{ type: 'lateral', receiverId: 'o2' }], c);
    if (t.ball.status !== 'inFlight') throw new Error('not tossed');
    const spot = t.ball.to;
    // The target is nowhere near; another receiver stands right on the spot.
    t = { ...t, disks: t.disks.map((d) => (d.id === 'o2' ? { ...d, pos: { x: d.pos.x + 12, y: d.pos.y } } : d.id === 'o3' ? { ...d, pos: { ...spot }, vel: { x: 0, y: 0 } } : d)) };
    disk(t, 'o3');
    while (t.phase === 'live' && t.ball.status === 'inFlight') t = step(t, [], c);
    expect(t.result).toMatchObject({ reason: 'lateralDropped' });
  });

  it('blockers with nobody to block run ahead of the carrier', () => {
    const { c, s } = setup(-2);
    const o1 = disk(s, 'o1');
    const none = { ...s, disks: s.disks.filter((d) => d.side !== 'defense') };
    const cmd = heuristicAfterCatch.commands(none, c)['o2'];
    if (cmd?.type !== 'seek') throw new Error('no escort');
    expect(cmd.point.y).toBeGreaterThan(o1.pos.y);
  });

  it('a cross-field lateral to a teammate on the run is caught', () => {
    const { c, s, o1 } = setup(-2);
    const across = { ...s, disks: s.disks.map((d) => (d.id === 'o2' ? { ...d, pos: { x: o1.pos.x > 26 ? o1.pos.x - 30 : o1.pos.x + 20, y: o1.pos.y - 1 }, vel: { x: 0, y: 8 } } : d)) };
    let t = step(across, [{ type: 'lateral', receiverId: 'o2' }], c);
    expect(t.ball.status).toBe('inFlight');
    while (t.phase === 'live' && t.ball.status === 'inFlight') t = step(t, [], c);
    expect(t.yac?.carrierId).toBe('o2');
  });

  it('a toss nobody reaches is dead where it lands', () => {
    const { c, s } = setup(-2);
    let t = step(s, [{ type: 'lateral', receiverId: 'o2' }], c);
    if (t.ball.status !== 'inFlight') throw new Error('not tossed');
    t = { ...t, disks: t.disks.map((d) => (d.id === 'o2' ? { ...d, pos: { x: d.pos.x + 10, y: d.pos.y } } : d)) };
    while (t.phase === 'live') t = step(t, [], c);
    expect(t.result).toMatchObject({ kind: 'receiverWins', reason: 'lateralDropped' });
  });
});
