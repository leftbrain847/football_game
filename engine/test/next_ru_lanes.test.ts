/** Lanes that develop (`next.ru.lanes`, lane RU): the block turns its man by how he plays the run, and reading him beats running at the hole. */
import { describe, expect, it } from 'vitest';
import { distance, step, type DeepPartial, type GameConfig, type PlayState, type ResolvedConfig, type Stone } from '../src';
import { laneKindOf, readLane } from '../src/sim/run';
import { fightOf, laneBlock, laneDrive, laneRead, lanesOf, turnToward } from '../src/sim/next/ru_lanes';
import { SETUP, feed, fullConfig, play } from './helpers';

const ON: DeepPartial<GameConfig> = { next: { ru: { enabled: true } } };
const on = fullConfig(ON);
/** A person carrying. */
const mine = fullConfig({ ...ON, yac: { carrier: { control: 'player' } } });
const man = (s: PlayState, id: string): Stone => s.disks.find((d) => d.id === id)!;

function snapped(cfg: ResolvedConfig, runId: string, seed: number, dir: 1 | -1): PlayState {
  return feed(play(cfg, { ...SETUP, seed, yardsToGoal: 70 }), [{ type: 'setRun', runId, dir }, { type: 'snap' }], cfg);
}
const holeX = (s: PlayState, cfg: ResolvedConfig): number => {
  const call = s.call as { runId: string; dir: 1 | -1 };
  return s.spotX + cfg.run.plays.find((p) => p.id === call.runId)!.hole.x * call.dir;
};
/** The down lineman lined up nearest the hole. */
const atHole = (s: PlayState, cfg: ResolvedConfig): Stone => s.disks.filter((d) => d.role === 'DL').sort((a, b) => Math.abs(a.pos.x - holeX(s, cfg)) - Math.abs(b.pos.x - holeX(s, cfg)))[0]!;

