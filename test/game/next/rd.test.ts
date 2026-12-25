import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { DEFAULT_GAME_CONFIG, createPlay, deepMerge, defenseLayer, resolveConfig, runPlay, step, type DeepPartial, type GameConfig, type PlayState, type Vec } from '../../../engine/src';
import { toWorld } from '../../../src/game';
import { DEFAULT_READ_LOOK, DEFAULT_READ_RULES as R, NEXT_RD, NO_READS, readPlay, readsOn, readsShown, type Reads, type ReadsShown } from '../../../src/game/next/rd';
import { alongOf, ReadMarks, type ReadPlaces } from '../../../src/client/game/next/rd_draw';

const cfgOf = (over: DeepPartial<GameConfig> = {}) => resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, { qb: { policy: 'player' }, yac: { carrier: { control: 'player' } } }, over), defenseLayer({ packageId: 'nickel', coverage: 'zone', blitzers: 1 }));
const cfg = cfgOf();
const runs = DEFAULT_GAME_CONFIG.plays.entries.filter((p) => p.type === 'run').map((p) => p.id);
const snapOf = (seed: number, playId: string, c = cfg) => step(createPlay(c, { seed, down: 1, distance: 10, yardsToGoal: 60 }), [{ type: 'callPlay', playId }, { type: 'snap' }], c);

/** A live carry at midfield width with only these defenders (each: where he is and how he runs); everyone else is gone. */
function carry(defenders: { x: number; y: number; vx?: number; vy?: number; held?: boolean }[], vel: Vec = { x: 0, y: 7 }): PlayState {
  let s = snapOf(3, runs[0]!);
  while (s.phase === 'live' && !s.yac) s = step(s, [], cfg);
  const me = { ...s.disks.find((d) => d.id === s.yac!.carrierId)!, pos: { x: 26, y: 50 }, vel };
  const men = s.disks.filter((d) => d.side === 'defense').slice(0, defenders.length).map((d, i) => {
    const w = defenders[i]!;
    return { ...d, pos: { x: 26 + w.x, y: 50 + w.y }, vel: { x: w.vx ?? 0, y: w.vy ?? 0 }, block: w.held ? { withId: 'o6', untilMs: s.timeMs + 9000 } : null, stunUntilMs: null };
  });
  return { ...s, line: null, disks: [me, ...men] };
}
const settle = (s: PlayState, n = 12): Reads => { let r: Reads = NO_READS; for (let i = 0; i < n; i++) r = readPlay(r, s, cfg, []); return r; };

describe('reading the play (RD): off, and never in the way', () => {
  it('a snap plays the same with its layer on: it only draws', () => {
    for (let seed = 1; seed <= 24; seed++) {
      const go = (over: DeepPartial<GameConfig>) => runPlay({ config: cfgOf({ qb: { policy: 'heuristic' }, yac: { carrier: { control: 'auto' } }, ...over }), setup: { seed, down: 1, distance: 10, yardsToGoal: 60 }, inputs: [{ tick: 0, input: { type: 'callPlay', playId: seed % 2 ? 'curlFlat' : runs[seed % runs.length]! } }, { tick: 1, input: { type: 'snap' } }], log: false }).state;
      expect(go(NEXT_RD.layer as DeepPartial<GameConfig>)).toEqual(go({}));
    }
  });
  it('reads only your own ball while it is on: not theirs, not a watched snap, not a lesson', () => {
    const m = { on: true, yours: true, watching: false, lesson: false };
    expect(readsOn(m)).toBe(true);
    for (const no of [{ on: false }, { yours: false }, { watching: true }, { lesson: true }]) expect(readsOn({ ...m, ...no })).toBe(false);
  });
  it('draws nothing at Hall of Fame, before the snap, or with the ball in the air', () => {
    const r = settle(carry([{ x: 1, y: 6, vy: -7 }]));
    expect(readsShown(r, 'o1', 1)).not.toBeNull();
    expect(readsShown(r, 'o1', 0)).toBeNull();
    expect(readsShown(r, 'o1', 0.25)!.opacity).toBe(0.25);
    const s = carry([]);
    expect(readPlay(r, { ...s, phase: 'presnap' }, cfg, [])).toBe(NO_READS);
    expect(readPlay(r, { ...s, ball: { ...s.ball, status: 'inFlight' } as PlayState['ball'] }, cfg, [])).toBe(NO_READS);
  });
  it('reads the same play the same way twice', () => {
    const go = () => { let s = snapOf(9, runs[1]!), r = NO_READS; const out: Reads[] = []; while (s.phase === 'live' && s.timeMs < 5000) { r = readPlay(r, s, cfg, []); out.push(r); s = step(s, [], cfg); } return out; };
    expect(go()).toEqual(go());
  });
});

