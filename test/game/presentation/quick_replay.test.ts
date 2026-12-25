/** The quick replay's rules (src/game/presentation/quick_replay.ts): what earns one, what it shows, where it stands. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { PlayState, SimEvent } from '../../../engine/src';
import { DEFAULT_QUICK_REPLAY as C, beatenMen, framesAt, glideTo, planReplay, replayAt, replayKey, replayShot, replaySide, replayWorthy, roomyAngle, type ReplayFacts } from '../../../src/game/presentation/quick_replay';

const facts = (f: Partial<ReplayFacts> = {}): ReplayFacts => ({ outcome: 'continue', yards: 4, events: [], down: 1, since: Infinity, hurry: false, halfLeftS: null, ...f });
const caught = (yards: number, timeMs = 3000): SimEvent => ({ type: 'catch', receiverId: 'o7', timeMs, yards });
const broke = (defenderId: string, timeMs: number): SimEvent => ({ type: 'brokenTackle', defenderId, timeMs });
const tackled = (timeMs: number, yards = 20): SimEvent => ({ type: 'tackle', tacklerId: 'd3', carrierId: 'o6', timeMs, yards });
const handoff: SimEvent = { type: 'handoff', fromId: 'o0', toId: 'o6', timeMs: 900 };

describe('what earns a replay', () => {
  it('an ordinary snap does not; a score and a turnover do', () => {
    expect(replayWorthy(facts())).toBeNull();
    expect(replayWorthy(facts({ outcome: 'firstDown', yards: 12 }))).toBeNull();
    expect(replayWorthy(facts({ outcome: 'touchdown', yards: 2 }))).toBe('touchdown');
    expect(replayWorthy(facts({ outcome: 'interception' }))).toBe('turnover');
    expect(replayWorthy(facts({ outcome: 'fumbleLost' }))).toBe('turnover');
  });
  it('a long run and a long pass, each by its own yards', () => {
    expect(replayWorthy(facts({ yards: C.runYds }))).toBe('big');
    expect(replayWorthy(facts({ yards: C.runYds, events: [caught(C.runYds)] }))).toBeNull();
    expect(replayWorthy(facts({ yards: C.passYds, events: [caught(20)] }))).toBe('big');
  });
  it('men beaten, each counted once', () => {
    const events = [broke('d1', 1), broke('d1', 2), broke('d2', 3)];
    expect(beatenMen(events)).toBe(2);
    expect(replayWorthy(facts({ yards: C.beatenMinYds, events }))).toBe('moves');
    expect(replayWorthy(facts({ yards: C.beatenMinYds - 1, events }))).toBeNull();
  });
  it('a stop on the last down', () => {
    const sack: SimEvent = { type: 'sack', rusherId: 'd0', qbId: 'o0', timeMs: 2000, yards: -7 };
    expect(replayWorthy(facts({ yards: -7, down: 2, events: [sack] }))).toBeNull();
    expect(replayWorthy(facts({ yards: -7, down: 4, events: [sack], outcome: 'turnoverOnDowns' }))).toBe('stop');
  });
  it('never in the hurry-up or late in a half, and not right after another (a score still is)', () => {
    expect(replayWorthy(facts({ outcome: 'touchdown', hurry: true }))).toBeNull();
    expect(replayWorthy(facts({ outcome: 'touchdown', halfLeftS: C.lateClockS }))).toBeNull();
    expect(replayWorthy(facts({ outcome: 'touchdown', halfLeftS: C.lateClockS + 1 }))).toBe('touchdown');
    expect(replayWorthy(facts({ yards: 40, since: C.gapSnaps - 1 }))).toBeNull();
    expect(replayWorthy(facts({ yards: 40, since: C.gapSnaps }))).toBe('big');
    expect(replayWorthy(facts({ outcome: 'touchdown', since: 0 }))).toBe('touchdown');
    expect(replayWorthy(facts({ outcome: 'safety', since: 0 }))).toBe('stop');
  });
});

describe('the moment it is about', () => {
  it('a pick, a lost ball and a sack are themselves', () => {
    expect(replayKey([{ type: 'interception', defenderId: 'd5', timeMs: 2500 }, tackled(4000)], 0)).toEqual({ atMs: 2500, id: 'd5', angle: 'sideline' });
    expect(replayKey([handoff, { type: 'fumble', carrierId: 'o6', recoveredById: 'd2', timeMs: 2200 }], 3)).toMatchObject({ atMs: 2200, id: 'o6' });
    expect(replayKey([{ type: 'sack', rusherId: 'd0', qbId: 'o0', timeMs: 2000, yards: -7 }], -7)).toMatchObject({ atMs: 2000, id: 'o0' });
  });
  it('the catch, unless a man beaten after it made most of the gain', () => {
    expect(replayKey([caught(24), broke('d1', 3600), { ...tackled(5000), carrierId: 'o7' } as SimEvent], 30)).toMatchObject({ atMs: 3000, id: 'o7', angle: 'sideline' });
    expect(replayKey([caught(6), broke('d1', 3600), { ...tackled(5000), carrierId: 'o7' } as SimEvent], 30)).toMatchObject({ atMs: 3600, id: 'o7', angle: 'front' });
  });
  it('pitched after the catch: the man who took it on', () => {
    const e: SimEvent[] = [caught(8), { type: 'lateral', fromId: 'o7', toId: 'o6', timeMs: 3500, arriveMs: 3800 }, { type: 'touchdown', scorerId: 'o6', timeMs: 6000 }];
    expect(replayKey(e, 40)).toEqual({ atMs: 3800, id: 'o6', angle: 'front' });
  });
  it('a run: the last man beaten, else crossing the line, else the end', () => {
    expect(replayKey([handoff, broke('d1', 1800), tackled(3000)], 18)).toEqual({ atMs: 1800, id: 'o6', angle: 'front' });
    expect(replayKey([handoff, tackled(3000)], 18, 1500)).toMatchObject({ atMs: 1500, id: 'o6' });
    expect(replayKey([handoff, tackled(3000)], 18)).toMatchObject({ atMs: 3000 });
  });
  it('a ball broken up: the man who broke it up; nothing happened: none', () => {
    expect(replayKey([{ type: 'incomplete', targetId: 'o7', defenderId: 'd4', timeMs: 2600 }], 0)).toMatchObject({ id: 'd4' });
    expect(replayKey([{ type: 'incomplete', targetId: null, timeMs: 2600 }], 0)).toBeNull();
    expect(replayKey([], 0)).toBeNull();
  });
});

describe('the stretch it plays', () => {
  const key = { atMs: 3000, id: 'o7', angle: 'sideline' as const };
  it('from before the moment to after the whistle, slow round the moment, in order and without gaps', () => {
    const p = planReplay(key, 500, 4000);
    expect(p.startMs).toBe(3000 - C.leadMs);
    expect(p.endMs).toBe(4000 + C.tailMs);
    expect(p.parts.map((x) => x.speed)).toEqual([C.speed, C.slowSpeed, C.speed]);
    p.parts.slice(1).forEach((x, i) => expect(x.fromMs).toBe(p.parts[i]!.toMs));
    expect(replayAt(p, 0)).toEqual({ simMs: p.startMs, done: false });
    expect(replayAt(p, p.lengthMs + 1)).toEqual({ simMs: p.endMs, done: true });
    let was = -1;
    for (let t = 0; t <= p.lengthMs; t += 40) { const { simMs } = replayAt(p, t); expect(simMs).toBeGreaterThan(was); was = simMs; }
  });
  it('never before the snap, and a long run is sped up to fit', () => {
    expect(planReplay({ ...key, atMs: 900 }, 500, 2000).startMs).toBe(500);
    const long = planReplay(key, 500, 7000);
    expect(long.lengthMs).toBeCloseTo(C.maxMs, 5);
    expect(long.parts[2]!.speed).toBeGreaterThan(C.speed);
    expect(Math.max(...planReplay(key, 500, 60000).parts.map((x) => x.speed))).toBe(C.maxSpeed);
  });
  it('the frames round a time, held at both ends', () => {
    const s = [0, 100, 200].map((timeMs) => ({ timeMs }));
    expect(framesAt(s, 150)).toEqual({ prev: 1, curr: 2, alpha: 0.5 });
    expect(framesAt(s, -50)).toEqual({ prev: 0, curr: 1, alpha: 0 });
    expect(framesAt(s, 900)).toEqual({ prev: 2, curr: 2, alpha: 1 });
  });
});

describe('the camera', () => {
  const field = { size: { widthYds: 53.3, totalYds: 120 }, yardM: 0.9144 };
  const maxX = (53.3 / 2) * 0.9144 + C.roomM.side, maxZ = 60 * 0.9144 + C.roomM.end;
  it('stays in front of the stands from every spot, and he keeps his size when it has to come in', () => {
    for (const angle of ['sideline', 'front'] as const) for (const offense of [0, 1] as const) for (const landscape of [true, false]) {
      const s = C.shots[angle][landscape ? 'landscape' : 'portrait'];
      for (let x = -24; x <= 24; x += 8) for (let z = -54; z <= 54; z += 9) {
        const c = replayShot({ x, z }, angle, offense, replaySide(x), landscape, field);
        expect(Math.abs(c.pos.x)).toBeLessThanOrEqual(maxX);
        expect(Math.abs(c.pos.z)).toBeLessThanOrEqual(maxZ);
        const dist = Math.hypot(c.pos.x - x, c.pos.z - z), tall = 2 * Math.tan((c.fovDeg * Math.PI) / 360) * dist, want = 2 * Math.tan((s.fovDeg * Math.PI) / 360) * s.distM;
        if (c.fovDeg < 60) expect(tall).toBeCloseTo(want, 3);
      }
    }
  });
  it('never past the end line, where the posts stand; no room ahead of him: from the sideline', () => {
    for (let z = -54; z <= 54; z += 6) for (const offense of [0, 1] as const) for (const angle of ['front', 'sideline'] as const) expect(Math.abs(replayShot({ x: 0, z }, angle, offense, 1, true, field).pos.z)).toBeLessThan(60 * 0.9144);
    const ran = (y: number) => [{ disks: [{ id: 'o6', pos: { x: 26, y: 40 } }] }, { disks: [{ id: 'o6', pos: { x: 26, y } }] }] as unknown as PlayState[];
    const key = { atMs: 1, id: 'o6', angle: 'front' } as const;
    expect(roomyAngle(key, ran(70), field)).toBe('front');
    expect(roomyAngle(key, ran(111), field)).toBe('sideline');
    expect(roomyAngle({ ...key, angle: 'sideline' }, ran(70), field)).toBe('sideline');
  });
  it('front: ahead of him, whichever way he runs', () => {
    expect(replayShot({ x: 0, z: 0 }, 'front', 0, 1, true, field).pos.z).toBeGreaterThan(10);
    expect(replayShot({ x: 0, z: 0 }, 'front', 1, 1, true, field).pos.z).toBeLessThan(-10);
  });
  it('glides after its shot, the aim first; the first frame is a cut', () => {
    const a = replayShot({ x: 0, z: 0 }, 'sideline', 0, 1, true, field), b = replayShot({ x: 0, z: 10 }, 'sideline', 0, 1, true, field);
    expect(glideTo(null, b, 0.016)).toBe(b);
    const m = glideTo(a, b, 0.1);
    expect((m.look.z - a.look.z) / (b.look.z - a.look.z)).toBeGreaterThan((m.pos.z - a.pos.z) / (b.pos.z - a.pos.z));
    expect(glideTo(a, b, 5).pos.z).toBeCloseTo(b.pos.z, 3);
  });
});

it('the stylesheet’s wipe is the config’s', () => {
  const css = readFileSync('src/client/game/presentation/quick_replay.css', 'utf8');
  expect(css).toContain(`qrp-wipe ${C.wipeMs}ms`);
  expect(C.coverMs / C.wipeMs).toBeGreaterThan(0.4);
  expect(C.coverMs / C.wipeMs).toBeLessThan(0.6);
});