describe('the block turns its man', () => {
  it('zone: a man who chases ends up toward the play side, a man who holds the other way, both ways', () => {
    for (const dir of [1, -1] as const) {
      const moved = { hold: 0, chase: 0 }, n = { hold: 0, chase: 0 };
      for (let seed = 1; seed <= 40; seed++) {
        let s = snapped(on, 'insideZone', seed, dir);
        const start = s;
        const fights: Record<string, 'hold' | 'chase'> = {};
        for (let k = 0; k < 22 && s.phase === 'live'; k++) {
          s = step(s, [], on);
          for (const e of s.line?.engagements ?? []) if (e.fight) fights[e.rusherId] = e.fight;
        }
        for (const id in fights) {
          moved[fights[id]!] += (man(s, id).pos.x - man(start, id).pos.x) * dir;
          n[fights[id]!]++;
        }
      }
      expect(n.chase).toBeGreaterThan(20);
      expect(n.hold).toBeGreaterThan(n.chase);
      expect(moved.chase / n.chase).toBeGreaterThan(0.4);
      expect(moved.hold / n.hold).toBeLessThan(-0.4);
    }
  });

  it('gap: the man outside the hole is kicked out and the man inside goes to the back side, unless they chase', () => {
    for (const dir of [1, -1] as const) {
      expect(laneDrive(1, 'hold', 'gap', dir, on).x * dir).toBeGreaterThan(0);
      expect(laneDrive(-1, 'hold', 'gap', dir, on).x * dir).toBeLessThan(0);
      expect(laneDrive(1, 'chase', 'gap', dir, on).x * dir).toBeLessThan(0);
      expect(laneDrive(-1, 'chase', 'gap', dir, on).x * dir).toBeGreaterThan(0);
    }
  });

  it('counter, on the field: the men short of the hole end up to the back side and the kicked man outside, when they hold', () => {
    let inside = 0, outside = 0, ni = 0, no = 0;
    for (const dir of [1, -1] as const) for (let seed = 1; seed <= 40; seed++) {
      let s = snapped(on, 'counter', seed, dir);
      const start = s, hole = holeX(s, on);
      for (let k = 0; k < 24 && s.phase === 'live'; k++) s = step(s, [], on);
      for (const e of s.line?.engagements ?? []) {
        if (e.fight !== 'hold' || s.timeMs - e.sinceMs < 500) continue;
        const from = man(start, e.rusherId).pos.x, by = (man(s, e.rusherId).pos.x - from) * dir;
        if ((from - hole) * dir < 0) (inside += by), ni++;
        else (outside += by), no++;
      }
    }
    expect(ni).toBeGreaterThan(20);
    expect(no).toBeGreaterThan(5);
    expect(inside / ni).toBeLessThan(-0.3);
    expect(outside / no).toBeGreaterThan(0.3);
  });

  it('a defender steps into a block too: no lineman or linebacker jumps', () => {
    const worst = (cfg: ResolvedConfig): number => {
      let w = 0;
      for (const id of ['insideZone', 'power', 'counter', 'draw']) for (let seed = 1; seed <= 12; seed++) {
        let s = snapped(cfg, id, seed, 1);
        for (let k = 0; k < 60 && s.phase === 'live'; k++) {
          const p = s;
          s = step(s, [], cfg);
          const fresh = new Set((s.line?.engagements ?? []).filter((e) => !p.line!.engagements.some((x) => x.rusherId === e.rusherId)).map((e) => e.rusherId));
          for (const id2 of fresh) w = Math.max(w, distance(man(s, id2).pos, man(p, id2).pos));
        }
      }
      return w;
    };
    const free = worst(fullConfig({ next: { ru: { enabled: true, combo: { joinYdsPerS: 1000 } } } }));
    console.log('W', worst(on), free);
    expect(worst(on)).toBeLessThan(free - 0.2);
  });

  it('a draw starts its blocks fresh at the handoff', () => {
    let s = snapped(on, 'draw', 1, 1);
    while (s.phase === 'live' && !s.yac) s = step(s, [], on);
    const turned = s.line!.engagements.filter((e) => e.fight);
    expect(turned.length).toBeGreaterThan(1);
    for (const e of turned) {
      expect(s.timeMs - e.sinceMs).toBeLessThanOrEqual(on.sim.tickMs);
      expect(e.holeSide).toBe(e.contact.x >= holeX(s, on) ? 1 : -1);
    }
  });

  it('turns a little each tick, through upfield, and stays a unit line', () => {
    const want = { x: 0.85, y: Math.sqrt(1 - 0.85 * 0.85) };
    let u = { x: -0.9, y: Math.sqrt(1 - 0.81) };
    for (let k = 0; k < 40; k++) {
      const next = turnToward(u, want, 0.125);
      // The turn's chord, before the line is brought back to length: never past the cap by more than that rounding.
      expect(distance(u, next)).toBeLessThanOrEqual(0.125 * 1.01);
      expect(Math.hypot(next.x, next.y)).toBeCloseTo(1, 9);
      expect(next.y).toBeGreaterThan(0);
      u = next;
    }
    expect(u.x).toBeCloseTo(want.x, 9);
  });

  it('a man winning his block is turned and moved less, and one winning it well not at all', () => {
    const s = snapped(on, 'insideZone', 1, 1);
    const e = { rusherId: 'd1', blockerIds: ['o7'], contact: { x: 20, y: 30 }, sinceMs: s.timeMs, drive: { x: 0, y: 1 }, fight: 'chase' as const, holeSide: -1 as const };
    const def = on.run.plays.find((p) => p.id === 'insideZone')!;
    const at = (diff: number) => laneBlock(s, e, def, 1, diff, 0.6, false, 0.05, on);
    expect(at(-0.5)!.speed).toBeGreaterThan(at(0)!.speed);
    expect(at(0)!.speed).toBeGreaterThan(at(0.5)!.speed);
    expect(at(2)).toBeNull();
  });

  it('he is moved while the block is fresh, then only pushed; a double team waits for its second man', () => {
    const s = snapped(on, 'insideZone', 1, 1);
    const def = on.run.plays.find((p) => p.id === 'insideZone')!;
    const e = { rusherId: 'd1', blockerIds: ['o7'], contact: { x: 20, y: 30 }, sinceMs: s.timeMs, drive: { x: 0, y: 1 }, fight: 'chase' as const, holeSide: -1 as const };
    const late = { ...s, timeMs: s.timeMs + on.next.ru.lanes.freshS * 1000 };
    expect(laneBlock(s, e, def, 1, 0, 0.6, false, 0.05, on)!.speed).toBeCloseTo(0.6 + on.next.ru.lanes.moveYdsPerS, 9);
    expect(laneBlock(late, e, def, 1, 0, 0.6, false, 0.05, on)!.speed).toBeCloseTo(0.6, 9);
    expect(laneBlock(s, e, def, 1, 0, 0.6, true, 0.05, on)).toEqual({ drive: e.drive, speed: 0.6 });
  });

  it('linemen chase at the odds of the scheme', () => {
    const d: Stone = { ...man(play(on), 'd1'), ratings: {} };
    const share = (scheme: 'zone' | 'gap'): number => {
      let n = 0;
      for (let rng = 1; rng <= 2000; rng++) if (fightOf(d, rng * 7919, scheme, on) === 'chase') n++;
      return n / 2000;
    };
    expect(share('zone')).toBeCloseTo(on.next.ru.lanes.chaseZone, 1);
    expect(share('gap')).toBeCloseTo(on.next.ru.lanes.chaseGap, 1);
    expect(share('zone')).toBeGreaterThan(share('gap') + 0.03);
  });

  it('a linebacker gets off his block sooner than a lineman (`climb.shedFactor`)', () => {
    const held = (shedFactor: number): number => {
      const cfg = fullConfig({ next: { ru: { enabled: true, climb: { shedFactor } } } });
      let n = 0;
      for (let seed = 1; seed <= 30; seed++) {
        let s = snapped(cfg, 'draw', seed, 1);
        for (let k = 0; k < 80 && s.phase === 'live'; k++) {
          s = step(s, [], cfg);
          n += (s.line?.engagements ?? []).filter((e) => man(s, e.rusherId).role === 'LB').length;
        }
      }
      return n;
    };
    expect(held(6)).toBeLessThan(held(1) * 0.85);
  });

  it('a less aware defender over-runs it more often', () => {
    const s = play(on), d = atHole(snapped(on, 'insideZone', 1, 1), on);
    const chases = (awareness: number): number => {
      let n = 0;
      for (let rng = 1; rng <= 400; rng++) if (fightOf({ ...man(s, d.id), ratings: { awareness } }, rng * 7919, 'zone', on) === 'chase') n++;
      return n / 400;
    };
    expect(chases(10)).toBeGreaterThan(chases(95) + 0.15);
  });
});