describe('the lane', () => {
  it('points away from the side the defense fills', () => {
    const wall = (side: number) => [0, 2, 4, 6].map((x) => ({ x: x * side, y: 5 }));
    expect(settle(carry(wall(1))).lane!.heading.x).toBeLessThan(-0.3);
    expect(settle(carry(wall(-1))).lane!.heading.x).toBeGreaterThan(0.3);
  });
  it('runs past a man who is blocked, not one who is free', () => {
    const at = { x: 2.2, y: 4 };
    expect(settle(carry([{ ...at, held: true }])).lane!.heading.x).toBeCloseTo(0, 5);
    expect(settle(carry([at])).lane!.heading.x).toBeLessThan(-0.2);
  });
  it('gets all the way to a new lane, without stopping at one on the way', () => {
    // Shut close on the right, half shut in the middle, open at 45 degrees left; the mark starts out pointing right.
    const men = [{ x: 1.3, y: 2.4 }, { x: 2.3, y: 1.8 }, { x: 2.8, y: 0.8 }, { x: 0, y: 5.2 }, { x: -1.5, y: 5.6 }, { x: -3.1, y: 5.4 }].map((m) => ({ ...m, held: true }));
    const s = carry(men), right = { x: Math.SQRT1_2, y: Math.SQRT1_2 };
    let r: Reads = { ...NO_READS, pick: right, lane: { heading: right, yds: 9, show: 1 } };
    for (let i = 0; i < 40; i++) r = readPlay(r, s, cfg, []);
    expect(r.lane!.heading.x).toBeCloseTo(-Math.SQRT1_2, 2);
    expect(r.lane!.yds).toBeGreaterThan(8);
  });
  it('goes quiet once he is running it, and goes away when there is none', () => {
    expect(settle(carry([])).lane!.show).toBeCloseTo(R.lane.onItShow);
    expect(settle(carry([], { x: 7, y: 0 })).lane!.show).toBe(1);
    const shut = carry([-4, -2, 0, 2, 4].map((x) => ({ x, y: 2.2 })));
    let r = settle(carry([], { x: 7, y: 0 }));
    for (let i = 0; i < 6; i++) r = readPlay(r, shut, cfg, []);
    expect(r.lane).toBeNull();
  });
  it('is good advice: a runner who follows it gains well over one who runs straight', () => {
    // Measured gain about 3 yd; over this many paired snaps its standard error is about 1.
    const SNAPS = 640;
    const yards = (follow: boolean) => {
      let sum = 0;
      for (let seed = 1; seed <= SNAPS; seed++) {
        let s = snapOf(40000 + seed, runs[seed % runs.length]!), r = NO_READS, y = s.losY;
        while (s.phase === 'live' && s.timeMs < 12000) {
          const h = follow ? (r = readPlay(r, s, cfg, [])).lane?.heading ?? { x: 0, y: 1 } : { x: 0, y: 1 };
          if (s.yac) y = s.disks.find((d) => d.id === s.yac!.carrierId)!.pos.y;
          s = step(s, s.yac ? [{ type: 'steer', x: h.x, y: h.y }] : [], cfg);
        }
        sum += y - s.losY;
      }
      return sum / SNAPS;
    };
    expect(yards(true)).toBeGreaterThan(yards(false) + 0.5);
  }, 60000);
});

describe('the man about to hit you', () => {
  it('is the free man who gets there first, and points at you', () => {
    const s = carry([{ x: 0, y: 9, vy: -7 }, { x: 4, y: 0, vx: -8 }]);
    const t = settle(s, 1).threat!;
    expect(t.defenderId).toBe(s.disks[2]!.id);
    expect(t.toward.x).toBeCloseTo(-1);
  });
  it('is nobody who is blocked, far off, or running away', () => {
    expect(settle(carry([{ x: 0, y: 4, vy: -7, held: true }]), 1).threat).toBeNull();
    expect(settle(carry([{ x: 0, y: 30, vy: -7 }]), 1).threat).toBeNull();
    expect(settle(carry([{ x: 3, y: 0, vx: 8 }]), 1).threat).toBeNull();
  });
  it('gives way to the move-timing ring on the same man', () => {
    const r = settle(carry([{ x: 0, y: 5, vy: -7 }]), 1);
    expect(readsShown(r, 'o1', 1, r.threat!.defenderId)?.threat ?? null).toBeNull();
  });
});

describe('a window closing late', () => {
  /** One receiver's openness, tick by tick, while the passer holds it. */
  const watch = (opens: number[]) => {
    let s = snapOf(5, 'curlFlat'), r = NO_READS;
    return opens.map((open) => { r = readPlay(r, s, cfg, [{ receiverId: 'o1', at: { x: 20, y: 60 }, open }]); s = { ...s, timeMs: s.timeMs + 50 }; return r.late; });
  };
  it('warns as an open man gets covered, with less and less time left', () => {
    const seen = watch([...Array(10).fill(0.9), 0.82, 0.74, 0.66, 0.58, 0.5, 0.42, 0.34, 0.26]);
    expect(seen.slice(0, 10).every((l) => l === null)).toBe(true);
    const shown = seen.filter((l) => l !== null);
    expect(shown.length).toBeGreaterThan(3);
    expect(shown.at(-1)!.left).toBeLessThan(shown[0]!.left);
  });
  it('does not blink when the closing pauses for a moment, and goes when he is shut', () => {
    const seen = watch([...Array(10).fill(0.9), 0.8, 0.68, 0.56, 0.44, 0.44, 0.44, 0.44, 0.33, 0.22, 0.1]);
    const first = seen.findIndex((l) => l !== null);
    expect(first).toBeGreaterThan(0);
    expect(seen.slice(first, -1).every((l) => l !== null)).toBe(true);
    expect(seen.at(-1)).toBeNull();
  });
  it('says nothing about a man who stays open, was never open, or is opening up', () => {
    expect(watch(Array(20).fill(0.9)).every((l) => l === null)).toBe(true);
    expect(watch([...Array(8).fill(0.4), 0.36, 0.3, 0.24, 0.18]).every((l) => l === null)).toBe(true);
    expect(watch(Array.from({ length: 20 }, (_, i) => i / 20)).every((l) => l === null)).toBe(true);
  });
});

describe('the marks on the turf', () => {
  const at: ReadPlaces = { feet: (id) => (id === 'me' ? { x: 0, z: 0 } : id === 'him' ? { x: 5, z: 0 } : null), dot: () => ({ x: 9, z: 9 }), along: (v) => ({ x: v.x, z: v.y }), grow: () => 1 };
  const shown = (over: Partial<ReadsShown>): ReadsShown => ({ late: null, lane: null, threat: null, carrierId: 'me', opacity: 1, ...over });
  const drawn = (r: ReadsShown | null) => {
    const g = new THREE.Group();
    const m = new ReadMarks(g, 0.5, 0.02);
    m.draw(r, at, 0.9144);
    return g.children.filter((c: { visible: boolean }) => c.visible) as { position: { x: number; z: number }; rotation: { y: number }; scale: { x: number }; material: { opacity: number } }[];
  };
  it('points upfield whichever way the offense is going', () => {
    const size = { widthYds: 53.3, totalYds: 120 };
    for (const team of [0, 1] as const) {
      const w = (p: Vec) => toWorld(p, 0, team, size, 0.9144);
      const d = alongOf(w, { x: 0, y: 1 }), a = w({ x: 20, y: 40 }), b = w({ x: 20, y: 50 });
      expect(Math.sign(d.z)).toBe(Math.sign(b.z - a.z));
      expect(d.x).toBeCloseTo(0);
    }
    expect(alongOf((p) => toWorld(p, 0, 0, size, 1), { x: 0, y: 1 }).z).toBeCloseTo(-alongOf((p) => toWorld(p, 0, 1, size, 1), { x: 0, y: 1 }).z);
  });
  it('puts each where it belongs, and nothing when there is nothing to say', () => {
    expect(drawn(null)).toHaveLength(0);
    const lane = drawn(shown({ lane: { heading: { x: 0, y: 1 }, yds: 9, show: 1 } }));
    expect(lane).toHaveLength(DEFAULT_READ_LOOK.lane.atYds.length * 2);
    expect(lane.every((c) => c.position.x === 0 && c.position.z > 1)).toBe(true);
    const hit = drawn(shown({ threat: { defenderId: 'him', toward: { x: -1, y: 0 }, near: 1, yds: 5 } }));
    expect(hit).toHaveLength(2);
    expect(hit[0]!.position.x).toBeLessThan(5);
    expect(hit[0]!.rotation.y).toBeCloseTo(-Math.PI / 2);
  });
  it('the arrowhead stays between you, its dark edge too, however close he is and however far the camera', () => {
    for (const grow of [1, 2.4]) for (const yds of [0.3, 1, 1.7, 3, 4, 8]) {
      const room = Math.max(0, yds * 0.9144 - DEFAULT_READ_LOOK.threat.clearM);
      const g = new THREE.Group();
      new ReadMarks(g, 0.5, 0.02).draw(shown({ threat: { defenderId: 'him', toward: { x: -1, y: 0 }, near: 1, yds } }), { ...at, grow: () => grow }, 0.9144);
      for (const m of g.children.filter((c: { visible: boolean }) => c.visible)) {
        const ahead = 5 - m.position.x;
        expect(ahead).toBeGreaterThanOrEqual(-1e-9);
        expect(ahead + m.scale.x).toBeLessThanOrEqual(room + 1e-9);
      }
    }
  });
  it('the ring shuts onto the dot, and the level fades all of it', () => {
    const size = (left: number) => drawn(shown({ late: { receiverId: 'o1', left } }))[0]!.scale.x;
    expect(size(0)).toBeLessThan(size(1));
    const op = (opacity: number) => Math.max(...drawn(shown({ opacity, late: { receiverId: 'o1', left: 1 } })).map((c) => c.material.opacity));
    expect(op(0.25)).toBeCloseTo(op(1) / 4);
  });
  it('a lane shorter than a chevron leaves that chevron out', () => {
    expect(drawn(shown({ lane: { heading: { x: 0, y: 1 }, yds: 2, show: 1 } }))).toHaveLength(2);
  });
});