describe('hold or chase', () => {
  it('is drawn once a snap and kept through a shed and a new block; a draw gets it at the handoff', () => {
    let seen = 0;
    for (const id of ['insideZone', 'draw']) for (let seed = 1; seed <= 25; seed++) {
      let s = snapped(on, id, seed, 1);
      const first: Record<string, string> = {};
      for (let k = 0; k < 80 && s.phase === 'live'; k++) {
        s = step(s, [], on);
        for (const e of s.line?.engagements ?? []) if (e.fight) {
          first[e.rusherId] ??= e.fight;
          expect(e.fight).toBe(first[e.rusherId]);
          if (id === 'draw') seen++;
        }
      }
    }
    expect(seen).toBeGreaterThan(200);
  });

  it('a person\'s own lineman gets none', () => {
    let s = play(on, { ...SETUP, seed: 2, yardsToGoal: 70 });
    s = { ...s, human: { id: 'd1', steer: { x: 0, y: 0 }, jump: null } as unknown as PlayState['human'] };
    s = feed(s, [{ type: 'setRun', runId: 'insideZone', dir: 1 }, { type: 'snap' }], on);
    expect(s.line!.ru!.fights).not.toHaveProperty('d1');
    expect(Object.keys(s.line!.ru!.fights).length).toBeGreaterThan(1);
  });
});

describe('the read', () => {
  it('open grass is better, a free man waiting past the lane worse; the scheme adds lanes to the play\'s own', () => {
    const s = snapped(on, 'insideZone', 1, 1);
    const me: Stone = { ...man(s, 'o5'), pos: { x: 20, y: s.losY - 3 } };
    const wall: Stone = { ...man(s, 'd1'), pos: { x: 20.5, y: s.losY }, vel: { x: 0, y: 0 } }, lb: Stone = { ...man(s, 'd4'), pos: { x: 16, y: s.losY + 3.5 }, vel: { x: 0, y: 0 } };
    const at = (disks: Stone[], x: number) => laneRead({ ...s, disks: [me, ...disks] }, me, x, () => false, on);
    expect(at([wall], 18)).toBeGreaterThan(at([wall], 20));
    expect(at([lb], 18)).toBeLessThan(at([], 18));
    expect(lanesOf({ reads: [0, 1.6], scheme: 'gap' }, on)).toEqual([0, 1.6, -3, 3]);
  });

  it('distance to the lane and free men past it both count, and a man in a block does not count as waiting', () => {
    const s = snapped(on, 'insideZone', 1, 1);
    const me: Stone = { ...man(s, 'o5'), pos: { x: 20, y: s.losY - 3 } };
    const lb: Stone = { ...man(s, 'd4'), pos: { x: 23, y: s.losY + 4 }, vel: { x: 0, y: 0 } };
    const at = (disks: Stone[], x: number, held: boolean) => laneRead({ ...s, disks: [me, ...disks] }, me, x, () => held, on);
    const R = on.next.ru.lanes.read;
    expect(at([], 20, false) - at([], 23, false)).toBeCloseTo(3 * R.perAcross, 9);
    expect(at([lb], 23, true) - at([lb], 23, false)).toBeCloseTo(R.perWaiting, 9);
  });

  it('the engine\'s back takes the open lane, aims at the middle of its grass, and the kind saved is the lane he picked', () => {
    const def = on.run.plays.find((p) => p.id === 'power')!;
    const base = snapped(on, 'power', 1, 1);
    const back: Stone = { ...man(base, 'o5'), pos: { x: base.spotX + 1.5, y: base.losY - 3 }, vel: { x: 0, y: 6 } };
    const bodies = (...xs: number[]): Stone[] => xs.map((x, i) => ({ ...man(base, `d${i}`), pos: { x: base.spotX + x, y: base.losY }, vel: { x: 0, y: 0 } }));
    const read = (...xs: number[]) => readLane({ ...base, disks: [back, ...bodies(...xs)], ball: { status: 'held', carrierId: back.id } } as PlayState, def, 1, on, back.id);
    // Grass from 2.4 to 5: the hole (2.4) is at its edge, the middle a little further out.
    const hole = read(0.4, 1, 6);
    expect(hole.x - base.spotX).toBeGreaterThan(def.hole.x);
    // The hole and the bounce are walled off: he cuts back.
    const cut = read(1.6, 2.6, 3.8, 5);
    expect(cut.x - base.spotX).toBeLessThan(0.5);
    expect(cut.read).toBeLessThan(0);
  });

  it('he sees men who are blocked too: a wall of blocks at the hole sends him elsewhere', () => {
    const def = on.run.plays.find((p) => p.id === 'insideZone')!;
    const base = snapped(on, 'insideZone', 1, 1);
    const back: Stone = { ...man(base, 'o5'), pos: { x: base.spotX + 1, y: base.losY - 3 }, vel: { x: 0, y: 6 } };
    const wall = [0.9, 1.7, 2.5].map((x, i): Stone => ({ ...man(base, `d${i}`), pos: { x: base.spotX + x, y: base.losY }, vel: { x: 0, y: 0 } }));
    const engagements = wall.map((d) => ({ rusherId: d.id, blockerIds: [], contact: d.pos, sinceMs: base.timeMs, drive: { x: 0, y: 1 } }));
    const lane = readLane({ ...base, disks: [back, ...wall], line: { ...base.line!, engagements } }, def, 1, on, back.id);
    expect(lane.read).not.toBe(0);
  });

  it('on real plays the lane kind saved for the back is the one he ran', () => {
    let n = 0, nudged = 0;
    for (const id of ['power', 'counter', 'insideZone']) for (let seed = 1; seed <= 20; seed++) {
      let s = snapped(on, id, seed, 1);
      for (let k = 0; k < 60 && s.phase === 'live'; k++) {
        s = step(s, [], on);
        const lane = s.yac?.lane;
        if (!lane) continue;
        const saved = s.decisions!.filter((d) => d[1] === 'runLane').at(-1)!;
        expect(saved[2]).toBe(laneKindOf(lane.read!));
        const hole = holeX(s, on);
        expect(Math.abs(lane.x - (hole + lane.read!))).toBeLessThanOrEqual(on.next.ru.lanes.read.nudgeYds + 1e-9);
        n++;
        if (Math.abs(lane.x - (hole + lane.read!)) > 0.1) nudged++;
      }
    }
    expect(n).toBeGreaterThan(500);
    expect(nudged).toBeGreaterThan(50);
  });

  it('a person who reads the man at the hole (cut back when he chases) gains more than one who always hits the hole', { timeout: 60_000 }, () => {
    const yards = { hole: 0, read: 0 };
    let n = 0;
    for (const runId of ['insideZone', 'outsideZone', 'power', 'counter']) for (let seed = 1; seed <= 60; seed++) for (const how of ['hole', 'read'] as const) {
      const dir = seed % 2 ? 1 : -1;
      let s = snapped(mine, runId, seed, dir);
      const key = atHole(s, mine).id, hole = holeX(s, mine), from = man(s, key).pos.x;
      let x = hole;
      for (let k = 0; k < 400 && s.phase === 'live'; k++) {
        const me = s.yac && man(s, s.yac.carrierId);
        if (!me) { s = step(s, [], mine); continue; }
        // What he can see: that man already moving across toward the play side.
        if (how === 'read' && me.pos.y < s.losY - 1.5) x = (man(s, key).pos.x - from) * dir > 0.15 ? hole - 3 * dir : hole;
        const up = Math.max(1.5, s.losY + 1.5 - me.pos.y), dx = me.pos.y < s.losY + 2 ? x - me.pos.x : 0, len = Math.hypot(dx, up);
        s = step(s, [{ type: 'steer', x: dx / len, y: up / len }], mine);
      }
      yards[how] += Math.min(20, s.result?.yards ?? 0);
      if (how === 'read') n++;
    }
    expect(yards.read / n).toBeGreaterThan(yards.hole / n + 0.5);
  });
});
